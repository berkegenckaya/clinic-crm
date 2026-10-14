import { sql } from "drizzle-orm"
import { boolean, check, index, integer, text, uniqueIndex, uuid } from "drizzle-orm/pg-core"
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
