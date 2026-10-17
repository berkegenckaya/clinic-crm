import { Controller, Get } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { reportPeriodSchema, type ReportPeriodInput } from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { RequirePermission } from "../common/decorators.js"
import { ZodQuery } from "../common/openapi.js"
import { ReportsService } from "./reports.service.js"

/**
 * Reports (K-030). Clinic-wide figures need reports.view; a doctor
 * (reports.own) sees only their own row under /reports/me.
 */
@ApiTags("reports")
@Controller("reports")
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @RequirePermission("reports.view")
  @Get("overview")
  overview(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(reportPeriodSchema) query: ReportPeriodInput,
  ) {
    return this.reports.overview(actor, query)
  }

  @RequirePermission("reports.view")
  @Get("doctors")
  doctors(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(reportPeriodSchema) query: ReportPeriodInput,
  ) {
    return this.reports.doctors(actor, query)
  }

  @RequirePermission("reports.own")
  @Get("me")
  async me(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(reportPeriodSchema) query: ReportPeriodInput,
  ) {
    const [row] = await this.reports.doctors(actor, query, actor.membershipId)
    return row ?? null
  }

  @RequirePermission("reports.view")
  @Get("treatments")
  treatments(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(reportPeriodSchema) query: ReportPeriodInput,
  ) {
    return this.reports.treatments(actor, query)
  }

  @RequirePermission("reports.view")
  @Get("appointments")
  appointments(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(reportPeriodSchema) query: ReportPeriodInput,
  ) {
    return this.reports.appointments(actor, query)
  }

  @RequirePermission("reports.view")
  @Get("patients")
  patients(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(reportPeriodSchema) query: ReportPeriodInput,
  ) {
    return this.reports.patients(actor, query)
  }
}
