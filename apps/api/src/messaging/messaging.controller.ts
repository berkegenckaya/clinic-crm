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
  listMessagesSchema,
  messageAudienceSchema,
  messageTemplateSchema,
  sendMessagesSchema,
  updateMessageSchema,
  updateMessageTemplateSchema,
  type ListMessagesInput,
  type MessageAudienceInput,
  type MessageTemplateInput,
  type SendMessagesInput,
  type UpdateMessageInput,
  type UpdateMessageTemplateInput,
} from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { RequirePermission } from "../common/decorators.js"
import { ZodBody, ZodQuery } from "../common/openapi.js"
import { MessagingService } from "./messaging.service.js"

const uuid = new ParseUUIDPipe()

/** İletişim (K-032): reminder lists, templates and the message log. */
@ApiTags("messaging")
@Controller("messages")
export class MessagingController {
  constructor(private readonly messaging: MessagingService) {}

  @RequirePermission("messages.send")
  @Get("status")
  status(@CurrentActor() actor: ClinicScopedActor) {
    return this.messaging.status(actor)
  }

  @RequirePermission("messages.send")
  @Get("templates")
  templates(@CurrentActor() actor: ClinicScopedActor) {
    return this.messaging.templates(actor)
  }

  @RequirePermission("messages.send")
  @Post("templates")
  createTemplate(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(messageTemplateSchema) body: MessageTemplateInput,
  ) {
    return this.messaging.createTemplate(actor, body)
  }

  @RequirePermission("messages.send")
  @Patch("templates/:id")
  updateTemplate(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateMessageTemplateSchema) body: UpdateMessageTemplateInput,
  ) {
    return this.messaging.updateTemplate(actor, id, body)
  }

  @RequirePermission("messages.send")
  @HttpCode(204)
  @Delete("templates/:id")
  removeTemplate(@CurrentActor() actor: ClinicScopedActor, @Param("id", uuid) id: string) {
    return this.messaging.removeTemplate(actor, id)
  }

  @RequirePermission("messages.send")
  @Get("audience")
  audience(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(messageAudienceSchema) query: MessageAudienceInput,
  ) {
    return this.messaging.audience(actor, query.audience)
  }

  @RequirePermission("messages.send")
  @Get()
  list(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodQuery(listMessagesSchema) query: ListMessagesInput,
  ) {
    return this.messaging.list(actor, query)
  }

  @RequirePermission("messages.send")
  @Post()
  send(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(sendMessagesSchema) body: SendMessagesInput,
  ) {
    return this.messaging.send(actor, body)
  }

  @RequirePermission("messages.send")
  @Patch(":id")
  update(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("id", uuid) id: string,
    @ZodBody(updateMessageSchema) body: UpdateMessageInput,
  ) {
    return this.messaging.update(actor, id, body)
  }
}
