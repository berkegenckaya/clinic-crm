import type { PlatformRole } from "@clinic/contracts"
import { Injectable } from "@nestjs/common"
import { eq } from "drizzle-orm"
import type { LoginInput } from "@clinic/contracts"
import { platformAdmins } from "@clinic/db"
import { anonymous, type PlatformActor } from "../common/actor.js"
import { conflict, badRequest, forbidden, unauthorized } from "../common/errors.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService } from "../db/db.service.js"
import { LOCK_MINUTES, MAX_FAILED_LOGINS, PasswordService } from "../identity/password.service.js"
import { SessionsService, type ClientMeta } from "../identity/sessions.service.js"
import { TokensService } from "../identity/tokens.service.js"
import { TotpService } from "../identity/totp.service.js"
import type { IssuedSession, LoginResult } from "../identity/auth.service.js"

/**
 * Super Admin authentication. Separate table, cookies and token type from the
 * clinic realm. A platform session without TOTP can only enrol TOTP.
 */
@Injectable()
export class PlatformAuthService {
  constructor(
    private readonly db: DbService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
    private readonly tokens: TokensService,
    private readonly totp: TotpService,
    private readonly audit: AuditService,
  ) {}

  async login(input: LoginInput, meta: ClientMeta): Promise<LoginResult> {
    const admin = await this.find("email", input.email)
    if (!admin || !admin.isActive) {
      await this.passwords.verifyAgainstDummy(input.password)
      throw unauthorized("INVALID_CREDENTIALS")
    }
    if (admin.lockedUntil && admin.lockedUntil > new Date()) throw forbidden("ACCOUNT_LOCKED")
    if (!(await this.passwords.verify(admin.passwordHash, input.password))) {
      await this.failed(admin.id, admin.failedLoginCount)
      throw unauthorized("INVALID_CREDENTIALS")
    }
    await this.db.tx(anonymous(), (tx) =>
      tx.update(platformAdmins).set({ failedLoginCount: 0 }).where(eq(platformAdmins.id, admin.id)),
    )
    if (admin.totpEnabledAt)
      return {
        kind: "mfa",
        mfaToken: await this.tokens.signMfaChallenge({ sub: admin.id, realm: "platform" }),
      }
    return { kind: "session", session: await this.issue(admin.id, false, meta) }
  }

  async loginTotp(mfaToken: string, code: string, meta: ClientMeta): Promise<IssuedSession> {
    const claims = await this.tokens.verify(mfaToken, "mfa")
    if (!claims || claims.realm !== "platform") throw unauthorized("MFA_TOKEN_INVALID")
    const admin = await this.find("id", claims.sub)
    if (!admin?.totpSecretEnc || !admin.isActive) throw unauthorized("MFA_TOKEN_INVALID")
    if (admin.lockedUntil && admin.lockedUntil > new Date()) throw forbidden("ACCOUNT_LOCKED")
    if (!(await this.totp.check(admin.totpSecretEnc, code))) {
      await this.failed(admin.id, admin.failedLoginCount)
      throw unauthorized("INVALID_TOTP")
    }
    const session = await this.issue(admin.id, true, meta)
    const actor: PlatformActor = {
      type: "platform",
      adminId: admin.id,
      sessionId: "",
      mfa: true,
      ip: meta.ip,
    }
    await this.db.tx(actor, (tx) =>
      this.audit.record(tx, actor, { action: "platform.login", clinicId: null }),
    )
    return session
  }

  async refresh(refreshToken: string, meta: ClientMeta): Promise<IssuedSession> {
    const r = await this.sessions.rotate("platform", refreshToken, meta)
    if (r.status !== "ok")
      throw unauthorized(r.status === "reused" ? "SESSION_REUSED" : "SESSION_INVALID")
    const admin = await this.find("id", r.ownerId)
    if (!admin?.isActive) throw unauthorized("SESSION_INVALID")
    return {
      access: await this.tokens.signAccess({
        typ: "platform",
        sub: r.ownerId,
        sid: r.sessionId,
        mfa: r.state.mfaVerified,
      }),
      refresh: r.refreshToken,
    }
  }

  async logout(actor: PlatformActor): Promise<void> {
    await this.sessions.revokeBySessionFamily("platform", actor.sessionId, "logout")
  }

  async me(actor: PlatformActor) {
    const a = await this.find("id", actor.adminId)
    return {
      id: a!.id,
      email: a!.email,
      fullName: a!.fullName,
      role: a!.role,
      totpEnabled: !!a!.totpEnabledAt,
      mfaVerified: actor.mfa,
    }
  }

  async totpSetup(actor: PlatformActor) {
    const a = await this.find("id", actor.adminId)
    if (a?.totpEnabledAt) throw conflict("TOTP_ALREADY_ENABLED")
    const { secret, secretEnc, uri } = this.totp.createSecret(`admin:${a!.email}`)
    await this.db.tx(actor, (tx) =>
      tx
        .update(platformAdmins)
        .set({ totpSecretEnc: secretEnc })
        .where(eq(platformAdmins.id, actor.adminId)),
    )
    return { uri, secret }
  }

  async totpEnable(actor: PlatformActor, code: string): Promise<string> {
    const a = await this.find("id", actor.adminId)
    if (!a?.totpSecretEnc) throw badRequest("TOTP_NOT_SET_UP")
    if (a.totpEnabledAt) throw conflict("TOTP_ALREADY_ENABLED")
    if (!(await this.totp.check(a.totpSecretEnc, code))) throw badRequest("INVALID_TOTP")
    await this.db.tx(actor, async (tx) => {
      await tx
        .update(platformAdmins)
        .set({ totpEnabledAt: new Date() })
        .where(eq(platformAdmins.id, actor.adminId))
      await this.audit.record(tx, actor, { action: "platform.totp_enabled", clinicId: null })
    })
    await this.sessions.updateState("platform", actor.sessionId, { mfaVerified: true })
    return this.tokens.signAccess({
      typ: "platform",
      sub: actor.adminId,
      sid: actor.sessionId,
      mfa: true,
    })
  }

  /** Used by the create-platform-admin script; there is no API to create platform admins. */
  async createAdmin(
    email: string,
    fullName: string,
    password: string,
    role: PlatformRole = "owner",
  ): Promise<string> {
    const passwordHash = await this.passwords.hash(password)
    const [a] = await this.db.tx(anonymous(), (tx) =>
      tx
        .insert(platformAdmins)
        .values({ email: email.toLowerCase(), fullName, passwordHash, role })
        .returning({ id: platformAdmins.id }),
    )
    return a!.id
  }

  private async issue(adminId: string, mfa: boolean, meta: ClientMeta): Promise<IssuedSession> {
    const { sessionId, refreshToken } = await this.sessions.create("platform", adminId, meta, {
      mfaVerified: mfa,
      activeClinicId: null,
    })
    return {
      access: await this.tokens.signAccess({ typ: "platform", sub: adminId, sid: sessionId, mfa }),
      refresh: refreshToken,
    }
  }

  private async find(by: "id" | "email", value: string) {
    const [a] = await this.db.tx(anonymous(), (tx) =>
      tx
        .select()
        .from(platformAdmins)
        .where(by === "id" ? eq(platformAdmins.id, value) : eq(platformAdmins.email, value)),
    )
    return a
  }

  private async failed(adminId: string, previous: number): Promise<void> {
    const count = previous + 1
    const lock = count >= MAX_FAILED_LOGINS
    await this.db.tx(anonymous(), (tx) =>
      tx
        .update(platformAdmins)
        .set({
          failedLoginCount: lock ? 0 : count,
          lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : undefined,
        })
        .where(eq(platformAdmins.id, adminId)),
    )
  }
}
