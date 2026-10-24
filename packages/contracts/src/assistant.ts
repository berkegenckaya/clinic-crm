import { z } from "zod"
import type { AnamnesisData } from "./anamnesis.js"
import type { ClientKind, Species } from "./veterinary.js"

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

/** A user message's metadata: the page it was sent from (K-029). */
export const assistantMessageMetadataSchema = z
  .object({ context: assistantContextSchema.optional() })
  .optional()
export type AssistantMessageMetadata = z.infer<typeof assistantMessageMetadataSchema>

/** Chat request: the UI message history kept in the browser (validated by the AI SDK). */
export const assistantChatSchema = z.object({
  messages: z.array(z.unknown()).min(1).max(40),
})

export type AssistantChatInput = z.infer<typeof assistantChatSchema>

/** This month's model usage of the clinic (K-029). */
export type AssistantUsageSummary = {
  /** "2026-10" in the clinic's time zone. */
  month: string
  /** Billable tokens: cached input counts a tenth. */
  tokens: number
  requests: number
  /** Monthly limit; 0 = none. */
  limit: number
}

export type AssistantStatus = {
  /** The clinic turned the assistant on (Klinik ayarları). */
  enabled: boolean
  /** The platform allows the assistant for this clinic (K-034). */
  allowed: boolean
  /** The server has a model configured. */
  configured: boolean
  usage: AssistantUsageSummary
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
    status: "scheduled" | "arrived" | "completed" | "cancelled" | "no_show"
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
  installmentPlanId: string | null
  /** Latest payments first (not cancelled), for "cancel that payment". */
  payments: {
    id: string
    paidAt: string
    kind: "payment" | "refund"
    method: "cash" | "card" | "transfer" | "other"
    amount: number
    receiptNo: number
  }[]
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

export type AssistantAnamnesis = {
  patient: PatientRef
  /** null: nothing recorded yet. */
  recordedAt: string | null
  conditions: string[]
  allergies: string[]
  otherConditions: string | null
  otherAllergies: string | null
  medications: string | null
  flags: {
    anticoagulant: boolean
    bisphosphonate: boolean
    pregnant: boolean
    breastfeeding: boolean
    smoker: boolean
    alcohol: boolean
  }
}

export type AssistantChart = {
  patient: PatientRef
  findings: { id: string; tooth: number; surfaces: string[]; kind: string; notes: string | null }[]
}

export type AssistantPayments = {
  from: string
  to: string
  payments: {
    id: string
    paidAt: string
    kind: "payment" | "refund"
    method: "cash" | "card" | "transfer" | "other"
    amount: number
    receiptNo: number
    patient: PatientRef
  }[]
}

export type AssistantNotifications = {
  unread: number
  items: {
    key: string
    kind: string
    severity: "high" | "normal" | "info"
    at: string
    state: "new" | "read" | "snoozed"
    patient: PatientRef | null
  }[]
}

export type AssistantResources = {
  branches: { id: string; name: string }[]
  units: { id: string; name: string; branchName: string }[]
  doctors: { id: string; name: string }[]
}

export type AssistantCatalog = {
  query: string
  items: { id: string; name: string; category: string; scope: string; price: number | null }[]
}

// --- Day briefing and patient summary (K-028) -------------------------------

/**
 * Today's appointments with what the team should know before each patient
 * comes in. A field is missing when the member's role cannot see it.
 */
export type AssistantBriefing = {
  day: string
  counts: { total: number; done: number; noShow: number; waiting: number }
  appointments: {
    id: string
    /** For marking the visit from the card (K-053). */
    version: number
    startsAt: string
    endsAt: string
    status: "scheduled" | "arrived" | "completed" | "cancelled" | "no_show"
    title: string | null
    doctorName: string | null
    patient: PatientRef & {
      phoneE164: string | null
      /** Veterinary clinics (K-053); null for dental patients. */
      animal: { species: Species } | null
      owner: { kind: ClientKind; firstName: string; lastName: string | null } | null
    }
    /** Current medical history (clinical.read); null: never recorded. */
    anamnesis?: AnamnesisData | null
    /** Kuruş; positive: the patient owes (finance.collect). */
    balance?: number
    overdue?: { count: number; amount: number } | null
    /** Treatments waiting in an approved plan (clinical.read). */
    waitingItems?: number
  }[]
}

/** A short AI-written summary of one patient's record (no health history). */
export type AssistantPatientSummary = { text: string; generatedAt: string }
