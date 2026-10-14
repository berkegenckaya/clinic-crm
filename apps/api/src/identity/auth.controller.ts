import { Controller, Get, HttpCode, Post, Req, Res } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import type { FastifyReply, FastifyRequest } from "fastify"
import {
  forgotPasswordSchema,
  loginSchema,
  loginTotpSchema,
  resetPasswordSchema,
  signupSchema,
  switchClinicSchema,
  totpCodeSchema,
  verifyEmailSchema,
  type LoginInput,
  type SignupInput,
} from "@clinic/contracts"
import type { z } from "zod"
import { CurrentActor, type ClinicActor } from "../common/actor.js"
import { AllowWithoutMfa, ClinicOptional, Public } from "../common/decorators.js"
import { unauthorized } from "../common/errors.js"
import { ZodBody } from "../common/openapi.js"
import { AuthService } from "./auth.service.js"
import type { ClientMeta } from "./sessions.service.js"
import { COOKIES, TokensService } from "./tokens.service.js"

/** Brute-force protection on credential endpoints (per IP). */
const STRICT = { default: { limit: 10, ttl: 60_000 } }

export const clientMeta = (req: FastifyRequest): ClientMeta => ({
  ip: req.ip,
  userAgent: req.headers["user-agent"] ?? null,
})

@ApiTags("auth")
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokensService,
  ) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post("signup")
  async signup(
    @ZodBody(signupSchema) body: SignupInput,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const s = await this.auth.signup(body, clientMeta(req))
    this.tokens.setSessionCookies(reply, "user", s.access, s.refresh)
    return { ok: true }
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post("login")
  async login(
    @ZodBody(loginSchema) body: LoginInput,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const r = await this.auth.login(body, clientMeta(req))
    if (r.kind === "mfa") return { mfaRequired: true, mfaToken: r.mfaToken }
    this.tokens.setSessionCookies(reply, "user", r.session.access, r.session.refresh)
    return { mfaRequired: false }
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post("login/totp")
  async loginTotp(
    @ZodBody(loginTotpSchema) body: z.infer<typeof loginTotpSchema>,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const s = await this.auth.loginTotp(body.mfaToken, body.code, clientMeta(req))
    this.tokens.setSessionCookies(reply, "user", s.access, s.refresh)
    return { ok: true }
  }

  /** Uses the path-scoped refresh cookie; SameSite=Lax keeps cross-site posts out. */
  @Public()
  @HttpCode(200)
  @Post("refresh")
  async refresh(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const token = req.cookies[COOKIES.user.refresh]
    if (!token) throw unauthorized("SESSION_INVALID")
    try {
      const s = await this.auth.refresh(token, clientMeta(req))
      this.tokens.setSessionCookies(reply, "user", s.access, s.refresh)
      return { ok: true }
    } catch (e) {
      this.tokens.clearSessionCookies(reply, "user")
      throw e
    }
  }

  @ClinicOptional()
  @AllowWithoutMfa()
  @HttpCode(200)
  @Post("logout")
  async logout(
    @CurrentActor() actor: ClinicActor,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    await this.auth.logout(actor)
    this.tokens.clearSessionCookies(reply, "user")
    return { ok: true }
  }

  @ClinicOptional()
  @AllowWithoutMfa()
  @Get("me")
  me(@CurrentActor() actor: ClinicActor) {
    return this.auth.me(actor)
  }

  @ClinicOptional()
  @AllowWithoutMfa()
  @HttpCode(200)
  @Post("switch-clinic")
  async switchClinic(
    @CurrentActor() actor: ClinicActor,
    @ZodBody(switchClinicSchema) body: z.infer<typeof switchClinicSchema>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.tokens.setAccessCookie(reply, "user", await this.auth.switchClinic(actor, body.clinicId))
    return { ok: true }
  }

  @ClinicOptional()
  @AllowWithoutMfa()
  @HttpCode(200)
  @Post("totp/setup")
  totpSetup(@CurrentActor() actor: ClinicActor) {
    return this.auth.totpSetup(actor)
  }

  @ClinicOptional()
  @AllowWithoutMfa()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post("totp/enable")
  async totpEnable(
    @CurrentActor() actor: ClinicActor,
    @ZodBody(totpCodeSchema) body: z.infer<typeof totpCodeSchema>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.tokens.setAccessCookie(reply, "user", await this.auth.totpEnable(actor, body.code))
    return { ok: true }
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post("password/forgot")
  async forgot(@ZodBody(forgotPasswordSchema) body: z.infer<typeof forgotPasswordSchema>) {
    await this.auth.forgotPassword(body.email)
    return { ok: true }
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post("password/reset")
  async reset(
    @ZodBody(resetPasswordSchema) body: z.infer<typeof resetPasswordSchema>,
    @Req() req: FastifyRequest,
  ) {
    await this.auth.resetPassword(body.token, body.password, clientMeta(req))
    return { ok: true }
  }

  @Public()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post("email/verify")
  async verifyEmail(@ZodBody(verifyEmailSchema) body: z.infer<typeof verifyEmailSchema>) {
    await this.auth.verifyEmail(body.token)
    return { ok: true }
  }
}
