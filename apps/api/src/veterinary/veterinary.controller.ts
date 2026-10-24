import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import {
  clientSchema,
  createAnimalSchema,
  extractLabSchema,
  labPanelSchema,
  labResultSchema,
  updateLabResultSchema,
  type ExtractLabInput,
  type LabPanelInput,
  type LabResultInput,
  type UpdateLabResultInput,
  listClientsSchema,
  listDueVaccinationsSchema,
  listVaccineTypesSchema,
  packageTemplateSchema,
  prescriptionSchema,
  sellPackageSchema,
  updateAnimalSchema,
  updateClientSchema,
  updatePrescriptionSchema,
  updateVaccinationSchema,
  updateVaccineTypeSchema,
  updateVisitSchema,
  vaccinationSchema,
  vaccineTypeSchema,
  visitSchema,
  type ClientInput,
  type CreateAnimalInput,
  type ListClientsInput,
  type ListDueVaccinationsInput,
  type ListVaccineTypesInput,
  type PackageTemplateInput,
  type PrescriptionInput,
  type SellPackageInput,
  type UpdateAnimalInput,
  type UpdateClientInput,
  type UpdatePrescriptionInput,
  type UpdateVaccinationInput,
  type UpdateVaccineTypeInput,
  type UpdateVisitInput,
  type VaccinationInput,
  type VaccineTypeInput,
  type VisitInput,
} from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { ForVertical, RequirePermission } from "../common/decorators.js"
import { ZodBody, ZodQuery } from "../common/openapi.js"
import { AnimalsService } from "./animals.service.js"
import { ClientsService } from "./clients.service.js"
import { LabsService } from "./labs.service.js"
import { PackagesService } from "./packages.service.js"
import { VaccinationsService } from "./vaccinations.service.js"
import { VisitsService } from "./visits.service.js"

const uuid = new ParseUUIDPipe()

/** Owners and animals of veterinary clinics (K-045); patient permissions apply. */
@ApiTags("veterinary")
@ForVertical("vet")
@Controller()
export class VeterinaryController {
  constructor(
    private readonly clients: ClientsService,
    private readonly animals: AnimalsService,
    private readonly vaccinations: VaccinationsService,
    private readonly packages: PackagesService,
    private readonly visits: VisitsService,
    private readonly labs: LabsService,
  ) {}

  @RequirePermission("patients.read")
  @Get("clients")
  list(@CurrentActor() actor: ClinicScopedActor, @ZodQuery(listClientsSchema) q: ListClientsInput) {
    return this.clients.list(actor, q)
  }

  @RequirePermission("patients.write")
  @Post("clients")
  create(@CurrentActor() actor: ClinicScopedActor, @ZodBody(clientSchema) body: ClientInput) {
    return this.clients.create(actor, body)
  }

  @RequirePermission("patients.read")
  @Get("clients/:id")
  get(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.clients.get(actor, id)
  }

  @RequirePermission("patients.write")
  @Patch("clients/:id")
  update(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateClientSchema) body: UpdateClientInput,
  ) {
    return this.clients.update(actor, id, body)
  }

  @RequirePermission("patients.delete")
  @HttpCode(204)
  @Delete("clients/:id")
  remove(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.clients.remove(actor, id)
  }

  /** All animals' accounts of an owner; payments are still taken per animal. */
  @RequirePermission("finance.collect")
  @Get("clients/:id/account")
  account(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.clients.account(actor, id)
  }

  @RequirePermission("patients.write")
  @Post("animals")
  createAnimal(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(createAnimalSchema) body: CreateAnimalInput,
  ) {
    return this.animals.create(actor, body)
  }

  @RequirePermission("patients.read")
  @Get("patients/:id/animal")
  getAnimal(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.animals.get(actor, id)
  }

  @RequirePermission("patients.write")
  @Patch("patients/:id/animal")
  updateAnimal(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateAnimalSchema) body: UpdateAnimalInput,
  ) {
    return this.animals.update(actor, id, body)
  }

  // --- vaccinations (K-046) ---------------------------------------------------

  @RequirePermission("clinical.read")
  @Get("vaccine-types")
  vaccineTypes(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(listVaccineTypesSchema) q: ListVaccineTypesInput,
  ) {
    return this.vaccinations.types(actor, q.includeInactive)
  }

  @RequirePermission("clinic.settings.manage")
  @Post("vaccine-types")
  createVaccineType(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(vaccineTypeSchema) body: VaccineTypeInput,
  ) {
    return this.vaccinations.createType(actor, body)
  }

  @RequirePermission("clinic.settings.manage")
  @Patch("vaccine-types/:id")
  updateVaccineType(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateVaccineTypeSchema) body: UpdateVaccineTypeInput,
  ) {
    return this.vaccinations.updateType(actor, id, body)
  }

  @RequirePermission("clinic.settings.manage")
  @HttpCode(204)
  @Delete("vaccine-types/:id")
  removeVaccineType(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.vaccinations.removeType(actor, id)
  }

  /** Open due dates (overdue / this week / 30 days) for the "Aşılar" page and reminders. */
  @RequirePermission("clinical.read")
  @Get("vaccinations/due")
  dueVaccinations(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(listDueVaccinationsSchema) q: ListDueVaccinationsInput,
  ) {
    return this.vaccinations.due(actor, q)
  }

  @RequirePermission("clinical.read")
  @Get("patients/:id/vaccinations")
  listVaccinations(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.vaccinations.list(actor, id)
  }

  @RequirePermission("clinical.write")
  @Post("patients/:id/vaccinations")
  createVaccination(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(vaccinationSchema) body: VaccinationInput,
  ) {
    return this.vaccinations.create(actor, id, body)
  }

  @RequirePermission("clinical.write")
  @Patch("vaccinations/:id")
  updateVaccination(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateVaccinationSchema) body: UpdateVaccinationInput,
  ) {
    return this.vaccinations.update(actor, id, body)
  }

  @RequirePermission("clinical.write")
  @HttpCode(204)
  @Delete("vaccinations/:id")
  removeVaccination(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.vaccinations.remove(actor, id)
  }

  // --- packages (K-050) -------------------------------------------------------

  @RequirePermission("clinical.read")
  @Get("package-templates")
  packageTemplates(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(listVaccineTypesSchema) q: ListVaccineTypesInput,
  ) {
    return this.packages.templates(actor, q.includeInactive)
  }

  @RequirePermission("clinic.settings.manage")
  @Post("package-templates")
  createPackageTemplate(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(packageTemplateSchema) body: PackageTemplateInput,
  ) {
    return this.packages.createTemplate(actor, body)
  }

  /** Replaces the template; packages already sold keep their own items. */
  @RequirePermission("clinic.settings.manage")
  @Put("package-templates/:id")
  updatePackageTemplate(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(packageTemplateSchema) body: PackageTemplateInput,
  ) {
    return this.packages.updateTemplate(actor, id, body)
  }

  @RequirePermission("clinic.settings.manage")
  @HttpCode(204)
  @Delete("package-templates/:id")
  removePackageTemplate(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.packages.removeTemplate(actor, id)
  }

  @RequirePermission("clinical.read")
  @Get("patients/:id/packages")
  listPackages(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.packages.list(actor, id)
  }

  /** Sells a package: one service line, then the shots fill its items free of charge. */
  @RequirePermission("clinical.write")
  @Post("patients/:id/packages")
  sellPackage(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(sellPackageSchema) body: SellPackageInput,
  ) {
    return this.packages.sell(actor, id, body)
  }

  /** Keeps the given items' shares, drops the rest (K-050). */
  @RequirePermission("clinical.write")
  @HttpCode(200)
  @Post("patient-packages/:id/cancel")
  cancelPackage(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.packages.cancel(actor, id)
  }

  // --- examinations and prescriptions (V3a, K-051) ----------------------------

  /** The clinic's most used diagnoses (suggestions). */
  @RequirePermission("clinical.read")
  @Get("visit-diagnoses")
  visitDiagnoses(@CurrentActor() actor: ClinicScopedActor) {
    return this.visits.diagnoses(actor)
  }

  @RequirePermission("clinical.read")
  @Get("patients/:id/visits")
  listVisits(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.visits.list(actor, id)
  }

  /** With `charge`, the examination service is added as performed. */
  @RequirePermission("clinical.write")
  @Post("patients/:id/visits")
  createVisit(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(visitSchema) body: VisitInput,
  ) {
    return this.visits.create(actor, id, body)
  }

  @RequirePermission("clinical.write")
  @Patch("visits/:id")
  updateVisit(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateVisitSchema) body: UpdateVisitInput,
  ) {
    return this.visits.update(actor, id, body)
  }

  /** Cancels the fee; prescriptions and applications stay, unlinked. */
  @RequirePermission("clinical.write")
  @HttpCode(204)
  @Delete("visits/:id")
  removeVisit(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.visits.remove(actor, id)
  }

  @RequirePermission("clinical.read")
  @Get("patients/:id/prescriptions")
  listPrescriptions(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.visits.prescriptions(actor, id)
  }

  /** Not taken out of stock: the owner fills it (K-051). */
  @RequirePermission("clinical.write")
  @Post("patients/:id/prescriptions")
  createPrescription(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(prescriptionSchema) body: PrescriptionInput,
  ) {
    return this.visits.createPrescription(actor, id, body)
  }

  @RequirePermission("clinical.write")
  @Patch("prescriptions/:id")
  updatePrescription(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updatePrescriptionSchema) body: UpdatePrescriptionInput,
  ) {
    return this.visits.updatePrescription(actor, id, body)
  }

  @RequirePermission("clinical.write")
  @HttpCode(204)
  @Delete("prescriptions/:id")
  removePrescription(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.visits.removePrescription(actor, id)
  }

  // --- lab results (V3b, K-052) -----------------------------------------------

  @RequirePermission("clinical.read")
  @Get("lab-panels")
  labPanels(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(listVaccineTypesSchema) q: ListVaccineTypesInput,
  ) {
    return this.labs.panels(actor, q.includeInactive)
  }

  @RequirePermission("clinic.settings.manage")
  @Post("lab-panels")
  createLabPanel(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(labPanelSchema) body: LabPanelInput,
  ) {
    return this.labs.createPanel(actor, body)
  }

  @RequirePermission("clinic.settings.manage")
  @Put("lab-panels/:id")
  updateLabPanel(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(labPanelSchema) body: LabPanelInput,
  ) {
    return this.labs.updatePanel(actor, id, body)
  }

  /** Results keep their panel name and values. */
  @RequirePermission("clinic.settings.manage")
  @HttpCode(204)
  @Delete("lab-panels/:id")
  removeLabPanel(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.labs.removePanel(actor, id)
  }

  @RequirePermission("clinical.read")
  @Get("patients/:id/lab-results")
  listLabResults(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.labs.list(actor, id)
  }

  /** With `charge`, the panel's service is added as performed. */
  @RequirePermission("clinical.write")
  @Post("patients/:id/lab-results")
  createLabResult(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(labResultSchema) body: LabResultInput,
  ) {
    return this.labs.create(actor, id, body)
  }

  /** Reads an uploaded lab document with the AI; returns values for the form, saves nothing. */
  @RequirePermission("clinical.write")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @HttpCode(200)
  @Post("patients/:id/lab-results/extract")
  extractLabResult(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(extractLabSchema) body: ExtractLabInput,
  ) {
    return this.labs.extract(actor, id, body.fileId)
  }

  @RequirePermission("clinical.write")
  @Patch("lab-results/:id")
  updateLabResult(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateLabResultSchema) body: UpdateLabResultInput,
  ) {
    return this.labs.update(actor, id, body)
  }

  /** Cancels the fee; the document stays in Files. */
  @RequirePermission("clinical.write")
  @HttpCode(204)
  @Delete("lab-results/:id")
  removeLabResult(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.labs.remove(actor, id)
  }
}
