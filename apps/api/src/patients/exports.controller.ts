import { Controller, HttpCode, Param, ParseUUIDPipe, Post } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import {
  hasPermission,
  LIST_EXPORT_PERMISSION,
  listExportSchema,
  patientExportSchema,
  type ListExportInput,
  type PatientExportInput,
} from "@clinic/contracts"
import { and, eq, isNull } from "drizzle-orm"
import { patients } from "@clinic/db"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { RequirePermission } from "../common/decorators.js"
import { forbidden, notFound } from "../common/errors.js"
import { ZodBody } from "../common/openapi.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService } from "../db/db.service.js"

/**
 * Exports are built in the browser (print pages, CSV) from data the user can
 * already read; these endpoints only record them in the audit log (K-022):
 * KVKK asks who took which patient data out of the system.
 */
@ApiTags("exports")
@Controller()
export class ExportsController {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
  ) {}

  @RequirePermission("clinical.read")
  @HttpCode(204)
  @Post("patients/:id/exports")
  patient(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", new ParseUUIDPipe()) id: string,
    @ZodBody(patientExportSchema) body: PatientExportInput,
  ) {
    return this.db.tx(actor, async (tx) => {
      const [p] = await tx
        .select({ id: patients.id })
        .from(patients)
        .where(and(eq(patients.id, id), isNull(patients.deletedAt)))
      if (!p) throw notFound()
      await this.audit.record(tx, actor, {
        action: "patient.export",
        entityType: "patient",
        entityId: id,
        patientId: id,
        meta: { kind: body.kind, ...(body.planId ? { planId: body.planId } : {}) },
      })
    })
  }

  @RequirePermission("clinic.read")
  @HttpCode(204)
  @Post("exports")
  list(@CurrentActor() actor: ClinicScopedActor, @ZodBody(listExportSchema) body: ListExportInput) {
    if (!hasPermission(actor.role, LIST_EXPORT_PERMISSION[body.kind]))
      throw forbidden("PERMISSION_DENIED")
    return this.db.tx(actor, (tx) =>
      this.audit.record(tx, actor, {
        action: "list.export",
        entityType: "clinic",
        entityId: actor.clinicId,
        meta: { kind: body.kind, count: body.count },
      }),
    )
  }
}
