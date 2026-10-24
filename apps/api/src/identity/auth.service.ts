import { Inject, Injectable } from "@nestjs/common"
import { and, eq, gt, isNull } from "drizzle-orm"
import {
  FEATURE_PERMISSIONS,
  hasPermission,
  PERMISSIONS,
  type ClinicRole,
  type LoginInput,
  type SignupInput,
} from "@clinic/contracts"
import { branches, clinics, emailTokens, memberships, units, users } from "@clinic/db"
import { anonymous, userContext, type ClinicActor } from "../common/actor.js"
import { randomToken, sha256 } from "../common/crypto.js"
import { badRequest, conflict, forbidden, unauthorized } from "../common/errors.js"
import { ENV, mfaRequiredFor, type Env } from "../config/env.js"
import { AuditService } from "../audit/audit.service.js"
import { CatalogService } from "../clinical/catalog.service.js"
import { DbService, newId, setClinicContext } from "../db/db.service.js"
import { ClinicAccountService } from "../platform/clinic-account.service.js"
import { resetPasswordMail, verifyEmailMail } from "./mail-templates.js"
import { MailService } from "./mail.service.js"
import { MembershipService } from "./membership.service.js"
import { LOCK_MINUTES, MAX_FAILED_LOGINS, PasswordService } from "./password.service.js"
import { SessionsService, type ClientMeta, type SessionState } from "./sessions.service.js"
import { TokensService } from "./tokens.service.js"
import { TotpService } from "./totp.service.js"

export const TRIAL_DAYS = 14
const EMAIL_TOKEN_TTL_MS = { verify_email: 48 * 3600_000, reset_password: 3600_000 } as const

export type IssuedSession = { access: string; refresh: string }
export type LoginResult =
  { kind: "session"; session: IssuedSession } | { kind: "mfa"; mfaToken: string }

@Injectable()
export class AuthService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly db: DbService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
    private readonly tokens: TokensService,
    private readonly totp: TotpService,
    private readonly memberships: MembershipService,
    private readonly mail: MailService,
    private readonly audit: AuditService,
    private readonly accounts: ClinicAccountService,
  ) {}

  /** Creates user + clinic (trial) + main branch + owner membership in one transaction. */
  async signup(input: SignupInput, meta: ClientMeta): Promise<IssuedSession> {
    const passwordHash = await this.passwords.hash(input.password)
    const { userId, clinicId } = await this.db.tx(anonymous(meta.ip), async (tx) => {
      const [existing] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, input.email))
      if (existing) throw conflict("EMAIL_TAKEN")

      const [user] = await tx
        .insert(users)
        .values({ email: input.email, passwordHash, fullName: input.fullName })
        .returning({ id: users.id })
      // Clinic id first, so the RLS context allows reading the rows back.
      const clinicId = await newId(tx)
      await setClinicContext(tx, clinicId)
      await tx.insert(clinics).values({
        id: clinicId,
        name: input.clinicName,
        slug: clinicSlug(input.clinicName),
        status: "trial",
        vertical: input.vertical,
        trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 86_400_000),
      })
      const [branch] = await tx
        .insert(branches)
        .values({ clinicId, name: "Merkez" })
        .returning({ id: branches.id })
      // One unit up front, else a new clinic's calendar is locked until one is added (K-053).
      await tx.insert(units).values({
        clinicId,
        branchId: branch!.id,
        name: input.vertical === "vet" ? "Muayene 1" : "Ünit 1",
      })
      await tx.insert(memberships).values({ clinicId, userId: user!.id, role: "owner" })
      await CatalogService.seed(tx, clinicId, input.vertical)
      await this.audit.record(
        tx,
        { type: "anonymous", clinicId, ip: meta.ip },
        { action: "clinic.signup", entityType: "clinic", entityId: clinicId },
      )
      return { userId: user!.id, clinicId }
    })
    await this.sendEmailToken(userId, input.email, "verify_email")
    return this.issue(userId, meta, { mfaVerified: false, activeClinicId: clinicId })
  }

  async login(input: LoginInput, meta: ClientMeta): Promise<LoginResult> {
    const user = await this.db.tx(anonymous(meta.ip), async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.email, input.email))
      return u
    })
    if (!user) {
      await this.passwords.verifyAgainstDummy(input.password)
      throw unauthorized("INVALID_CREDENTIALS")
    }
    if (user.lockedUntil && user.lockedUntil > new Date()) throw forbidden("ACCOUNT_LOCKED")

    if (!(await this.passwords.verify(user.passwordHash, input.password))) {
      await this.recordFailedLogin(user.id, user.failedLoginCount, meta)
      throw unauthorized("INVALID_CREDENTIALS")
    }
    if (user.failedLoginCount > 0) await this.resetFailedLogins(user.id)

    if (user.totpEnabledAt) {
      return {
        kind: "mfa",
        mfaToken: await this.tokens.signMfaChallenge({ sub: user.id, realm: "user" }),
      }
    }
    return {
      kind: "session",
      session: await this.issue(user.id, meta, {
        mfaVerified: false,
        activeClinicId: await this.defaultClinic(user.id),
      }),
    }
  }

  async loginTotp(mfaToken: string, code: string, meta: ClientMeta): Promise<IssuedSession> {
    const claims = await this.tokens.verify(mfaToken, "mfa")
    if (!claims || claims.realm !== "user") throw unauthorized("MFA_TOKEN_INVALID")
    const user = await this.findUser(claims.sub)
    if (!user?.totpSecretEnc) throw unauthorized("MFA_TOKEN_INVALID")
    if (user.lockedUntil && user.lockedUntil > new Date()) throw forbidden("ACCOUNT_LOCKED")
    if (!(await this.totp.check(user.totpSecretEnc, code))) {
      await this.recordFailedLogin(user.id, user.failedLoginCount, meta)
      throw unauthorized("INVALID_TOTP")
    }
    return this.issue(user.id, meta, {
      mfaVerified: true,
      activeClinicId: await this.defaultClinic(user.id),
    })
  }

  async refresh(refreshToken: string, meta: ClientMeta): Promise<IssuedSession> {
    const r = await this.sessions.rotate("user", refreshToken, meta)
    if (r.status !== "ok")
      throw unauthorized(r.status === "reused" ? "SESSION_REUSED" : "SESSION_INVALID")
    const clinic = await this.validClinic(r.ownerId, r.state.activeClinicId)
    return {
      access: await this.access(r.ownerId, r.sessionId, r.state.mfaVerified, clinic),
      refresh: r.refreshToken,
    }
  }

  async logout(actor: ClinicActor): Promise<void> {
    await this.sessions.revokeBySessionFamily("user", actor.sessionId, "logout")
  }

  async switchClinic(actor: ClinicActor, clinicId: string): Promise<string> {
    const m = await this.memberships.resolve(actor.userId, clinicId)
    if (!m || m.clinicStatus === "cancelled") throw forbidden("NOT_A_MEMBER")
    await this.sessions.updateState("user", actor.sessionId, { activeClinicId: clinicId })
    return this.access(actor.userId, actor.sessionId, actor.mfa, {
      clinicId,
      membershipId: m.membershipId,
    })
  }

  async me(actor: ClinicActor) {
    const account = actor.clinicId ? await this.accounts.get(actor.clinicId) : null
    const blocked = new Set(
      (account?.disabledFeatures ?? []).flatMap((f) => FEATURE_PERMISSIONS[f] as string[]),
    )
    return this.db.tx(actor, async (tx) => {
      const [u] = await tx.select().from(users).where(eq(users.id, actor.userId))
      const list = await tx
        .select({
          clinicId: clinics.id,
          clinicName: clinics.name,
          clinicStatus: clinics.status,
          clinicVertical: clinics.vertical,
          role: memberships.role,
        })
        .from(memberships)
        .innerJoin(clinics, eq(clinics.id, memberships.clinicId))
        .where(and(eq(memberships.userId, actor.userId), eq(memberships.isActive, true)))
      const current = list.find((m) => m.clinicId === actor.clinicId)
      const role = current?.role as ClinicRole | undefined
      return {
        user: {
          id: u!.id,
          email: u!.email,
          fullName: u!.fullName,
          emailVerified: !!u!.emailVerifiedAt,
          totpEnabled: !!u!.totpEnabledAt,
        },
        clinics: list,
        currentClinicId: current?.clinicId ?? null,
        vertical: current?.clinicVertical ?? null,
        role: role ?? null,
        // Permissions of switched-off modules are left out, so the panel hides them.
        permissions: role
          ? PERMISSIONS.filter((p) => hasPermission(role, p) && !blocked.has(p))
          : [],
        disabledFeatures: account?.disabledFeatures ?? [],
        mfaVerified: actor.mfa,
        mfaRequired: mfaRequiredFor(this.env, role) && !actor.mfa,
      }
    })
  }

  /** Step 1 of enrolment: stores the (encrypted) secret, not yet active. */
  async totpSetup(actor: ClinicActor): Promise<{ uri: string; secret: string }> {
    const user = await this.findUser(actor.userId)
    if (user?.totpEnabledAt) throw conflict("TOTP_ALREADY_ENABLED")
    const { secret, secretEnc, uri } = this.totp.createSecret(user!.email)
    await this.db.tx(actor, (tx) =>
      tx.update(users).set({ totpSecretEnc: secretEnc }).where(eq(users.id, actor.userId)),
    )
    return { uri, secret }
  }

  /** Step 2: a valid code activates TOTP and upgrades the current session. */
  async totpEnable(actor: ClinicActor, code: string): Promise<string> {
    const user = await this.findUser(actor.userId)
    if (!user?.totpSecretEnc) throw badRequest("TOTP_NOT_SET_UP")
    if (user.totpEnabledAt) throw conflict("TOTP_ALREADY_ENABLED")
    if (!(await this.totp.check(user.totpSecretEnc, code))) throw badRequest("INVALID_TOTP")
    await this.db.tx(actor, async (tx) => {
      await tx.update(users).set({ totpEnabledAt: new Date() }).where(eq(users.id, actor.userId))
      await this.audit.record(tx, actor, {
        action: "user.totp_enabled",
        entityType: "user",
        entityId: actor.userId,
      })
    })
    await this.sessions.updateState("user", actor.sessionId, { mfaVerified: true })
    return this.access(
      actor.userId,
      actor.sessionId,
      true,
      actor.clinicId && actor.membershipId
        ? { clinicId: actor.clinicId, membershipId: actor.membershipId }
        : null,
    )
  }

  /** Always succeeds from the caller's view, so it cannot be used to probe e-mails. */
  async forgotPassword(email: string): Promise<void> {
    const [user] = await this.db.tx(anonymous(), (tx) =>
      tx.select({ id: users.id, email: users.email }).from(users).where(eq(users.email, email)),
    )
    if (user) await this.sendEmailToken(user.id, user.email, "reset_password")
  }

  /** Platform support (K-034): sends the same reset link the user would request. */
  async sendPasswordReset(userId: string): Promise<void> {
    const u = await this.findUser(userId)
    if (u) await this.sendEmailToken(u.id, u.email, "reset_password")
  }

  async resetPassword(token: string, password: string, meta: ClientMeta): Promise<void> {
    const userId = await this.consumeEmailToken(token, "reset_password")
    const passwordHash = await this.passwords.hash(password)
    await this.db.tx(anonymous(meta.ip), async (tx) => {
      await tx
        .update(users)
        .set({ passwordHash, failedLoginCount: 0, lockedUntil: null })
        .where(eq(users.id, userId))
      await this.audit.record(tx, anonymous(meta.ip), {
        action: "user.password_reset",
        clinicId: null,
        entityType: "user",
        entityId: userId,
      })
    })
    await this.sessions.revokeAllForUser(userId, "password_reset")
  }

  async verifyEmail(token: string): Promise<void> {
    const userId = await this.consumeEmailToken(token, "verify_email")
    await this.db.tx(anonymous(), (tx) =>
      tx.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, userId)),
    )
  }

  // --- internals ------------------------------------------------------------

  private async issue(
    userId: string,
    meta: ClientMeta,
    state: SessionState,
  ): Promise<IssuedSession> {
    const clinic = await this.validClinic(userId, state.activeClinicId)
    const { sessionId, refreshToken } = await this.sessions.create("user", userId, meta, {
      ...state,
      activeClinicId: clinic?.clinicId ?? null,
    })
    return {
      access: await this.access(userId, sessionId, state.mfaVerified, clinic),
      refresh: refreshToken,
    }
  }

  private access(
    userId: string,
    sessionId: string,
    mfa: boolean,
    clinic: { clinicId: string; membershipId: string } | null,
  ): Promise<string> {
    return this.tokens.signAccess({
      typ: "user",
      sub: userId,
      sid: sessionId,
      mfa,
      ...(clinic ? { cid: clinic.clinicId, mid: clinic.membershipId } : {}),
    })
  }

  private async validClinic(userId: string, clinicId: string | null) {
    if (!clinicId) return null
    const m = await this.memberships.resolve(userId, clinicId)
    return m && m.clinicStatus !== "cancelled" ? { clinicId, membershipId: m.membershipId } : null
  }

  /** With exactly one clinic, select it automatically; otherwise the user picks. */
  private async defaultClinic(userId: string): Promise<string | null> {
    const rows = await this.db.tx(userContext(userId, null), (tx) =>
      tx
        .select({ clinicId: memberships.clinicId })
        .from(memberships)
        .where(and(eq(memberships.userId, userId), eq(memberships.isActive, true)))
        .limit(2),
    )
    return rows.length === 1 ? rows[0]!.clinicId : null
  }

  private async findUser(userId: string) {
    const [u] = await this.db.tx(anonymous(), (tx) =>
      tx.select().from(users).where(eq(users.id, userId)),
    )
    return u
  }

  private async recordFailedLogin(
    userId: string,
    previous: number,
    meta: ClientMeta,
  ): Promise<void> {
    const count = previous + 1
    const lock = count >= MAX_FAILED_LOGINS
    await this.db.tx(anonymous(meta.ip), async (tx) => {
      await tx
        .update(users)
        .set({
          failedLoginCount: lock ? 0 : count,
          lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : undefined,
        })
        .where(eq(users.id, userId))
      if (lock)
        await this.audit.record(tx, anonymous(meta.ip), {
          action: "user.locked",
          clinicId: null,
          entityType: "user",
          entityId: userId,
        })
    })
  }

  private async resetFailedLogins(userId: string): Promise<void> {
    await this.db.tx(anonymous(), (tx) =>
      tx.update(users).set({ failedLoginCount: 0 }).where(eq(users.id, userId)),
    )
  }

  private async sendEmailToken(
    userId: string,
    email: string,
    purpose: keyof typeof EMAIL_TOKEN_TTL_MS,
  ): Promise<void> {
    const token = randomToken()
    await this.db.tx(anonymous(), (tx) =>
      tx.insert(emailTokens).values({
        userId,
        purpose,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + EMAIL_TOKEN_TTL_MS[purpose]),
      }),
    )
    const path = purpose === "verify_email" ? "verify-email" : "reset-password"
    const url = `${this.env.APP_ORIGIN}/${path}?token=${token}`
    await this.mail.send(
      purpose === "verify_email" ? verifyEmailMail(email, url) : resetPasswordMail(email, url),
    )
  }

  private async consumeEmailToken(token: string, purpose: string): Promise<string> {
    const [row] = await this.db.tx(anonymous(), (tx) =>
      tx
        .update(emailTokens)
        .set({ usedAt: new Date() })
        .where(
          and(
            eq(emailTokens.tokenHash, sha256(token)),
            eq(emailTokens.purpose, purpose),
            isNull(emailTokens.usedAt),
            gt(emailTokens.expiresAt, new Date()),
          ),
        )
        .returning({ userId: emailTokens.userId }),
    )
    if (!row) throw badRequest("TOKEN_INVALID")
    return row.userId
  }
}

/**
 * URL slug from a clinic name ("Gülüş Ağız ve Diş" → "gulus-agiz-ve-dis-x7k2").
 * The random suffix keeps slugs unique without a global lookup that would
 * reveal which clinic names already exist.
 */
export function clinicSlug(name: string): string {
  const base =
    name
      .toLocaleLowerCase("tr-TR")
      .replace(/ı/g, "i")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "klinik"
  const suffix = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) =>
    "abcdefghjkmnpqrstuvwxyz23456789".charAt(b % 31),
  ).join("")
  return `${base}-${suffix}`
}
