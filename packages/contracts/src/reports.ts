import { z } from "zod"

// --- reports (K-030) --------------------------------------------------------
// Read-only figures computed from the clinic's own data; no report table.
// Amounts are kuruş, periods are [from, to) instants, buckets and weekdays
// are in the clinic's time zone.

export const REPORT_KINDS = [
  "overview",
  "doctors",
  "treatments",
  "appointments",
  "patients",
] as const
export type ReportKind = (typeof REPORT_KINDS)[number]

const datetime = z.iso.datetime({ offset: true })
export const reportPeriodSchema = z.object({ from: datetime, to: datetime }).refine((v) => {
  const span = Date.parse(v.to) - Date.parse(v.from)
  return span > 0 && span <= 3700 * 86_400_000
}, "Tarih aralığı geçersiz")
export type ReportPeriodInput = z.infer<typeof reportPeriodSchema>

export type ReportKpis = {
  /** Net price of treatments performed. */
  charged: number
  doneCount: number
  treatedPatients: number
  /** Payments minus refunds, cancelled ones excluded. */
  collected: number
  expenses: number
  newPatients: number
  appointments: number
  completed: number
  noShow: number
  cancelled: number
  /** Plans written in the period, and those of them approved. */
  proposedCount: number
  proposedValue: number
  acceptedCount: number
  acceptedValue: number
}

export type ReportOverview = {
  bucket: "day" | "month"
  current: ReportKpis
  /** The same length right before the period, for the trend. */
  previous: ReportKpis
  series: {
    /** "2026-10" or "2026-10-05". */
    key: string
    charged: number
    collected: number
    expenses: number
    newPatients: number
    appointments: number
  }[]
}

export type ReportDoctor = {
  membershipId: string
  fullName: string
  role: string
  isActive: boolean
  doneCount: number
  charged: number
  treatedPatients: number
  appointments: number
  completed: number
  noShow: number
  proposedCount: number
  proposedValue: number
  acceptedCount: number
  acceptedValue: number
  /** Payments booked against this doctor's plans. */
  collectedOnPlans: number
}

export type ReportTreatments = {
  top: {
    name: string
    category: string | null
    count: number
    charged: number
    discount: number
  }[]
  byCategory: { category: string | null; count: number; charged: number }[]
  plans: {
    status: "draft" | "approved" | "rejected"
    count: number
    value: number
  }[]
  /** Approved but not yet performed, today (not limited to the period). */
  pending: { count: number; value: number; patients: number }
}

export type ReportAppointments = {
  byStatus: {
    status: "scheduled" | "arrived" | "completed" | "cancelled" | "no_show"
    count: number
  }[]
  /** ISO weekday 1 (Mon) – 7, local hour 0–23; cancelled ones excluded. */
  heatmap: { weekday: number; hour: number; count: number }[]
  units: {
    unitId: string
    unitName: string
    branchName: string
    count: number
    bookedMinutes: number
    /** From the branch's working hours over the period (Mon–Sat 09–18 if none set). */
    openMinutes: number
  }[]
  /** Average days between booking and the visit. */
  avgLeadDays: number | null
}

export type ReportPatients = {
  newPatients: number
  /** Patients with a visit or a performed treatment in the period. */
  active: number
  activeNew: number
  bySource: { source: string | null; count: number }[]
  byGender: { gender: string | null; count: number }[]
  /** "0-17", "18-29", "30-44", "45-64", "65+", null = no birth date. */
  byAge: { group: string | null; count: number }[]
}

export type ReportResult =
  | { kind: "overview"; data: ReportOverview }
  | { kind: "doctors"; data: ReportDoctor[] }
  | { kind: "treatments"; data: ReportTreatments }
  | { kind: "appointments"; data: ReportAppointments }
  | { kind: "patients"; data: ReportPatients }

/** The assistant's report card: one report over local days [from, to] (inclusive). */
export type AssistantReport = ReportResult & { from: string; to: string }
