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
  clientSchema,
  createAnimalSchema,
  listClientsSchema,
  listDueVaccinationsSchema,
  listVaccineTypesSchema,
  updateAnimalSchema,
  updateClientSchema,
  updateVaccinationSchema,
  updateVaccineTypeSchema,
  vaccinationSchema,
  vaccineTypeSchema,
  type ClientInput,
  type CreateAnimalInput,
  type ListClientsInput,
  type ListDueVaccinationsInput,
  type ListVaccineTypesInput,
  type UpdateAnimalInput,
  type UpdateClientInput,
  type UpdateVaccinationInput,
  type UpdateVaccineTypeInput,
  type VaccinationInput,
  type VaccineTypeInput,
} from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { ForVertical, RequirePermission } from "../common/decorators.js"
import { ZodBody, ZodQuery } from "../common/openapi.js"
import { AnimalsService } from "./animals.service.js"
import { ClientsService } from "./clients.service.js"
import { VaccinationsService } from "./vaccinations.service.js"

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
}
