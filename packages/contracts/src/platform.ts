import { z } from "zod"

// --- platform admin panel (K-033) -------------------------------------------
// Super Admin sees clinic metadata, members (staff, not patients), activity
// counts and the audit trail. Patient data only through a support grant (K-007).

export const PLATFORM_ROLES = ["owner", "support", "billing"] as const
export type PlatformRole = (typeof PLATFORM_ROLES)[number]

export type ClinicStatus = "trial" | "active" | "suspended" | "cancelled"

export type PlatformMe = {
  id: string
  email: string
  fullName: string
  role: PlatformRole
  totpEnabled: boolean
  mfaVerified: boolean
}

export type PlatformClinicRow = {
  id: string
  name: string
  slug: string
  status: ClinicStatus
  trialEndsAt: string | null
  suspendedAt: string | null
  createdAt: string
  memberCount: number
  ownerName: string | null
  ownerEmail: string | null
  /** Last audit event of the clinic (last 90 days), as an activity signal. */
  lastActivityAt: string | null
  tags: string[]
}

export type PlatformOverview = {
  clinics: Record<ClinicStatus, number> & { total: number }
  /** Signups per day for the last 30 days (Europe/Istanbul), oldest first. */
  signups: { day: string; count: number }[]
  /** Trials ending within 7 days, soonest first. */
  trialsEnding: { id: string; name: string; trialEndsAt: string }[]
  /** Clinics with any audit event in the last 7 days. */
  activeLast7Days: number
  /** Support grants this admin can use now. */
  activeGrants: number
  ai: { month: string; tokens: number; requests: number; clinics: number }
  /** Clinics signed up in the last 90 days and how far they got (K-034). */
  onboarding: OnboardingFunnel
  /** Trial / active clinics without staff activity for 7+ days, longest first. */
  stalled: StalledClinic[]
}

export type OnboardingFunnel = {
  days: number
  signedUp: number
  firstPatient: number
  firstAppointment: number
  firstPayment: number
  /** Staff activity in the last 7 days. */
  activeNow: number
}

export type StalledClinic = {
  id: string
  name: string
  status: ClinicStatus
  createdAt: string
  /** Null: no staff activity in the last 90 days. */
  lastActivityAt: string | null
}

export type PlatformMember = {
  membershipId: string
  userId: string
  fullName: string
  email: string
  role: string
  isActive: boolean
  totpEnabled: boolean
  /** Locked after too many failed logins. */
  locked: boolean
  /** Last use of any session of the user. */
  lastSeenAt: string | null
  createdAt: string
}

export type PlatformClinicDetail = PlatformClinicRow & {
  timezone: string
  suspendedReason: string | null
  aiAssistant: boolean
  members: PlatformMember[]
  /** Audit events in the last 30 days. */
  events30d: number
  ai: {
    month: string
    tokens: number
    requests: number
    /** Effective limit this month (base + bonus); 0 = none. */
    limit: number
    /** Clinic-specific monthly limit; null = default. */
    monthlyTokens: number | null
    defaultTokens: number
    /** Extra tokens for this month only. */
    bonusTokens: number
  }
  /** Modules switched off for this clinic. */
  disabledFeatures: ClinicFeature[]
  onboarding: ClinicOnboarding
}

/** First time each step happened (from the audit log); null = not yet. */
export type ClinicOnboarding = {
  firstPatientAt: string | null
  firstAppointmentAt: string | null
  firstPaymentAt: string | null
  invitedStaffAt: string | null
}

// --- clinic account settings (K-034) ----------------------------------------

/** Modules the platform can switch off per clinic. */
export const CLINIC_FEATURES = ["assistant", "inventory", "messaging", "reports"] as const
export type ClinicFeature = (typeof CLINIC_FEATURES)[number]

/** Permissions that belong to a module; off module → the guard refuses them. */
export const FEATURE_PERMISSIONS: Record<ClinicFeature, readonly string[]> = {
  assistant: [],
  inventory: ["inventory.read", "inventory.write"],
  messaging: ["messages.send"],
  reports: ["reports.view", "reports.own"],
}

const tag = z.string().trim().min(1).max(30)

export const updateClinicAccountSchema = z.object({
  tags: z.array(tag).max(10).optional(),
  /** Null = back to the default limit. */
  aiMonthlyTokens: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
  /** Extra tokens for the current month (replaces this month's bonus). */
  aiBonusTokens: z.number().int().min(0).max(1_000_000_000).optional(),
  disabledFeatures: z.array(z.enum(CLINIC_FEATURES)).optional(),
})
export type UpdateClinicAccountInput = z.infer<typeof updateClinicAccountSchema>

export const createClinicNoteSchema = z.object({
  body: z.string().trim().min(1).max(4000),
  pinned: z.boolean().default(false),
})
export type CreateClinicNoteInput = z.infer<typeof createClinicNoteSchema>
export const updateClinicNoteSchema = z.object({ pinned: z.boolean() })

export type ClinicNote = {
  id: string
  body: string
  pinned: boolean
  authorId: string | null
  authorName: string | null
  createdAt: string
}

// --- clinic user support (K-034) ----------------------------------------------

export const MEMBER_SUPPORT_ACTIONS = [
  "password-reset",
  "reset-2fa",
  "unlock",
  "revoke-sessions",
  "make-owner",
] as const
export type MemberSupportAction = (typeof MEMBER_SUPPORT_ACTIONS)[number]

// --- announcements (K-034) ------------------------------------------------------

export const ANNOUNCEMENT_LEVELS = ["info", "warning", "maintenance"] as const
export type AnnouncementLevel = (typeof ANNOUNCEMENT_LEVELS)[number]

export const createAnnouncementSchema = z
  .object({
    title: z.string().trim().min(3).max(120),
    body: z.string().trim().max(1000).optional(),
    level: z.enum(ANNOUNCEMENT_LEVELS).default("info"),
    /** Omitted / null = every clinic. */
    clinicIds: z.array(z.uuid()).min(1).max(500).nullable().optional(),
    startsAt: z.iso.datetime({ offset: true }).optional(),
    endsAt: z.iso.datetime({ offset: true }).optional(),
  })
  .refine((a) => !a.endsAt || !a.startsAt || a.endsAt > a.startsAt, {
    message: "endsAt must be after startsAt",
    path: ["endsAt"],
  })
export type CreateAnnouncementInput = z.infer<typeof createAnnouncementSchema>

export type Announcement = {
  id: string
  title: string
  body: string | null
  level: AnnouncementLevel
  startsAt: string
  endsAt: string | null
}

export type PlatformAnnouncement = Announcement & {
  clinicIds: string[] | null
  /** Names of the targeted clinics (same order as clinicIds). */
  clinicNames: string[]
  createdByName: string | null
  createdAt: string
  state: "scheduled" | "live" | "ended"
}

// --- system health (K-034) --------------------------------------------------------

export type PlatformSystem = {
  checkedAt: string
  version: string
  environment: string
  uptimeSeconds: number
  node: string
  database: {
    ok: boolean
    latencyMs: number | null
    sizeBytes: number | null
    version: string | null
  }
  valkey: { ok: boolean; latencyMs: number | null }
  /** `total`: migrations shipped with this build; applied < total → pending. */
  migrations: { applied: number; total: number; latest: string | null; appliedAt: string | null }
  /** Months ahead that already have an audit partition (worker keeps ≥ 1). */
  auditPartitionsAhead: number
  /** 5xx responses per hour, last 24 hours, oldest first. */
  serverErrors: { hour: string; count: number }[]
  integrations: { name: string; configured: boolean }[]
}

export const extendTrialSchema = z.object({ trialEndsAt: z.iso.date() })
export type ExtendTrialInput = z.infer<typeof extendTrialSchema>

export const platformAuditQuerySchema = z.object({
  clinicId: z.uuid().optional(),
  actorType: z.enum(["user", "platform", "system", "anonymous"]).optional(),
  /** Only platform actions (`platform.*`, `support.*`). */
  platformOnly: z.stringbool().optional(),
  /** Keyset cursor: rows with a smaller id. */
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
})
export type PlatformAuditQuery = z.infer<typeof platformAuditQuerySchema>

export type PlatformAuditRow = {
  id: number
  occurredAt: string
  clinicId: string | null
  clinicName: string | null
  actorType: "user" | "platform" | "system" | "anonymous"
  actorName: string | null
  action: string
  entityType: string | null
  meta: Record<string, unknown>
}

export type PlatformAuditPage = { items: PlatformAuditRow[]; next: number | null }
