import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import {
  addPlanItemsSchema,
  addServiceSchema,
  anamnesisSchema,
  type AnamnesisData,
  catalogItemSchema,
  findingSchema,
  listCatalogSchema,
  listPlanItemsSchema,
  planDiscountSchema,
  treatmentPlanSchema,
  updateCatalogItemSchema,
  updateFindingSchema,
  updatePlanItemSchema,
  updateTreatmentPlanSchema,
  type AddPlanItemsInput,
  type AddServiceInput,
  type CatalogItemInput,
  type FindingInput,
  type ListCatalogInput,
  type ListPlanItemsInput,
  type PlanDiscountInput,
  type TreatmentPlanInput,
  type UpdateCatalogItemInput,
  type UpdateFindingInput,
  type UpdatePlanItemInput,
  type UpdateTreatmentPlanInput,
} from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { ForVertical, RequirePermission } from "../common/decorators.js"
import { ZodBody, ZodQuery } from "../common/openapi.js"
import { AnamnesisService } from "./anamnesis.service.js"
import { CatalogService } from "./catalog.service.js"
import { ClinicalService } from "./clinical.service.js"

const uuid = new ParseUUIDPipe()

@ApiTags("treatment-catalog")
@Controller("treatment-catalog")
export class CatalogController {
  constructor(private readonly catalog: CatalogService) {}

  @RequirePermission("clinical.read")
  @Get()
  list(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(listCatalogSchema) query: ListCatalogInput,
  ) {
    return this.catalog.list(actor, query)
  }

  @RequirePermission("clinic.settings.manage")
  @Post()
  create(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(catalogItemSchema) body: CatalogItemInput,
  ) {
    return this.catalog.create(actor, body)
  }

  @RequirePermission("clinic.settings.manage")
  @Post("load-defaults")
  loadDefaults(@CurrentActor() actor: ClinicScopedActor) {
    return this.catalog.loadDefaults(actor)
  }

  @RequirePermission("clinic.settings.manage")
  @Patch(":id")
  update(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateCatalogItemSchema) body: UpdateCatalogItemInput,
  ) {
    return this.catalog.update(actor, id, body)
  }

  @RequirePermission("clinic.settings.manage")
  @HttpCode(204)
  @Delete(":id")
  remove(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.catalog.remove(actor, id)
  }
}

@ApiTags("clinical")
@Controller()
export class ClinicalController {
  constructor(private readonly clinical: ClinicalService) {}

  @RequirePermission("clinical.read")
  @ForVertical("dental")
  @Get("patients/:patientId/findings")
  listFindings(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("patientId", uuid) patientId: string,
  ) {
    return this.clinical.listFindings(actor, patientId)
  }

  @RequirePermission("clinical.write")
  @ForVertical("dental")
  @Post("patients/:patientId/findings")
  createFinding(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("patientId", uuid) patientId: string,
    @ZodBody(findingSchema) body: FindingInput,
  ) {
    return this.clinical.createFinding(actor, patientId, body)
  }

  @RequirePermission("clinical.write")
  @ForVertical("dental")
  @Patch("findings/:id")
  updateFinding(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateFindingSchema) body: UpdateFindingInput,
  ) {
    return this.clinical.updateFinding(actor, id, body)
  }

  @RequirePermission("clinical.write")
  @HttpCode(204)
  @ForVertical("dental")
  @Delete("findings/:id")
  removeFinding(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.clinical.removeFinding(actor, id)
  }

  @RequirePermission("clinical.read")
  @Get("patients/:patientId/treatment-plans")
  listPlans(@CurrentActor() actor: ClinicScopedActor, @Param("patientId", uuid) patientId: string) {
    return this.clinical.listPlans(actor, patientId)
  }

  @RequirePermission("clinical.write")
  @Post("patients/:patientId/treatment-plans")
  createPlan(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("patientId", uuid) patientId: string,
    @ZodBody(treatmentPlanSchema) body: TreatmentPlanInput,
  ) {
    return this.clinical.createPlan(actor, patientId, body)
  }

  @RequirePermission("clinical.write")
  @Patch("treatment-plans/:id")
  updatePlan(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateTreatmentPlanSchema) body: UpdateTreatmentPlanInput,
  ) {
    return this.clinical.updatePlan(actor, id, body)
  }

  @RequirePermission("clinical.write")
  @HttpCode(204)
  @Delete("treatment-plans/:id")
  removePlan(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.clinical.removePlan(actor, id)
  }

  @RequirePermission("clinical.write")
  @Post("treatment-plans/:id/items")
  addItems(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(addPlanItemsSchema) body: AddPlanItemsInput,
  ) {
    return this.clinical.addItems(actor, id, body)
  }

  /** Veterinary "Hizmetler": a service performed now, without an offer (K-045). */
  @RequirePermission("clinical.write")
  @ForVertical("vet")
  @Post("patients/:patientId/services")
  addService(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("patientId", uuid) patientId: string,
    @ZodBody(addServiceSchema) body: AddServiceInput,
  ) {
    return this.clinical.addService(actor, patientId, body)
  }

  @RequirePermission("clinical.write")
  @Post("treatment-plans/:id/discount")
  discountPlan(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(planDiscountSchema) body: PlanDiscountInput,
  ) {
    return this.clinical.discountPlan(actor, id, body)
  }

  /** Accepted plans whose patient has no upcoming appointment (K-039). */
  @RequirePermission("clinical.read")
  @Get("treatment-plans/unscheduled")
  unscheduled(@CurrentActor() actor: ClinicScopedActor) {
    return this.clinical.unscheduled(actor)
  }

  @RequirePermission("clinical.read")
  @Get("treatment-plan-items")
  listItems(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(listPlanItemsSchema) query: ListPlanItemsInput,
  ) {
    return this.clinical.listItems(actor, query)
  }

  @RequirePermission("clinical.write")
  @Patch("treatment-plan-items/:id")
  updateItem(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updatePlanItemSchema) body: UpdatePlanItemInput,
  ) {
    return this.clinical.updateItem(actor, id, body)
  }

  @RequirePermission("clinical.write")
  @HttpCode(204)
  @Delete("treatment-plan-items/:id")
  removeItem(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.clinical.removeItem(actor, id)
  }
}

/**
 * Medical history (K-021). Reading needs clinical access; recording needs
 * patients.write so the front desk (assistant) can enter the form.
 */
@ApiTags("clinical")
@ForVertical("dental")
@Controller("patients/:patientId/anamnesis")
export class AnamnesisController {
  constructor(private readonly anamnesis: AnamnesisService) {}

  @RequirePermission("clinical.read")
  @Get()
  current(@CurrentActor() actor: ClinicScopedActor, @Param("patientId", uuid) patientId: string) {
    return this.anamnesis.current(actor, patientId)
  }

  @RequirePermission("clinical.read")
  @Get("history")
  history(@CurrentActor() actor: ClinicScopedActor, @Param("patientId", uuid) patientId: string) {
    return this.anamnesis.history(actor, patientId)
  }

  @RequirePermission("patients.write")
  @Post()
  record(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("patientId", uuid) patientId: string,
    @ZodBody(anamnesisSchema) body: AnamnesisData,
  ) {
    return this.anamnesis.record(actor, patientId, body)
  }
}
