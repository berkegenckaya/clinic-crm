import { sql } from "drizzle-orm"
import { boolean, check, index, integer, jsonb, text, uniqueIndex, uuid } from "drizzle-orm/pg-core"
import { app, bytea, citext, createdAt, id, tstz, updatedAt } from "./_common.js"
import { clinics } from "./tenancy.js"
import { users } from "./identity.js"

export const PLATFORM_ROLES = ["owner", "support", "billing"] as const
export type PlatformRole = (typeof PLATFORM_ROLES)[number]

/**
 * Platform operators (Super Admin). Deliberately separate from users and
 * memberships: a clinic-side bug can never escalate into platform access.
 */
export const platformAdmins = app.table(
  "platform_admins",
  {
    id: id(),
    email: citext("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    fullName: text("full_name").notNull(),
    role: text("role").$type<PlatformRole>().notNull().default("owner"),
    totpSecretEnc: bytea("totp_secret_enc"),
    totpEnabledAt: tstz("totp_enabled_at"),
    failedLoginCount: integer("failed_login_count").notNull().default(0),
    lockedUntil: tstz("locked_until"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("platform_admins_email_key").on(t.email),
    check("platform_admins_role_check", sql`${t.role} in ('owner', 'support', 'billing')`),
  ],
)

export const platformSessions = app.table(
  "platform_sessions",
  {
    id: id(),
    platformAdminId: uuid("platform_admin_id")
      .notNull()
      .references(() => platformAdmins.id, { onDelete: "cascade" }),
    familyId: uuid("family_id").notNull(),
    refreshTokenHash: text("refresh_token_hash").notNull(),
    /** Session passed a TOTP check; survives refresh-token rotation. */
    mfaVerified: boolean("mfa_verified").notNull().default(false),
    userAgent: text("user_agent"),
    ip: text("ip"),
    createdAt: createdAt(),
    lastUsedAt: tstz("last_used_at").notNull().defaultNow(),
    expiresAt: tstz("expires_at").notNull(),
    revokedAt: tstz("revoked_at"),
    revokedReason: text("revoked_reason"),
  },
  (t) => [
    uniqueIndex("platform_sessions_refresh_token_hash_key").on(t.refreshTokenHash),
    index("platform_sessions_family_id_idx").on(t.familyId),
  ],
)

/**
 * Time-boxed access a clinic owner grants to the platform team. Without an
 * active grant, platform admins cannot read any patient data (enforced in the
 * API and again in RLS via app.has_support_grant()).
 */
export const supportAccessGrants = app.table(
  "support_access_grants",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    grantedBy: uuid("granted_by")
      .notNull()
      .references(() => users.id),
    /** Null = any platform admin with support rights. */
    platformAdminId: uuid("platform_admin_id").references(() => platformAdmins.id),
    scope: text("scope").notNull().default("read"),
    reason: text("reason"),
    expiresAt: tstz("expires_at").notNull(),
    revokedAt: tstz("revoked_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("support_access_grants_clinic_id_idx").on(t.clinicId, t.expiresAt),
    check("support_access_grants_scope_check", sql`${t.scope} in ('read', 'write')`),
    check("support_access_grants_expiry_check", sql`${t.expiresAt} > ${t.createdAt}`),
  ],
)

/** Clinic modules the platform can switch off per clinic (K-034). */
export const CLINIC_FEATURES = ["assistant", "inventory", "messaging", "reports"] as const
export type ClinicFeature = (typeof CLINIC_FEATURES)[number]

/**
 * Platform-controlled settings of a clinic (K-034): tags, AI quota, feature
 * switches. Kept out of `clinics` because clinic staff can update that row;
 * this one only the platform writes. A missing row means the defaults.
 */
export const clinicAccounts = app.table("clinic_accounts", {
  clinicId: uuid("clinic_id")
    .primaryKey()
    .references(() => clinics.id, { onDelete: "cascade" }),
  tags: text("tags")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  /** Monthly AI token limit; null = the environment default. */
  aiMonthlyTokens: integer("ai_monthly_tokens"),
  /** One-off extra tokens, only for `aiBonusMonth` ("2026-10"). */
  aiBonusTokens: integer("ai_bonus_tokens").notNull().default(0),
  aiBonusMonth: text("ai_bonus_month"),
  /** Only switched-off modules are stored: { inventory: false }. */
  features: jsonb("features")
    .$type<Partial<Record<ClinicFeature, boolean>>>()
    .notNull()
    .default({}),
  updatedAt: updatedAt(),
})

/** Internal notes of the platform team about a clinic. Never shown to the clinic. */
export const clinicNotes = app.table(
  "clinic_notes",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    authorId: uuid("author_id").references(() => platformAdmins.id, { onDelete: "set null" }),
    body: text("body").notNull(),
    pinned: boolean("pinned").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("clinic_notes_clinic_id_idx").on(t.clinicId, t.createdAt)],
)

export const ANNOUNCEMENT_LEVELS = ["info", "warning", "maintenance"] as const

/** Banner shown in the clinic panel; all clinics or a chosen list. */
export const announcements = app.table(
  "announcements",
  {
    id: id(),
    title: text("title").notNull(),
    body: text("body"),
    level: text("level").$type<(typeof ANNOUNCEMENT_LEVELS)[number]>().notNull().default("info"),
    /** Null = every clinic. */
    clinicIds: uuid("clinic_ids").array(),
    startsAt: tstz("starts_at").notNull().defaultNow(),
    endsAt: tstz("ends_at"),
    createdBy: uuid("created_by").references(() => platformAdmins.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    index("announcements_starts_at_idx").on(t.startsAt),
    check("announcements_level_check", sql`${t.level} in ('info', 'warning', 'maintenance')`),
    check("announcements_period_check", sql`${t.endsAt} is null or ${t.endsAt} > ${t.startsAt}`),
  ],
)
