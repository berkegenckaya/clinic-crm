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
  createAppointmentSchema,
  listAppointmentsSchema,
  updateAppointmentSchema,
  type CreateAppointmentInput,
  type ListAppointmentsInput,
  type UpdateAppointmentInput,
} from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { RequirePermission } from "../common/decorators.js"
import { ZodBody, ZodQuery } from "../common/openapi.js"
import { AppointmentsService } from "./appointments.service.js"

const uuid = new ParseUUIDPipe()

@ApiTags("appointments")
@Controller("appointments")
export class AppointmentsController {
  constructor(private readonly appointments: AppointmentsService) {}

  @RequirePermission("appointments.read")
  @Get()
  list(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(listAppointmentsSchema) query: ListAppointmentsInput,
  ) {
    return this.appointments.list(actor, query)
  }

  /** Occupied slots without patient data (K-037). */
  @RequirePermission("appointments.read")
  @Get("busy")
  busy(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(listAppointmentsSchema) query: ListAppointmentsInput,
  ) {
    return this.appointments.busy(actor, query)
  }

  /** Past appointments still scheduled/arrived, for the dashboard (K-053). */
  @RequirePermission("appointments.read")
  @Get("open")
  open(@CurrentActor() actor: ClinicScopedActor) {
    return this.appointments.open(actor)
  }

  @RequirePermission("appointments.read")
  @Get(":id")
  get(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.appointments.get(actor, id)
  }

  @RequirePermission("appointments.write")
  @Post()
  create(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(createAppointmentSchema) body: CreateAppointmentInput,
  ) {
    return this.appointments.create(actor, body)
  }

  @RequirePermission("appointments.write")
  @Patch(":id")
  update(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateAppointmentSchema) body: UpdateAppointmentInput,
  ) {
    return this.appointments.update(actor, id, body)
  }

  @RequirePermission("appointments.write")
  @HttpCode(204)
  @Delete(":id")
  remove(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.appointments.remove(actor, id)
  }
}
