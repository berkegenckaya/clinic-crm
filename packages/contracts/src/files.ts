import { z } from "zod"
import { isValidTooth } from "./clinical.js"

// --- patient files: X-rays, photos, documents (K-035) -----------------------
export const PATIENT_FILE_KINDS = [
  "xray_panoramic",
  "xray_periapical",
  "xray_bitewing",
  "xray_cephalometric",
  "cbct",
  "photo_intraoral",
  "photo_extraoral",
  "scan",
  "document",
  "consent",
  "lab",
  "other",
] as const
export type PatientFileKind = (typeof PATIENT_FILE_KINDS)[number]

/** 100 MB: a panoramic X-ray is 2–20 MB; CBCT goes up as a zip. */
export const MAX_FILE_BYTES = 100 * 1024 * 1024
export const MAX_THUMB_BYTES = 512 * 1024

/**
 * Accepted types. No HTML, SVG or scripts: files are served from the app's
 * own origin in development, so anything a browser could execute is refused.
 * Unknown types (.stl, .dcm without a registered type) come as octet-stream.
 */
export const FILE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/bmp",
  "image/tiff",
  "image/heic",
  "image/heif",
  "application/pdf",
  "application/dicom",
  "application/zip",
  "application/x-zip-compressed",
  "model/stl",
  "application/octet-stream",
] as const
export type FileMimeType = (typeof FILE_MIME_TYPES)[number]

/** Types a browser shows inline (img / PDF viewer); the rest download. */
export const INLINE_MIME_TYPES: ReadonlySet<string> = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/bmp",
  "application/pdf",
])

const teeth = z
  .array(z.number().int().refine(isValidTooth, "Geçersiz diş numarası"))
  .max(32)
  .transform((t) => [...new Set(t)].sort((a, b) => a - b))
const day = z.iso.date()
const text = (max: number) => z.string().trim().max(max)

export const createPatientFileSchema = z.object({
  fileName: text(255).min(1),
  mimeType: z.enum(FILE_MIME_TYPES),
  sizeBytes: z.number().int().min(1).max(MAX_FILE_BYTES),
  kind: z.enum(PATIENT_FILE_KINDS),
  title: text(200).optional(),
  teeth: teeth.default([]),
  /** Day the image was taken; defaults to today. */
  takenOn: day.optional(),
  notes: text(2000).optional(),
  /** The browser will also upload a JPEG preview (images only). */
  thumbnail: z.boolean().default(false),
})

export const updatePatientFileSchema = z.object({
  kind: z.enum(PATIENT_FILE_KINDS).optional(),
  title: text(200).nullable().optional(),
  teeth: teeth.optional(),
  takenOn: day.nullable().optional(),
  notes: text(2000).nullable().optional(),
})

export const listPatientFilesSchema = z.object({
  kind: z.enum(PATIENT_FILE_KINDS).optional(),
  tooth: z.coerce.number().int().refine(isValidTooth).optional(),
})

export const fileUrlSchema = z.object({
  /** Attachment instead of inline (the browser saves it). */
  download: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
})

export type CreatePatientFileInput = z.infer<typeof createPatientFileSchema>
export type UpdatePatientFileInput = z.infer<typeof updatePatientFileSchema>
export type ListPatientFilesInput = z.infer<typeof listPatientFilesSchema>
export type FileUrlInput = z.infer<typeof fileUrlSchema>

/** Where and how the browser sends the bytes (S3 presigned PUT or the API's own store). */
export type SignedUpload = {
  url: string
  method: "PUT"
  /** Must be sent exactly as given (they are part of the signature). */
  headers: Record<string, string>
  expiresAt: string
}

export type PatientFile = {
  id: string
  patientId: string
  kind: PatientFileKind
  /** Title, or the file name when no title was given. */
  title: string
  fileName: string
  mimeType: string
  sizeBytes: number
  teeth: number[]
  takenOn: string | null
  notes: string | null
  status: "pending" | "ready"
  /** Signed preview URL (about an hour), images with a thumbnail only. */
  thumbUrl: string | null
  uploadedByName: string | null
  createdAt: string
}

export type PatientFileUpload = {
  file: PatientFile
  upload: SignedUpload
  thumbUpload: SignedUpload | null
}

export type FileUrl = { url: string; expiresAt: string }
