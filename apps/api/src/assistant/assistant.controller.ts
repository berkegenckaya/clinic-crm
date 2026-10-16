import { Controller, Get, Param, ParseUUIDPipe, Post, Res } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { Throttle } from "@nestjs/throttler"
import { pipeUIMessageStreamToResponse } from "ai"
import type { FastifyReply } from "fastify"
import { assistantChatSchema, type AssistantChatInput } from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { RequirePermission } from "../common/decorators.js"
import { ZodBody } from "../common/openapi.js"
import { AssistantService } from "./assistant.service.js"

/**
 * AI assistant (K-026). Every member may open it; what it can answer depends
 * on the member's permissions (see AssistantTools).
 */
@ApiTags("assistant")
@Controller("assistant")
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @RequirePermission("clinic.read")
  @Get("status")
  status(@CurrentActor() actor: ClinicScopedActor) {
    return this.assistant.status(actor)
  }

  /** Dashboard briefing: today's patients with warnings, debt and waiting treatments. */
  @RequirePermission("appointments.read")
  @Get("briefing")
  briefing(@CurrentActor() actor: ClinicScopedActor) {
    return this.assistant.briefing(actor)
  }

  /** AI-written summary of one patient (one model call, on request). */
  @RequirePermission("patients.read")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post("patients/:patientId/summary")
  patientSummary(
    @CurrentActor() actor: ClinicScopedActor,
    @Param("patientId", new ParseUUIDPipe()) patientId: string,
  ) {
    return this.assistant.patientSummary(actor, patientId)
  }

  /** Streams the answer in the AI SDK UI message stream format (SSE). */
  @RequirePermission("clinic.read")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post("chat")
  async chat(
    @CurrentActor() actor: ClinicScopedActor,
    @ZodBody(assistantChatSchema) body: AssistantChatInput,
    @Res() reply: FastifyReply,
  ) {
    // The client closed the chat or navigated away: stop the model call.
    const abort = new AbortController()
    reply.raw.on("close", () => {
      if (!reply.raw.writableFinished) abort.abort()
    })
    // Errors before the first byte (disabled, invalid history) are normal JSON errors.
    const stream = await this.assistant.chat(actor, body, abort.signal)
    reply.hijack()
    await pipeUIMessageStreamToResponse({ response: reply.raw, stream })
  }
}
