import type { Readable } from "node:stream"
import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  Res,
} from "@nestjs/common"
import { ApiExcludeController, ApiTags } from "@nestjs/swagger"
import { SkipThrottle } from "@nestjs/throttler"
import type { FastifyReply, FastifyRequest } from "fastify"
import {
  createPatientFileSchema,
  INLINE_MIME_TYPES,
  fileUrlSchema,
  listPatientFilesSchema,
  updatePatientFileSchema,
  type CreatePatientFileInput,
  type FileUrlInput,
  type ListPatientFilesInput,
  type UpdatePatientFileInput,
} from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { Public, RequirePermission } from "../common/decorators.js"
import { badRequest, forbidden, notFound } from "../common/errors.js"
import { ZodBody, ZodQuery } from "../common/openapi.js"
import { FilesService } from "./files.service.js"
import { contentDisposition, StorageService } from "./storage.service.js"

const uuid = new ParseUUIDPipe()

/** Patient files (K-035). */
@ApiTags("files")
@Controller()
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @RequirePermission("clinical.read")
  @Get("patients/:id/files")
  list(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) patientId: string,
    @ZodQuery(listPatientFilesSchema) query: ListPatientFilesInput,
  ) {
    return this.files.list(actor, patientId, query)
  }

  /** Step 1: reserve the file and get signed upload URLs. */
  @RequirePermission("patients.write")
  @Post("patients/:id/files")
  create(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) patientId: string,
    @ZodBody(createPatientFileSchema) body: CreatePatientFileInput,
  ) {
    return this.files.create(actor, patientId, body)
  }

  /** Step 2: after the upload, the file appears in the list. */
  @RequirePermission("patients.write")
  @HttpCode(200)
  @Post("patient-files/:id/complete")
  complete(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.files.complete(actor, id)
  }

  @RequirePermission("patients.write")
  @Patch("patient-files/:id")
  update(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updatePatientFileSchema) body: UpdatePatientFileInput,
  ) {
    return this.files.update(actor, id, body)
  }

  @RequirePermission("patients.write")
  @HttpCode(204)
  @Delete("patient-files/:id")
  remove(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.files.remove(actor, id)
  }

  @RequirePermission("clinical.read")
  @Get("patient-files/:id/url")
  url(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodQuery(fileUrlSchema) query: FileUrlInput,
  ) {
    return this.files.url(actor, id, query.download)
  }
}

/**
 * Local object store (no S3_BUCKET: development and tests). The signed token
 * in the path is the only credential, exactly like an S3 presigned URL.
 * Never active in AWS (env.ts refuses to start without S3_BUCKET there).
 */
@ApiExcludeController()
@SkipThrottle()
@Public()
@Controller("storage")
export class StorageController {
  constructor(private readonly storage: StorageService) {}

  @Put(":token")
  @HttpCode(200)
  async put(@Param("token") token: string, @Req() req: FastifyRequest) {
    if (this.storage.driver !== "disk") throw notFound()
    const grant = this.storage.verify(token, "PUT")
    if (!grant) throw forbidden("STORAGE_URL_INVALID")
    const type = (req.headers["content-type"] ?? "").split(";")[0]!.trim()
    if (type !== grant.contentType) throw badRequest("CONTENT_TYPE_MISMATCH")
    // A dropped connection ends the stream early: report it, not a 500.
    const ok = await this.storage
      .write(grant.key, req.body as Readable, grant.maxBytes ?? 0)
      .catch(() => {
        throw badRequest("UPLOAD_MISSING")
      })
    if (!ok) throw badRequest("FILE_TOO_LARGE")
    return {}
  }

  @Get(":token")
  get(@Param("token") token: string, @Res() reply: FastifyReply) {
    if (this.storage.driver !== "disk") throw notFound()
    const grant = this.storage.verify(token, "GET")
    if (!grant) throw forbidden("STORAGE_URL_INVALID")
    const stream = this.storage.read(grant.key)
    return new Promise<void>((resolve) => {
      stream.once("error", () => {
        void reply.status(404).send({ code: "NOT_FOUND" })
        resolve()
      })
      stream.once("open", () => {
        const type = grant.download ? "application/octet-stream" : (grant.type ?? "")
        // Nothing served from here may run script. Chrome's PDF viewer does not
        // work in a sandboxed document, and a PDF cannot run page script anyway.
        if (type !== "application/pdf") {
          reply.header(
            "content-security-policy",
            "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
          )
        }
        void reply
          .header(
            "content-disposition",
            contentDisposition(grant.fileName ?? "dosya", !!grant.download),
          )
          .header("cache-control", "private, max-age=3600")
          .header("x-content-type-options", "nosniff")
          .type(INLINE_MIME_TYPES.has(type) ? type : "application/octet-stream")
          .send(stream)
        resolve()
      })
    })
  }
}
