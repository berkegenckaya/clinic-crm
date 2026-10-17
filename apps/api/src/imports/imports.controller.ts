import { Controller, HttpCode, Post } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import {
  importAppointmentsSchema,
  importPatientsSchema,
  type ImportAppointmentsInput,
  type ImportPatientsInput,
} from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { RequirePermission } from "../common/decorators.js"
import { ZodBody } from "../common/openapi.js"
import { ImportsService } from "./imports.service.js"

/** Import from another program (K-036). Owner and admin only. */
@ApiTags("imports")
@Controller("imports")
export class ImportsController {
  constructor(private readonly imports: ImportsService) {}

  @RequirePermission("clinic.settings.manage")
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @HttpCode(200)
  @Post("patients")
  patients(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(importPatientsSchema) body: ImportPatientsInput,
  ) {
    return this.imports.patientsBatch(actor, body)
  }

  @RequirePermission("clinic.settings.manage")
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  @HttpCode(200)
  @Post("appointments")
  appointments(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(importAppointmentsSchema) body: ImportAppointmentsInput,
  ) {
    return this.imports.appointmentsBatch(actor, body)
  }
}
