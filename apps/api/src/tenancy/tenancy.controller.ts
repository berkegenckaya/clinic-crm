import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import type { FastifyRequest } from "fastify"
import type { z } from "zod"
import {
  acceptInvitationSchema,
  branchSchema,
  inviteSchema,
  supportGrantSchema,
  unitSchema,
  updateClinicSchema,
  updateMemberSchema,
} from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { Public, RequirePermission } from "../common/decorators.js"
import { ZodBody } from "../common/openapi.js"
import { TenancyService } from "./tenancy.service.js"

const uuid = new ParseUUIDPipe()

@ApiTags("clinic")
@Controller()
export class TenancyController {
  constructor(private readonly tenancy: TenancyService) {}

  @RequirePermission("clinic.read")
  @Get("clinic")
  getClinic(@CurrentActor() actor: ClinicScopedActor) {
    return this.tenancy.getClinic(actor)
  }

  @RequirePermission("clinic.settings.manage")
  @Patch("clinic")
  updateClinic(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(updateClinicSchema) body: z.infer<typeof updateClinicSchema>,
  ) {
    return this.tenancy.updateClinic(actor, body)
  }

  @RequirePermission("clinic.read")
  @Get("branches")
  listBranches(@CurrentActor() actor: ClinicScopedActor) {
    return this.tenancy.listBranches(actor)
  }

  @RequirePermission("branches.manage")
  @Post("branches")
  createBranch(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(branchSchema) body: z.infer<typeof branchSchema>,
  ) {
    return this.tenancy.createBranch(actor, body)
  }

  @RequirePermission("branches.manage")
  @Patch("branches/:id")
  updateBranch(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(branchSchema.partial()) body: Partial<z.infer<typeof branchSchema>>,
  ) {
    return this.tenancy.updateBranch(actor, id, body)
  }

  @RequirePermission("clinic.read")
  @Get("units")
  listUnits(@CurrentActor() actor: ClinicScopedActor) {
    return this.tenancy.listUnits(actor)
  }

  @RequirePermission("branches.manage")
  @Post("units")
  createUnit(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(unitSchema) body: z.infer<typeof unitSchema>,
  ) {
    return this.tenancy.createUnit(actor, body)
  }

  @RequirePermission("branches.manage")
  @Patch("units/:id")
  updateUnit(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(unitSchema.partial()) body: Partial<z.infer<typeof unitSchema>>,
  ) {
    return this.tenancy.updateUnit(actor, id, body)
  }

  @RequirePermission("clinic.read")
  @Get("members")
  listMembers(@CurrentActor() actor: ClinicScopedActor) {
    return this.tenancy.listMembers(actor)
  }

  @RequirePermission("users.manage")
  @Patch("members/:id")
  updateMember(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateMemberSchema) body: z.infer<typeof updateMemberSchema>,
  ) {
    return this.tenancy.updateMember(actor, id, body)
  }

  @RequirePermission("users.manage")
  @Post("invitations")
  invite(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(inviteSchema) body: z.infer<typeof inviteSchema>,
  ) {
    return this.tenancy.invite(actor, body)
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @HttpCode(200)
  @Post("invitations/accept")
  async acceptInvitation(
    @ZodBody(acceptInvitationSchema) body: z.infer<typeof acceptInvitationSchema>,
    @Req() req: FastifyRequest,
  ) {
    await this.tenancy.acceptInvitation(body, req.ip)
    return { ok: true }
  }

  @RequirePermission("support.grant")
  @Get("support-grants")
  listSupportGrants(@CurrentActor() actor: ClinicScopedActor) {
    return this.tenancy.listSupportGrants(actor)
  }

  @RequirePermission("support.grant")
  @Post("support-grants")
  grantSupport(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(supportGrantSchema) body: z.infer<typeof supportGrantSchema>,
  ) {
    return this.tenancy.grantSupport(actor, body)
  }

  @RequirePermission("support.grant")
  @Delete("support-grants/:id")
  revokeSupport(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.tenancy.revokeSupport(actor, id)
  }

  @RequirePermission("audit.read")
  @Get("audit")
  listAudit(
    @CurrentActor() actor: ClinicScopedActor,
    @Query("patientId", new ParseUUIDPipe({ optional: true })) patientId?: string,
  ) {
    return this.tenancy.listAudit(actor, patientId)
  }
}
