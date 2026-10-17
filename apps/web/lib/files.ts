"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  FILE_MIME_TYPES,
  INLINE_MIME_TYPES,
  isValidTooth,
  MAX_FILE_BYTES,
  type FileMimeType,
  type PatientFile,
  type PatientFileKind,
  type PatientFileUpload,
  type SignedUpload,
} from "@clinic/contracts"
import { api, ApiError } from "./api"

// Dosyalar (K-035): X-rays, photos, documents of a patient.

export const FILE_KIND_LABELS: Record<PatientFileKind, string> = {
  xray_panoramic: "Panoramik röntgen",
  xray_periapical: "Periapikal röntgen",
  xray_bitewing: "Bitewing röntgen",
  xray_cephalometric: "Sefalometrik röntgen",
  cbct: "Tomografi (CBCT)",
  photo_intraoral: "Ağız içi fotoğraf",
  photo_extraoral: "Ağız dışı fotoğraf",
  scan: "Ağız içi tarama",
  document: "Belge",
  consent: "Onam formu",
  lab: "Laboratuvar",
  other: "Diğer",
}

/** Filter chips: several kinds share one group. */
export const FILE_GROUPS: { id: string; label: string; kinds: PatientFileKind[] }[] = [
  {
    id: "xray",
    label: "Röntgen",
    kinds: ["xray_panoramic", "xray_periapical", "xray_bitewing", "xray_cephalometric", "cbct"],
  },
  { id: "photo", label: "Fotoğraf", kinds: ["photo_intraoral", "photo_extraoral", "scan"] },
  { id: "document", label: "Belge", kinds: ["document", "consent", "lab", "other"] },
]

export const isXray = (kind: PatientFileKind) => kind.startsWith("xray") || kind === "cbct"

export const canPreview = (mime: string) =>
  INLINE_MIME_TYPES.has(mime) && mime !== "application/pdf"

/** Best guess from the name and type; the member can change it before uploading. */
export function guessKind(file: File): PatientFileKind {
  const n = file.name.toLowerCase()
  if (/pano|opg|ortopan/.test(n)) return "xray_panoramic"
  if (/peri|pa[-_ ]?\d/.test(n)) return "xray_periapical"
  if (/bite|bw/.test(n)) return "xray_bitewing"
  if (/sefal|ceph/.test(n)) return "xray_cephalometric"
  if (/cbct|tomo|\.dcm$|dicom/.test(n) || n.endsWith(".zip")) return "cbct"
  if (n.endsWith(".stl") || /scan|tarama/.test(n)) return "scan"
  if (/onam|consent|riza|rıza/.test(n)) return "consent"
  if (/lab/.test(n)) return "lab"
  if (file.type === "application/pdf") return "document"
  if (file.type.startsWith("image/"))
    return /rontgen|röntgen|xray|x-ray/.test(n) ? "xray_periapical" : "photo_intraoral"
  return "other"
}

/** The type the API accepts for this file, or null when it is not allowed (HTML, SVG …). */
export function mimeOf(file: File): FileMimeType | null {
  const n = file.name.toLowerCase()
  if (n.endsWith(".dcm")) return "application/dicom"
  if (n.endsWith(".stl")) return "model/stl"
  const t = file.type || "application/octet-stream"
  return (FILE_MIME_TYPES as readonly string[]).includes(t) ? (t as FileMimeType) : null
}

export const fileProblem = (file: File): string | null =>
  !mimeOf(file)
    ? "Bu dosya türü yüklenemez."
    : file.size > MAX_FILE_BYTES
      ? "En fazla 100 MB."
      : file.size === 0
        ? "Dosya boş."
        : null

/** "16, 26 36" → [16, 26, 36]; null when a number is not an FDI tooth. */
export function parseTeeth(text: string): number[] | null {
  const parts = text.split(/[\s,;]+/).filter(Boolean)
  const teeth = parts.map(Number)
  if (teeth.some((t) => !isValidTooth(t))) return null
  return [...new Set(teeth)].sort((a, b) => a - b)
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`
  return `${(n / 1024 / 1024).toLocaleString("tr-TR", { maximumFractionDigits: 1 })} MB`
}

/** A JPEG preview (longest side 480 px) drawn in the browser, or null. */
export async function makeThumbnail(file: File): Promise<Blob | null> {
  if (!canPreview(file.type)) return null
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 480 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    bitmap.close()
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.8))
  } catch {
    return null
  }
}

/** PUT with progress (fetch has no upload progress). No cookies: the URL is the credential. */
function send(target: SignedUpload, body: Blob, onProgress?: (share: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open(target.method, target.url)
    for (const [k, v] of Object.entries(target.headers)) xhr.setRequestHeader(k, v)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) return resolve()
      let code = `HTTP_${xhr.status}`
      try {
        code = (JSON.parse(xhr.responseText) as { code?: string }).code ?? code
      } catch {}
      reject(new ApiError(xhr.status, code))
    }
    xhr.onerror = () => reject(new ApiError(0, "UPLOAD_MISSING"))
    xhr.send(body)
  })
}

export type UploadMeta = {
  kind: PatientFileKind
  title?: string
  teeth: number[]
  takenOn?: string
  notes?: string
}

/** Reserve → upload (and preview) → confirm. */
export async function uploadPatientFile(
  patientId: string,
  file: File,
  meta: UploadMeta,
  onProgress?: (share: number) => void,
): Promise<PatientFile> {
  const mimeType = mimeOf(file)
  if (!mimeType) throw new ApiError(400, "VALIDATION_FAILED")
  const thumb = await makeThumbnail(file)
  const res = await api.post<PatientFileUpload>(`/patients/${patientId}/files`, {
    fileName: file.name,
    mimeType,
    sizeBytes: file.size,
    thumbnail: !!thumb,
    ...meta,
  })
  try {
    await send(res.upload, file, onProgress)
    if (thumb && res.thumbUpload) await send(res.thumbUpload, thumb).catch(() => undefined)
    return await api.post<PatientFile>(`/patient-files/${res.file.id}/complete`)
  } catch (e) {
    // Drop the reservation so nothing half-uploaded stays behind.
    await api.delete(`/patient-files/${res.file.id}`).catch(() => undefined)
    throw e
  }
}

export const filesKey = (patientId: string) => ["patient-files", patientId] as const

export function usePatientFiles(patientId: string) {
  return useQuery({
    queryKey: filesKey(patientId),
    queryFn: () => api.get<PatientFile[]>(`/patients/${patientId}/files`),
    // Preview URLs are signed for an hour.
    staleTime: 5 * 60_000,
    refetchInterval: 45 * 60_000,
  })
}

export function useRefreshFiles(patientId: string) {
  const queryClient = useQueryClient()
  return () => {
    void queryClient.invalidateQueries({ queryKey: filesKey(patientId) })
    void queryClient.invalidateQueries({ queryKey: ["audit"] })
  }
}

/** Opens the file in a new tab (or downloads it), through an audited short link. */
export async function openFile(file: PatientFile, download = false) {
  // Open the tab synchronously, or the popup blocker stops it after the await.
  const tab = download ? null : window.open("about:blank", "_blank")
  try {
    const { url } = await api.get<{ url: string }>(
      `/patient-files/${file.id}/url${download ? "?download=true" : ""}`,
    )
    if (tab) {
      tab.opener = null
      tab.location.href = url
    } else
      Object.assign(document.createElement("a"), { href: url, download: file.fileName }).click()
  } catch (e) {
    tab?.close()
    throw e
  }
}
