import { sql } from "drizzle-orm"
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import { app, citext, createdAt, id, tstz, updatedAt } from "./_common.js"
import { users } from "./identity.js"

export const CLINIC_STATUSES = ["trial", "active", "suspended", "cancelled"] as const
/** Kind of practice (K-044): picks the clinical modules, terms and brand. Fixed at signup. */
export const CLINIC_VERTICALS = ["dental", "vet"] as const
export type ClinicVertical = (typeof CLINIC_VERTICALS)[number]
export const CLINIC_ROLES = ["owner", "admin", "doctor", "assistant", "accountant"] as const
export type ClinicRole = (typeof CLINIC_ROLES)[number]

export type ClinicSettings = {
  /** Which patients a doctor can see (plan: Yetki modeli). */
  doctorPatientScope?: "all" | "own"
  /** Calendar grid step in minutes (K-019). Default 15. */
  slotMinutes?: 10 | 15 | 20 | 30
  /** AI assistant on/off (K-026). Off by default: data leaves for the model provider. */
  aiAssistant?: boolean
  /** Veterinary: days before the due date a vaccine reminder is listed (K-046). Default 7. */
  vaccineReminderDays?: number
  /** Days after an unanswered reminder before the patient is listed again (V2.1). Default 7. */
  reminderRepeatDays?: number
  /** Reminders before a row counts as "no answer" (V2.1). Default 2. */
  reminderMaxCount?: number
  /** Veterinary: service charged for an examination (K-051); null = none, unset = "Muayene". */
  examCatalogId?: string | null
}

/** Weekly opening hours, keyed by ISO weekday 1 (Mon) .. 7 (Sun). Times are "HH:MM". */
export type WorkingHours = Partial<
  Record<"1" | "2" | "3" | "4" | "5" | "6" | "7", { open: string; close: string }[]>
>

/** The tenant. */
export const clinics = app.table(
  "clinics",
  {
    id: id(),
    name: text("name").notNull(),
    slug: citext("slug").notNull(),
    timezone: text("timezone").notNull().default("Europe/Istanbul"),
    status: text("status").notNull().default("trial"),
    trialEndsAt: tstz("trial_ends_at"),
    suspendedAt: tstz("suspended_at"),
    suspendedReason: text("suspended_reason"),
    settings: jsonb("settings").$type<ClinicSettings>().notNull().default({}),
    vertical: text("vertical").$type<ClinicVertical>().notNull().default("dental"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("clinics_slug_key").on(t.slug),
    check(
      "clinics_status_check",
      sql`${t.status} in ('trial', 'active', 'suspended', 'cancelled')`,
    ),
    check("clinics_vertical_check", sql`${t.vertical} in ('dental', 'vet')`),
  ],
)

export const branches = app.table(
  "branches",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    phoneE164: text("phone_e164"),
    address: text("address"),
    workingHours: jsonb("working_hours").$type<WorkingHours>().notNull().default({}),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  // (clinic_id, id) lets child tables reference a branch *of the same clinic*,
  // so a cross-tenant reference is impossible at the database level.
  (t) => [unique("branches_clinic_id_id_key").on(t.clinicId, t.id)],
)

export const memberships = app.table(
  "memberships",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").$type<ClinicRole>().notNull(),
    /** Empty array = all branches (owner/admin always see all). */
    branchIds: uuid("branch_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("memberships_clinic_id_user_id_key").on(t.clinicId, t.userId),
    unique("memberships_clinic_id_id_key").on(t.clinicId, t.id),
    index("memberships_user_id_idx").on(t.userId),
    check(
      "memberships_role_check",
      sql`${t.role} in ('owner', 'admin', 'doctor', 'assistant', 'accountant')`,
    ),
  ],
)

export const doctorProfiles = app.table(
  "doctor_profiles",
  {
    membershipId: uuid("membership_id").primaryKey(),
    clinicId: uuid("clinic_id").notNull(),
    title: text("title"),
    specialty: text("specialty"),
    calendarColor: text("calendar_color"),
    /** Commission in basis points (1250 = 12.50 %). */
    commissionRateBp: integer("commission_rate_bp"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "doctor_profiles_membership_fk",
      columns: [t.clinicId, t.membershipId],
      foreignColumns: [memberships.clinicId, memberships.id],
    }).onDelete("cascade"),
  ],
)

/** Treatment chairs. */
export const units = app.table(
  "units",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    name: text("name").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "units_branch_fk",
      columns: [t.clinicId, t.branchId],
      foreignColumns: [branches.clinicId, branches.id],
    }).onDelete("cascade"),
    index("units_clinic_id_branch_id_idx").on(t.clinicId, t.branchId),
    // Lets appointments reference a unit of the same clinic *and* branch.
    unique("units_clinic_id_branch_id_id_key").on(t.clinicId, t.branchId, t.id),
  ],
)

/** Per-clinic gapless counters (patient file number, invoice number …). */
export const clinicCounters = app.table(
  "clinic_counters",
  {
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    value: bigint("value", { mode: "number" }).notNull().default(0),
  },
  (t) => [primaryKey({ name: "clinic_counters_pkey", columns: [t.clinicId, t.name] })],
)

export const invitations = app.table(
  "invitations",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    email: citext("email").notNull(),
    role: text("role").$type<ClinicRole>().notNull(),
    branchIds: uuid("branch_ids")
      .array()
      .notNull()
      .default(sql`'{}'::uuid[]`),
    tokenHash: text("token_hash").notNull(),
    invitedBy: uuid("invited_by").references(() => users.id, { onDelete: "set null" }),
    expiresAt: tstz("expires_at").notNull(),
    acceptedAt: tstz("accepted_at"),
    revokedAt: tstz("revoked_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("invitations_token_hash_key").on(t.tokenHash),
    index("invitations_clinic_id_idx").on(t.clinicId),
    check(
      "invitations_role_check",
      sql`${t.role} in ('owner', 'admin', 'doctor', 'assistant', 'accountant')`,
    ),
  ],
)
