import { Controller, Get, HttpCode, Post } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { markNotificationsSchema, type MarkNotificationsInput } from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { RequirePermission } from "../common/decorators.js"
import { ZodBody } from "../common/openapi.js"
import { NotificationsService } from "./notifications.service.js"

/** Every member gets the notifications their permissions allow (K-025). */
@ApiTags("notifications")
@Controller("notifications")
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @RequirePermission("clinic.read")
  @Get()
  list(@CurrentActor() actor: ClinicScopedActor) {
    return this.notifications.list(actor)
  }

  @RequirePermission("clinic.read")
  @HttpCode(204)
  @Post("mark")
  mark(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(markNotificationsSchema) body: MarkNotificationsInput,
  ) {
    return this.notifications.mark(actor, body)
  }
}
