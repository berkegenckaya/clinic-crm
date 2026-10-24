import { createHmac, timingSafeEqual } from "node:crypto"
import { createReadStream, createWriteStream } from "node:fs"
import { mkdir, readFile, rename, rm, stat } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { Transform, type Readable } from "node:stream"
import { pipeline } from "node:stream/promises"
import { Inject, Injectable } from "@nestjs/common"
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"
import type { SignedUpload } from "@clinic/contracts"
import { ENV, type Env } from "../config/env.js"

/** Same as API_PREFIX in app.ts (not imported: app.ts imports every module). */
const STORE_PATH = "/api/v1/storage"
const UPLOAD_TTL = 15 * 60
export const VIEW_TTL = 60 * 60

/** What a signed local-store URL allows (development / tests). */
export type BlobGrant = {
  key: string
  method: "PUT" | "GET"
  /** PUT: the content type the upload must carry and its byte limit. */
  contentType?: string
  maxBytes?: number
  /** GET: Content-Disposition file name and mode. */
  fileName?: string
  type?: string
  download?: boolean
  exp: number
}

export type StoredObject = { size: number; contentType: string | null }

/** RFC 6266 header with a UTF-8 file name (Turkish characters). */
export function contentDisposition(fileName: string, download: boolean) {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_")
  return `${download ? "attachment" : "inline"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`
}

/**
 * Object storage for patient files (K-035). In AWS: the private S3 bucket,
 * browsers talk to it with presigned URLs. Without S3_BUCKET: a local folder,
 * served by the API itself under /storage/<signed token> with the same flow,
 * so the web app has one code path.
 */
@Injectable()
export class StorageService {
  private readonly s3: S3Client | null
  private readonly dir: string
  private readonly key: Buffer

  constructor(@Inject(ENV) private readonly env: Env) {
    this.s3 = env.S3_BUCKET ? new S3Client({ region: env.AWS_REGION }) : null
    this.dir = resolve(env.STORAGE_DIR)
    this.key = createHmac("sha256", Buffer.from(env.JWT_SECRET, "base64"))
      .update("storage-url")
      .digest()
  }

  get driver(): "s3" | "disk" {
    return this.s3 ? "s3" : "disk"
  }

  async signUpload(key: string, contentType: string, maxBytes: number): Promise<SignedUpload> {
    const expiresAt = new Date(Date.now() + UPLOAD_TTL * 1000).toISOString()
    const headers = { "content-type": contentType }
    if (this.s3) {
      const url = await getSignedUrl(
        this.s3,
        new PutObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key, ContentType: contentType }),
        { expiresIn: UPLOAD_TTL },
      )
      return { url, method: "PUT", headers, expiresAt }
    }
    const token = this.grant({ key, method: "PUT", contentType, maxBytes }, UPLOAD_TTL)
    return { url: `${STORE_PATH}/${token}`, method: "PUT", headers, expiresAt }
  }

  async signView(
    key: string,
    file: { name: string; type: string; download: boolean },
    ttl = VIEW_TTL,
  ) {
    const { name: fileName, download } = file
    const expiresAt = new Date(Date.now() + ttl * 1000).toISOString()
    if (this.s3) {
      const url = await getSignedUrl(
        this.s3,
        new GetObjectCommand({
          Bucket: this.env.S3_BUCKET,
          Key: key,
          ResponseContentDisposition: contentDisposition(fileName, download),
          ResponseContentType: download ? "application/octet-stream" : file.type,
        }),
        { expiresIn: ttl },
      )
      return { url, expiresAt }
    }
    const token = this.grant({ key, method: "GET", fileName, type: file.type, download }, ttl)
    return { url: `${STORE_PATH}/${token}`, expiresAt }
  }

  /** Size and type of an uploaded object; null when it is not there (yet). */
  async head(key: string): Promise<StoredObject | null> {
    if (this.s3) {
      try {
        const r = await this.s3.send(
          new HeadObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }),
        )
        return { size: r.ContentLength ?? 0, contentType: r.ContentType ?? null }
      } catch (e) {
        if ((e as { name?: string }).name === "NotFound") return null
        throw e
      }
    }
    try {
      return { size: (await stat(this.path(key))).size, contentType: null }
    } catch {
      return null
    }
  }

  /** The whole object in memory (small documents only, e.g. a lab report for the AI). */
  async bytes(key: string): Promise<Buffer> {
    if (this.s3) {
      const r = await this.s3.send(new GetObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }))
      return Buffer.from(await r.Body!.transformToByteArray())
    }
    return readFile(this.path(key))
  }

  async remove(key: string): Promise<void> {
    if (this.s3) {
      await this.s3.send(new DeleteObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }))
      return
    }
    await rm(this.path(key), { force: true })
  }

  // --- local store ------------------------------------------------------------

  /** Validates a /storage token; null when forged, expired or for another method. */
  verify(token: string, method: "PUT" | "GET"): BlobGrant | null {
    const [body, mac] = token.split(".")
    if (!body || !mac) return null
    // Compared as text: decoding would accept a variant last char (padding bits).
    const expected = Buffer.from(createHmac("sha256", this.key).update(body).digest("base64url"))
    const given = Buffer.from(mac)
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null
    try {
      const grant = JSON.parse(Buffer.from(body, "base64url").toString()) as BlobGrant
      return grant.method === method && grant.exp * 1000 > Date.now() ? grant : null
    } catch {
      return null
    }
  }

  /** Writes the stream, refusing more than `maxBytes`. Returns false when too large. */
  async write(key: string, data: Readable, maxBytes: number): Promise<boolean> {
    const target = this.path(key)
    const tmp = `${target}.${process.pid}.${Date.now()}.part`
    await mkdir(dirname(target), { recursive: true })
    let size = 0
    const limit = new Transform({
      transform(chunk: Buffer, _enc, done) {
        // Past the limit the rest is read and dropped: destroying the request
        // stream would leave the client without a response.
        size += chunk.length
        done(null, size > maxBytes ? undefined : chunk)
      },
    })
    try {
      await pipeline(data, limit, createWriteStream(tmp))
    } catch (e) {
      await rm(tmp, { force: true })
      throw e
    }
    if (size > maxBytes) {
      await rm(tmp, { force: true })
      return false
    }
    await rename(tmp, target)
    return true
  }

  read(key: string): Readable {
    return createReadStream(this.path(key))
  }

  private grant(grant: Omit<BlobGrant, "exp">, ttl: number): string {
    const body = Buffer.from(
      JSON.stringify({ ...grant, exp: Math.floor(Date.now() / 1000) + ttl }),
    ).toString("base64url")
    const mac = createHmac("sha256", this.key).update(body).digest("base64url")
    return `${body}.${mac}`
  }

  private path(key: string): string {
    // Keys are generated by the API from UUIDs; this is a second line of defence.
    if (!/^[\w/-]+$/.test(key) || key.includes("..")) throw new Error("invalid storage key")
    return join(this.dir, key)
  }
}
