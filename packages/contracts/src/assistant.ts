import { z } from "zod"

// --- AI assistant (K-026) ---------------------------------------------------
// Read-only questions over the clinic's data. Each tool returns the full rows
// for the chat UI; the language model only receives a short summary of them.

/** The panel page the member has open, so "this patient" / "that day" need no name. */
export const assistantContextSchema = z.object({
  path: z.string().max(200),
  patientId: z.uuid().optional(),
  date: z.iso.date().optional(),
})
export type AssistantContext = z.infer<typeof assistantContextSchema>

/** Chat request: the UI message history kept in the browser (validated by the AI SDK). */
export const assistantChatSchema = z.object({
  messages: z.array(z.unknown()).min(1).max(40),
  context: assistantContextSchema.optional(),
})

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)

/** Write tools: the member approves each call in the chat before it runs. */
export const assistantCreateAppointmentSchema = z.object({
  patientId: z.uuid(),
  unitId: z.uuid().describe("findFreeSlots sonucundaki ünit id'si"),
  doctorId: z.uuid().optional().describe("findFreeSlots sonucundaki hekim id'si"),
  date: z.iso.date().describe("YYYY-AA-GG"),
  time: hhmm.describe("Başlangıç saati SS:DD (klinik saati)"),
  durationMinutes: z.number().int().min(5).max(480),
  title: z.string().trim().max(200).optional().describe("Örn. Kontrol, Dolgu"),
})
export type AssistantCreateAppointmentInput = z.infer<typeof assistantCreateAppointmentSchema>

export const assistantRecordPaymentSchema = z.object({
  patientId: z.uuid(),
  amount: z.number().positive().max(1_000_000_000).describe("Türk lirası, ör. 1250.50"),
  method: z.enum(["cash", "card", "transfer", "other"]),
  notes: z.string().trim().max(500).optional(),
})
export type AssistantRecordPaymentInput = z.infer<typeof assistantRecordPaymentSchema>
export type AssistantChatInput = z.infer<typeof assistantChatSchema>

export type AssistantStatus = {
  /** The clinic turned the assistant on (Klinik ayarları). */
  enabled: boolean
  /** The server has a model configured. */
  configured: boolean
}

type PatientRef = { id: string; fileNo: number; firstName: string; lastName: string }

export type AssistantPatients = {
  query: string
  patients: (PatientRef & { phoneE164: string | null })[]
}

export type AssistantPatientCard = {
  patient: PatientRef & { phoneE164: string | null; email: string | null; birthDate: string | null }
}

export type AssistantAppointments = {
  from: string
  to: string
  patient: PatientRef | null
  appointments: {
    id: string
    version: number
    startsAt: string
    endsAt: string
    status: "scheduled" | "completed" | "cancelled" | "no_show"
    title: string | null
    doctorName: string | null
    patient: PatientRef & { phoneE164: string | null }
  }[]
}

export type AssistantDebtors = {
  total: number
  debtors: {
    patient: PatientRef & { phoneE164: string | null }
    balance: number
    lastPaymentAt: string | null
    overdue: { count: number; amount: number } | null
  }[]
}

export type AssistantTreatments = {
  patient: PatientRef
  plans: {
    id: string
    name: string
    status: "draft" | "approved" | "rejected"
    doctorName: string | null
    items: {
      id: string
      name: string
      tooth: number | null
      surfaces: string[]
      jaw: string | null
      price: number
      discount: number
      status: "planned" | "done" | "cancelled"
      doneAt: string | null
    }[]
  }[]
}

export type AssistantAccount = {
  patient: PatientRef
  charged: number
  received: number
  refunded: number
  /** Positive: the patient owes; negative: money in advance. */
  balance: number
  planned: number
  nextInstallment: { dueDate: string; amount: number; status: string } | null
}

export type AssistantInstallments = {
  range: "overdue" | "today" | "week" | "month" | "all"
  installments: {
    id: string
    dueDate: string
    seq: number
    amount: number
    paid: number
    status: "paid" | "partial" | "overdue" | "due"
    patient: PatientRef & { phoneE164: string | null }
  }[]
}

export type AssistantFinanceSummary = {
  from: string
  to: string
  received: number
  refunded: number
  net: number
  expenses: number
  charged: number
  doneCount: number
  receivable: number
  debtorCount: number
}

export type AssistantWaitingTreatments = {
  total: number
  patients: {
    patient: PatientRef
    count: number
    total: number
    oldestAt: string
  }[]
}

export type AssistantFreeSlots = {
  date: string
  durationMinutes: number
  doctor: { id: string; name: string } | null
  units: {
    unitId: string
    unitName: string
    branchName: string
    /** Free start times, "HH:MM" in the clinic's time zone. */
    slots: string[]
  }[]
  /** Treating members the model may assign (id + name). */
  doctors: { id: string; name: string }[]
}

export type AssistantCreatedAppointment = {
  id: string
  startsAt: string
  endsAt: string
  title: string | null
  doctorName: string | null
  patient: PatientRef
}

export type AssistantRecordedPayment = {
  id: string
  amount: number
  method: "cash" | "card" | "transfer" | "other"
  receiptNo: number
  patient: PatientRef
}
