import { z } from "zod"
import { APPOINTMENT_STATUSES } from "./schemas.js"

// --- import from another program (K-036) ------------------------------------
// The browser reads the CSV / Excel file, maps columns and sends rows in
// batches. Cells arrive as loose strings; the API checks every row on its own
// and reports per row, so one bad phone number does not stop a batch.

export const IMPORT_BATCH = 500
const cell = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined)

export const importPatientRowSchema = z.object({
  /** Patient number in the old program; links appointments in the second step. */
  ref: cell(64),
  firstName: cell(200),
  lastName: cell(200),
  phone: cell(64),
  email: cell(254),
  /** YYYY-MM-DD (the browser converts 05.03.1980 and Excel dates). */
  birthDate: cell(10),
  gender: z.enum(["female", "male", "other"]).optional(),
  nationalId: cell(20),
  address: cell(500),
  source: cell(50),
  notes: cell(5000),
})

export const importPatientsSchema = z.object({
  rows: z.array(importPatientRowSchema).min(1).max(IMPORT_BATCH),
  /** Check only: nothing is saved, the result shows what would happen. */
  dryRun: z.boolean().default(false),
})

export const importAppointmentRowSchema = z.object({
  /** Matched in this order: old program number, phone, then exact full name. */
  patientRef: cell(64),
  patientPhone: cell(64),
  patientName: cell(400),
  /** Wall-clock time in the clinic's time zone: YYYY-MM-DDTHH:mm. */
  start: z.iso.datetime({ local: true }),
  durationMinutes: z.number().int().min(5).max(720).default(30),
  doctorId: z.uuid().optional(),
  unitId: z.uuid(),
  title: cell(200),
  notes: cell(2000),
  /** Defaults: past → completed, future → scheduled. */
  status: z.enum(APPOINTMENT_STATUSES).optional(),
})

export const importAppointmentsSchema = z.object({
  rows: z.array(importAppointmentRowSchema).min(1).max(IMPORT_BATCH),
  /** Create a patient from the name (and phone) when none matches. */
  createMissingPatients: z.boolean().default(false),
  dryRun: z.boolean().default(false),
})

export type ImportPatientRow = z.infer<typeof importPatientRowSchema>
export type ImportPatientsInput = z.infer<typeof importPatientsSchema>
export type ImportAppointmentRow = z.infer<typeof importAppointmentRowSchema>
export type ImportAppointmentsInput = z.infer<typeof importAppointmentsSchema>

export type ImportRowResult = {
  /** Position in the request's rows. */
  index: number
  status: "created" | "duplicate" | "failed"
  /** failed: error code (INVALID_PHONE, PATIENT_NOT_FOUND …); duplicate: what matched. */
  code?: string
  /** failed because of this field. */
  field?: string
  id?: string
}

export type ImportResult = {
  created: number
  duplicates: number
  failed: number
  /** Appointments: patients created on the way (createMissingPatients). */
  patientsCreated?: number
  rows: ImportRowResult[]
}
