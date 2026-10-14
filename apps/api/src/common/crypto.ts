import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto"

/** URL-safe random token (refresh tokens, invitation and e-mail links). */
export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url")
}

/** Tokens are stored only as SHA-256 hashes; a DB leak does not leak sessions. */
export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex")
}

export function hmac(key: Buffer, value: string): string {
  return createHmac("sha256", key).update(value).digest("hex")
}

/** AES-256-GCM. Output layout: version(1) | iv(12) | tag(16) | ciphertext. */
export function encrypt(key: Buffer, plaintext: string): Buffer {
  const iv = randomBytes(12)
  const cipher = createCipheriv("aes-256-gcm", key, iv)
  const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()])
  return Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), body])
}

export function decrypt(key: Buffer, payload: Buffer): string {
  if (payload[0] !== 1) throw new Error("unknown ciphertext version")
  const iv = payload.subarray(1, 13)
  const tag = payload.subarray(13, 29)
  const decipher = createDecipheriv("aes-256-gcm", key, iv)
  decipher.setAuthTag(tag)
  return Buffer.concat([decipher.update(payload.subarray(29)), decipher.final()]).toString("utf8")
}
