import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
} from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import type { FastifyReply, FastifyRequest } from "fastify"
import type { z } from "zod"
import {
  createAnnouncementSchema,
  createClinicNoteSchema,
  MEMBER_SUPPORT_ACTIONS,
  updateClinicAccountSchema,
  updateClinicNoteSchema,
  type CreateAnnouncementInput,
  type CreateClinicNoteInput,
  type MemberSupportAction,
  type UpdateClinicAccountInput,
  extendTrialSchema,
  listPatientsSchema,
  platformAuditQuerySchema,
  type ExtendTrialInput,
  type PlatformAuditQuery,
  loginSchema,
  loginTotpSchema,
  suspendClinicSchema,
  totpCodeSchema,
  type ListPatientsInput,
  type LoginInput,
} from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor, type PlatformActor } from "../common/actor.js"
import { AllowWithoutMfa, PlatformApi, Public, RequirePermission } from "../common/decorators.js"
import { badRequest, unauthorized } from "../common/errors.js"
import { ZodBody, ZodQuery } from "../common/openapi.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService } from "../db/db.service.js"
import { clientMeta } from "../identity/auth.controller.js"
import { COOKIES, TokensService } from "../identity/tokens.service.js"
import { PatientsService } from "../patients/patients.service.js"
import { PlatformAuthService } from "./platform-auth.service.js"
import { PlatformOpsService } from "./platform-ops.service.js"
import { PlatformService } from "./platform.service.js"

const STRICT = { default: { limit: 5, ttl: 60_000 } }

@PlatformApi()
@Controller("platform/auth")
export class PlatformAuthController {
  constructor(
    private readonly auth: PlatformAuthService,
    private readonly tokens: TokensService,
  ) {}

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
    this.tokens.setSessionCookies(reply, "platform", r.session.access, r.session.refresh)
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
    this.tokens.setSessionCookies(reply, "platform", s.access, s.refresh)
    return { ok: true }
  }

  @Public()
  @HttpCode(200)
  @Post("refresh")
  async refresh(@Req() req: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    const token = req.cookies[COOKIES.platform.refresh]
    if (!token) throw unauthorized("SESSION_INVALID")
    try {
      const s = await this.auth.refresh(token, clientMeta(req))
      this.tokens.setSessionCookies(reply, "platform", s.access, s.refresh)
      return { ok: true }
    } catch (e) {
      this.tokens.clearSessionCookies(reply, "platform")
      throw e
    }
  }

  @AllowWithoutMfa()
  @HttpCode(200)
  @Post("logout")
  async logout(
    @CurrentActor() actor: PlatformActor,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    await this.auth.logout(actor)
    this.tokens.clearSessionCookies(reply, "platform")
    return { ok: true }
  }

  @AllowWithoutMfa()
  @Get("me")
  me(@CurrentActor() actor: PlatformActor) {
    return this.auth.me(actor)
  }

  @AllowWithoutMfa()
  @HttpCode(200)
  @Post("totp/setup")
  totpSetup(@CurrentActor() actor: PlatformActor) {
    return this.auth.totpSetup(actor)
  }

  @AllowWithoutMfa()
  @Throttle(STRICT)
  @HttpCode(200)
  @Post("totp/enable")
  async totpEnable(
    @CurrentActor() actor: PlatformActor,
    @ZodBody(totpCodeSchema) body: z.infer<typeof totpCodeSchema>,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.tokens.setAccessCookie(reply, "platform", await this.auth.totpEnable(actor, body.code))
    return { ok: true }
  }
}

@PlatformApi()
@Controller("platform")
export class PlatformController {
  constructor(
    private readonly platform: PlatformService,
    private readonly patients: PatientsService,
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly ops: PlatformOpsService,
  ) {}

  @Get("overview")
  overview(@CurrentActor() actor: PlatformActor) {
    return this.platform.overview(actor)
  }

  @Get("clinics")
  listClinics(@CurrentActor() actor: PlatformActor) {
    return this.platform.listClinics(actor)
  }

  @Get("clinics/:id")
  clinic(@CurrentActor() actor: PlatformActor, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.platform.clinic(actor, id)
  }

  @HttpCode(200)
  @Post("clinics/:id/trial")
  extendTrial(
    @CurrentActor() actor: PlatformActor,
    @Param("id", new ParseUUIDPipe()) id: string,
    @ZodBody(extendTrialSchema) body: ExtendTrialInput,
  ) {
    return this.platform.extendTrial(actor, id, body)
  }

  @Get("audit")
  auditLog(
    @CurrentActor() actor: PlatformActor,
    @ZodQuery(platformAuditQuerySchema) query: PlatformAuditQuery,
  ) {
    return this.platform.auditLog(actor, query)
  }

  @HttpCode(200)
  @Post("clinics/:id/suspend")
  suspend(
    @CurrentActor() actor: PlatformActor,
    @Param("id", new ParseUUIDPipe()) id: string,
    @ZodBody(suspendClinicSchema) body: z.infer<typeof suspendClinicSchema>,
  ) {
    return this.platform.setSuspended(actor, id, true, body.reason)
  }

  @HttpCode(200)
  @Post("clinics/:id/unsuspend")
  unsuspend(@CurrentActor() actor: PlatformActor, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.platform.setSuspended(actor, id, false)
  }

  // --- account settings, notes, member support (K-034) -------------------------

  @Get("tags")
  tags(@CurrentActor() actor: PlatformActor) {
    return this.ops.tags(actor)
  }

  @Patch("clinics/:id/account")
  updateAccount(
    @CurrentActor() actor: PlatformActor,
    @Param("id", new ParseUUIDPipe()) id: string,
    @ZodBody(updateClinicAccountSchema) body: UpdateClinicAccountInput,
  ) {
    return this.ops.updateAccount(actor, id, body)
  }

  @Get("clinics/:id/notes")
  notes(@CurrentActor() actor: PlatformActor, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.ops.notes(actor, id)
  }

  @Post("clinics/:id/notes")
  addNote(
    @CurrentActor() actor: PlatformActor,
    @Param("id", new ParseUUIDPipe()) id: string,
    @ZodBody(createClinicNoteSchema) body: CreateClinicNoteInput,
  ) {
    return this.ops.addNote(actor, id, body)
  }

  @Patch("clinics/:id/notes/:noteId")
  pinNote(
    @CurrentActor() actor: PlatformActor,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("noteId", new ParseUUIDPipe()) noteId: string,
    @ZodBody(updateClinicNoteSchema) body: z.infer<typeof updateClinicNoteSchema>,
  ) {
    return this.ops.pinNote(actor, id, noteId, body.pinned)
  }

  @Delete("clinics/:id/notes/:noteId")
  deleteNote(
    @CurrentActor() actor: PlatformActor,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("noteId", new ParseUUIDPipe()) noteId: string,
  ) {
    return this.ops.deleteNote(actor, id, noteId)
  }

  /** password-reset · reset-2fa · unlock · revoke-sessions · make-owner */
  @HttpCode(200)
  @Post("clinics/:id/members/:membershipId/:action")
  memberAction(
    @CurrentActor() actor: PlatformActor,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("membershipId", new ParseUUIDPipe()) membershipId: string,
    @Param("action") action: string,
  ) {
    if (!(MEMBER_SUPPORT_ACTIONS as readonly string[]).includes(action))
      throw badRequest("VALIDATION_FAILED")
    return this.ops.memberAction(actor, id, membershipId, action as MemberSupportAction)
  }

  // --- announcements, system (K-034) ---------------------------------------------

  @Get("announcements")
  announcements(@CurrentActor() actor: PlatformActor) {
    return this.ops.listAnnouncements(actor)
  }

  @Post("announcements")
  createAnnouncement(
    @CurrentActor() actor: PlatformActor,
    @ZodBody(createAnnouncementSchema) body: CreateAnnouncementInput,
  ) {
    return this.ops.createAnnouncement(actor, body)
  }

  @HttpCode(200)
  @Post("announcements/:id/end")
  endAnnouncement(
    @CurrentActor() actor: PlatformActor,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    return this.ops.endAnnouncement(actor, id)
  }

  @Get("system")
  system(@CurrentActor() actor: PlatformActor) {
    return this.ops.system(actor)
  }

  @Get("support/grants")
  grants(@CurrentActor() actor: PlatformActor) {
    return this.platform.activeGrants(actor)
  }

  /** Support access: only with an active grant from the clinic; audited in that clinic. */
  @Get("support/:clinicId/patients")
  async supportPatients(
    @CurrentActor() actor: PlatformActor,
    @Param("clinicId", new ParseUUIDPipe()) clinicId: string,
    @ZodQuery(listPatientsSchema) query: ListPatientsInput,
  ) {
    await this.platform.assertGrant(actor, clinicId)
    await this.db.tx(
      actor,
      (tx) => this.audit.record(tx, actor, { action: "support.patients_list", clinicId }),
      clinicId,
    )
    return this.patients.list(actor, query, clinicId)
  }

  @Get("support/:clinicId/patients/:id")
  async supportPatient(
    @CurrentActor() actor: PlatformActor,
    @Param("clinicId", new ParseUUIDPipe()) clinicId: string,
    @Param("id", new ParseUUIDPipe()) id: string,
  ) {
    await this.platform.assertGrant(actor, clinicId)
    return this.patients.get(actor, id, clinicId)
  }
}

/** Platform announcements as the clinic panel sees them (K-034). */
@ApiTags("announcements")
@Controller("announcements")
export class AnnouncementsController {
  constructor(private readonly ops: PlatformOpsService) {}

  @RequirePermission("clinic.read")
  @Get()
  list(@CurrentActor() actor: ClinicScopedActor) {
    return this.ops.clinicAnnouncements(actor)
  }
}
