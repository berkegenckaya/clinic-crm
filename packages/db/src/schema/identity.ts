import { sql } from "drizzle-orm"
import { boolean, check, index, integer, text, uniqueIndex, uuid } from "drizzle-orm/pg-core"
import { app, bytea, citext, createdAt, id, tstz, updatedAt } from "./_common.js"

/** Clinic-side people. A user can belong to several clinics through memberships. */
export const users = app.table(
  "users",
  {
    id: id(),
    email: citext("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    fullName: text("full_name").notNull(),
    phoneE164: text("phone_e164"),
    locale: text("locale").notNull().default("tr"),
    emailVerifiedAt: tstz("email_verified_at"),
    totpSecretEnc: bytea("totp_secret_enc"),
    totpEnabledAt: tstz("totp_enabled_at"),
    failedLoginCount: integer("failed_login_count").notNull().default(0),
    lockedUntil: tstz("locked_until"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("users_email_key").on(t.email)],
)

/**
 * Refresh-token sessions. Tokens rotate on every use; reuse of an old token in
 * the same family revokes the whole family (stolen token detection).
 */
export const sessions = app.table(
  "sessions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    familyId: uuid("family_id").notNull(),
    refreshTokenHash: text("refresh_token_hash").notNull(),
    /** Session passed a TOTP check; survives refresh-token rotation. */
    mfaVerified: boolean("mfa_verified").notNull().default(false),
    /** Clinic selected in this session; restored on refresh. */
    activeClinicId: uuid("active_clinic_id"),
    userAgent: text("user_agent"),
    ip: text("ip"),
    createdAt: createdAt(),
    lastUsedAt: tstz("last_used_at").notNull().defaultNow(),
    expiresAt: tstz("expires_at").notNull(),
    revokedAt: tstz("revoked_at"),
    revokedReason: text("revoked_reason"),
  },
  (t) => [
    uniqueIndex("sessions_refresh_token_hash_key").on(t.refreshTokenHash),
    index("sessions_user_id_idx").on(t.userId),
    index("sessions_family_id_idx").on(t.familyId),
  ],
)

/** One-time tokens for e-mail verification and password reset. */
export const emailTokens = app.table(
  "email_tokens",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: text("purpose").notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: tstz("expires_at").notNull(),
    usedAt: tstz("used_at"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("email_tokens_token_hash_key").on(t.tokenHash),
    check("email_tokens_purpose_check", sql`${t.purpose} in ('verify_email', 'reset_password')`),
  ],
)
