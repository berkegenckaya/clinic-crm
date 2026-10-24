import { z } from "zod"
import { CLINIC_ROLES } from "./permissions.js"
import { clinicVerticalSchema } from "./vertical.js"

const email = z
  .email()
  .max(254)
  .transform((v) => v.trim().toLowerCase())
// Long passphrases over complexity rules; upper bound protects argon2 from DoS.
const password = z.string().min(10, "En az 10 karakter").max(200)
const name = z.string().trim().min(1).max(120)
const totpCode = z.string().regex(/^\d{6}$/, "6 haneli kod")
const uuid = z.uuid()
/** Turkish mobile/landline in E.164 (+90…). Normalised by the API before validation. */
export const phoneE164 = z.string().regex(/^\+[1-9]\d{7,14}$/, "Geçersiz telefon")

// --- auth -------------------------------------------------------------------
export const signupSchema = z.object({
  clinicName: name,
  fullName: name,
  email,
  password,
  /** Set by the web from the brand of the host the visitor signed up on (K-044). */
  vertical: clinicVerticalSchema.default("dental"),
})
export const loginSchema = z.object({ email, password: z.string().min(1).max(200) })
export const loginTotpSchema = z.object({ mfaToken: z.string().min(1), code: totpCode })
export const totpCodeSchema = z.object({ code: totpCode })
export const switchClinicSchema = z.object({ clinicId: uuid })
export const forgotPasswordSchema = z.object({ email })
export const resetPasswordSchema = z.object({ token: z.string().min(20).max(200), password })
export const verifyEmailSchema = z.object({ token: z.string().min(20).max(200) })

// --- tenancy ----------------------------------------------------------------
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
export const workingHoursSchema = z.partialRecord(
  z.enum(["1", "2", "3", "4", "5", "6", "7"]),
  z.array(z.object({ open: hhmm, close: hhmm })).max(4),
)
export const updateClinicSchema = z.object({
  name: name.optional(),
  timezone: z
    .string()
    .min(1)
    .max(64)
    .refine(isTimeZone, { message: "unknown time zone" })
    .optional(),
  settings: z
    .object({
      doctorPatientScope: z.enum(["all", "own"]).optional(),
      slotMinutes: z.union([z.literal(10), z.literal(15), z.literal(20), z.literal(30)]).optional(),
      aiAssistant: z.boolean().optional(),
      /** Veterinary (K-046): days before the due date a vaccine reminder is listed. */
      vaccineReminderDays: z.number().int().min(1).max(30).optional(),
      /** Lists the patient again this many days after an unanswered reminder (V2.1). */
      reminderRepeatDays: z.number().int().min(1).max(60).optional(),
      /** At most this many reminders, then "no answer". */
      reminderMaxCount: z.number().int().min(1).max(5).optional(),
      /** Veterinary (K-051): service charged for an examination; null = none. */
      examCatalogId: uuid.nullable().optional(),
    })
    .strict()
    .optional(),
})
export const branchSchema = z.object({
  name,
  phone: z.string().max(32).optional(),
  address: z.string().max(500).optional(),
  workingHours: workingHoursSchema.optional(),
  isActive: z.boolean().optional(),
})
export const unitSchema = z.object({ branchId: uuid, name, isActive: z.boolean().optional() })
export const updateMemberSchema = z.object({
  role: z.enum(CLINIC_ROLES).optional(),
  branchIds: z.array(uuid).max(100).optional(),
  isActive: z.boolean().optional(),
})
export const inviteSchema = z.object({
  email,
  role: z.enum(CLINIC_ROLES),
  branchIds: z.array(uuid).max(100).default([]),
})
export const acceptInvitationSchema = z.object({
  token: z.string().min(20).max(200),
  fullName: name,
  password,
})
export const supportGrantSchema = z.object({
  hours: z.number().int().min(1).max(72),
  scope: z.enum(["read", "write"]).default("read"),
  reason: z.string().trim().max(500).optional(),
})
export const suspendClinicSchema = z.object({ reason: z.string().trim().min(3).max(500) })

// --- patients ---------------------------------------------------------------
export const patientSchema = z.object({
  firstName: name,
  lastName: name,
  phone: z.string().max(32).optional(),
  email: z.email().max(254).optional(),
  birthDate: z.iso.date().optional(),
  gender: z.enum(["female", "male", "other"]).optional(),
  nationalId: z
    .string()
    .regex(/^[1-9]\d{10}$/, "TC kimlik no 11 haneli olmalı")
    .optional(),
  address: z.string().max(500).optional(),
  source: z.string().max(50).optional(),
  referredBy: z.string().max(120).optional(),
  notes: z.string().max(5000).optional(),
  kvkkConsent: z.boolean().optional(),
  marketingConsent: z.boolean().optional(),
})
// Optional fields accept null on update so a value can be cleared.
const patientFields = patientSchema.shape
export const updatePatientSchema = patientSchema.partial().extend({
  phone: patientFields.phone.unwrap().nullable().optional(),
  email: patientFields.email.unwrap().nullable().optional(),
  birthDate: patientFields.birthDate.unwrap().nullable().optional(),
  gender: patientFields.gender.unwrap().nullable().optional(),
  nationalId: patientFields.nationalId.unwrap().nullable().optional(),
  address: patientFields.address.unwrap().nullable().optional(),
  source: patientFields.source.unwrap().nullable().optional(),
  referredBy: patientFields.referredBy.unwrap().nullable().optional(),
  notes: patientFields.notes.unwrap().nullable().optional(),
  version: z.number().int(),
})
export const listPatientsSchema = z.object({
  q: z.string().trim().max(100).optional(),
  cursor: z.string().max(200).optional(),
  /** Numbered pages (1-based); the response then also carries `total`. Ignores `cursor`. */
  page: z.coerce.number().int().min(1).max(100_000).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})

// --- appointments -----------------------------------------------------------
export const APPOINTMENT_STATUSES = [
  "scheduled",
  "arrived",
  "completed",
  "cancelled",
  "no_show",
] as const
const datetime = z.iso.datetime({ offset: true })
const endsAfterStart = (v: { startsAt?: string; endsAt?: string }) =>
  !v.startsAt || !v.endsAt || Date.parse(v.endsAt) > Date.parse(v.startsAt)
const endsAfterStartError = { message: "Bitiş başlangıçtan sonra olmalı", path: ["endsAt"] }

export const createAppointmentSchema = z
  .object({
    patientId: uuid,
    unitId: uuid,
    doctorId: uuid.optional(),
    startsAt: datetime,
    endsAt: datetime,
    title: z.string().trim().max(200).optional(),
    notes: z.string().max(2000).optional(),
    /** Save even if the unit or doctor is already booked (K-019). */
    force: z.boolean().optional(),
  })
  .refine(endsAfterStart, endsAfterStartError)
export const updateAppointmentSchema = z
  .object({
    unitId: uuid.optional(),
    doctorId: uuid.nullable().optional(),
    startsAt: datetime.optional(),
    endsAt: datetime.optional(),
    status: z.enum(APPOINTMENT_STATUSES).optional(),
    title: z.string().trim().max(200).nullable().optional(),
    notes: z.string().max(2000).nullable().optional(),
    force: z.boolean().optional(),
    version: z.number().int(),
  })
  .refine(endsAfterStart, endsAfterStartError)
export const listAppointmentsSchema = z
  .object({
    from: datetime,
    to: datetime,
    branchId: uuid.optional(),
    patientId: uuid.optional(),
  })
  // Calendar views ask for at most six weeks; one patient's history may span years.
  .refine((v) => {
    const span = Date.parse(v.to) - Date.parse(v.from)
    return span > 0 && span <= (v.patientId ? 3700 : 42) * 86_400_000
  }, "Tarih aralığı çok geniş")

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>
export type UpdateAppointmentInput = z.infer<typeof updateAppointmentSchema>
export type ListAppointmentsInput = z.infer<typeof listAppointmentsSchema>
export type SignupInput = z.infer<typeof signupSchema>
export type LoginInput = z.infer<typeof loginSchema>
export type PatientInput = z.infer<typeof patientSchema>
export type UpdatePatientInput = z.infer<typeof updatePatientSchema>
export type ListPatientsInput = z.infer<typeof listPatientsSchema>

// --- exports (K-022) --------------------------------------------------------
/** Printed / saved-as-PDF documents of one patient. */
export const PATIENT_EXPORT_KINDS = [
  "treatment_plan",
  "treatment_history",
  "patient_file",
  "receipt",
  "account_statement",
  "vaccine_card",
  "visit_record",
  "prescription",
  "lab_result",
] as const
/** Permission needed for each patient document (on top of reading the patient). */
export const PATIENT_EXPORT_PERMISSION = {
  treatment_plan: "clinical.read",
  treatment_history: "clinical.read",
  patient_file: "clinical.read",
  receipt: "finance.collect",
  account_statement: "finance.collect",
  vaccine_card: "clinical.read",
  visit_record: "clinical.read",
  prescription: "clinical.read",
  lab_result: "clinical.read",
} as const satisfies Record<
  (typeof PATIENT_EXPORT_KINDS)[number],
  import("./permissions.js").Permission
>
/** Spreadsheet (CSV) exports of clinic lists. */
export const LIST_EXPORT_KINDS = [
  "patients",
  "treatments",
  "appointments",
  "payments",
  "debtors",
  "expenses",
  "earnings",
  "installments",
  "reports",
  "inventory",
  "messages",
] as const
export type ListExportKind = (typeof LIST_EXPORT_KINDS)[number]
/** Permission needed to export each list (on top of reading it). */
export const LIST_EXPORT_PERMISSION = {
  patients: "reports.view",
  treatments: "clinical.read",
  appointments: "appointments.read",
  payments: "finance.read",
  debtors: "finance.read",
  expenses: "finance.read",
  earnings: "finance.read",
  installments: "finance.read",
  reports: "reports.view",
  inventory: "inventory.read",
  messages: "messages.send",
} as const satisfies Record<ListExportKind, import("./permissions.js").Permission>

export const patientExportSchema = z.object({
  kind: z.enum(PATIENT_EXPORT_KINDS),
  planId: z.uuid().optional(),
  paymentId: z.uuid().optional(),
  /** The examination or prescription printed (vet, K-051). */
  recordId: z.uuid().optional(),
})
export const listExportSchema = z.object({
  kind: z.enum(LIST_EXPORT_KINDS),
  count: z.number().int().min(0).max(1_000_000),
})
export type PatientExportInput = z.infer<typeof patientExportSchema>
export type ListExportInput = z.infer<typeof listExportSchema>

/** Server-sent change notice (K-038). Never carries patient data. */
export type RealtimeEvent = { type: "appointments"; branchId?: string }

/** IANA time zone the runtime knows (clinic calendar, K-038). */
export function isTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz })
    return true
  } catch {
    return false
  }
}
