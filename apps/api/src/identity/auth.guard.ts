import { Inject, Injectable, type CanActivate, type ExecutionContext } from "@nestjs/common"
import { Reflector } from "@nestjs/core"
import type { FastifyRequest } from "fastify"
import { hasPermission, type ClinicVertical, type Permission } from "@clinic/contracts"
import { anonymous, type Actor, type ClinicActor } from "../common/actor.js"
import {
  ALLOW_WITHOUT_MFA,
  CLINIC_OPTIONAL,
  PERMISSION,
  PLATFORM,
  PUBLIC,
  VERTICAL,
} from "../common/decorators.js"
import { forbidden, unauthorized } from "../common/errors.js"
import { ENV, mfaRequiredFor, type Env } from "../config/env.js"
import { ClinicAccountService } from "../platform/clinic-account.service.js"
import { MembershipService } from "./membership.service.js"
import { SessionsService } from "./sessions.service.js"
import { COOKIES, TokensService, type Realm } from "./tokens.service.js"

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"])

export type AppRequest = FastifyRequest & { actor?: Actor }

/**
 * Global guard: authentication, CSRF, MFA, clinic membership and permission.
 * Secure by default — a non-public clinic route must declare either
 * @RequirePermission or @ClinicOptional, otherwise it is refused.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly reflector: Reflector,
    private readonly tokens: TokensService,
    private readonly sessions: SessionsService,
    private readonly memberships: MembershipService,
    private readonly accounts: ClinicAccountService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AppRequest>()
    const meta = <T>(key: string) =>
      this.reflector.getAllAndOverride<T | undefined>(key, [ctx.getHandler(), ctx.getClass()])

    if (meta<boolean>(PUBLIC)) {
      req.actor = anonymous(req.ip)
      return true
    }

    const realm: Realm = meta<boolean>(PLATFORM) ? "platform" : "user"
    const cookies = COOKIES[realm]
    const token = req.cookies[cookies.access]
    if (!token) throw unauthorized()

    if (!SAFE_METHODS.has(req.method)) {
      const header = req.headers["x-csrf-token"]
      const cookie = req.cookies[cookies.csrf]
      if (!cookie || header !== cookie) throw forbidden("CSRF_FAILED")
    }

    const allowWithoutMfa = !!meta<boolean>(ALLOW_WITHOUT_MFA)

    if (realm === "platform") {
      const claims = await this.tokens.verify(token, "platform")
      if (!claims || !(await this.sessions.isActive("platform", claims.sid))) throw unauthorized()
      // Platform access always requires 2FA, except for enrolling it.
      if (!claims.mfa && !allowWithoutMfa) throw forbidden("MFA_REQUIRED")
      req.actor = {
        type: "platform",
        adminId: claims.sub,
        sessionId: claims.sid,
        mfa: claims.mfa,
        ip: req.ip,
      }
      return true
    }

    const claims = await this.tokens.verify(token, "user")
    if (!claims || !(await this.sessions.isActive("user", claims.sid))) throw unauthorized()

    const actor: ClinicActor = {
      type: "user",
      userId: claims.sub,
      sessionId: claims.sid,
      clinicId: null,
      membershipId: null,
      role: null,
      mfa: claims.mfa,
      ip: req.ip,
    }
    let clinicStatus: string | null = null
    if (claims.cid) {
      const m = await this.memberships.resolve(claims.sub, claims.cid)
      if (m) {
        actor.clinicId = claims.cid
        actor.membershipId = m.membershipId
        actor.role = m.role
        actor.ownPatientsOnly = m.ownPatientsOnly
        actor.vertical = m.clinicVertical
        clinicStatus = m.clinicStatus
      }
    }
    req.actor = actor

    if (mfaRequiredFor(this.env, actor.role) && !actor.mfa && !allowWithoutMfa) {
      throw forbidden("MFA_REQUIRED")
    }

    const permission = meta<Permission>(PERMISSION)
    if (!permission) {
      if (meta<boolean>(CLINIC_OPTIONAL)) return true
      throw forbidden("ROUTE_NOT_DECLARED")
    }
    if (!actor.clinicId || !actor.role) throw forbidden("CLINIC_NOT_SELECTED")
    if (clinicStatus === "suspended" || clinicStatus === "cancelled")
      throw forbidden("CLINIC_SUSPENDED")
    if (!hasPermission(actor.role, permission)) throw forbidden("PERMISSION_DENIED")
    // Clinical module of another kind of practice (K-044).
    const vertical = meta<ClinicVertical>(VERTICAL)
    if (vertical && actor.vertical !== vertical) throw forbidden("VERTICAL_MISMATCH")
    // Module switched off by the platform for this clinic (K-034).
    if (await this.accounts.permissionBlocked(actor.clinicId, permission))
      throw forbidden("FEATURE_DISABLED")
    return true
  }
}
