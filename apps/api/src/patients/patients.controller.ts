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
  listPatientsSchema,
  patientSchema,
  updatePatientSchema,
  type ListPatientsInput,
  type PatientInput,
  type UpdatePatientInput,
} from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { RequirePermission } from "../common/decorators.js"
import { ZodBody, ZodQuery } from "../common/openapi.js"
import { PatientsService } from "./patients.service.js"

@ApiTags("patients")
@Controller("patients")
export class PatientsController {
  constructor(private readonly patients: PatientsService) {}

  @RequirePermission("patients.read")
  @Get()
  list(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(listPatientsSchema) query: ListPatientsInput,
  ) {
    return this.patients.list(actor, query)
  }

  /** Counts for the dashboard; no personal data. */
  @RequirePermission("patients.read")
  @Get("stats")
  stats(@CurrentActor() actor: ClinicScopedActor) {
    return this.patients.stats(actor)
  }

  @RequirePermission("patients.write")
  @Post()
  create(@CurrentActor() actor: ClinicScopedActor, @ZodBody(patientSchema) body: PatientInput) {
    return this.patients.create(actor, body)
  }

  @RequirePermission("patients.read")
  @Get(":id")
  get(@CurrentActor() actor: ClinicScopedActor, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.patients.get(actor, id)
  }

  @RequirePermission("patients.write")
  @Patch(":id")
  update(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", new ParseUUIDPipe()) id: string,
    @ZodBody(updatePatientSchema) body: UpdatePatientInput,
  ) {
    return this.patients.update(actor, id, body)
  }

  @RequirePermission("patients.delete")
  @HttpCode(204)
  @Delete(":id")
  remove(@CurrentActor() actor: ClinicScopedActor, @Param("id", new ParseUUIDPipe()) id: string) {
    return this.patients.remove(actor, id)
  }
}
