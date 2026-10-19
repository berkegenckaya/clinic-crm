import { Controller, Get, Res } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import type { FastifyReply } from "fastify"
import type { RealtimeEvent } from "@clinic/contracts"
import { CurrentActor, type ClinicScopedActor } from "../common/actor.js"
import { RequirePermission } from "../common/decorators.js"
import { RealtimeService } from "./realtime.service.js"

const HEARTBEAT_MS = 25_000
/** Streams end now and then so a revoked session cannot keep one open; EventSource reconnects. */
const MAX_LIFETIME_MS = 10 * 60_000

@ApiTags("realtime")
@Controller("events")
export class RealtimeController {
  constructor(private readonly realtime: RealtimeService) {}

  /** Server-sent events: `data: {"type":"appointments"}` when the calendar changed. */
  @RequirePermission("clinic.read")
  @Get()
  stream(@CurrentActor() actor: ClinicScopedActor, @Res() reply: FastifyReply) {
    reply.hijack()
    const res = reply.raw
    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    })
    res.write("retry: 3000\n\n")
    const send = (event: RealtimeEvent) => res.write(`data: ${JSON.stringify(event)}\n\n`)
    const unsubscribe = this.realtime.subscribe(actor.clinicId, send)
    const heartbeat = setInterval(() => res.write(": ping\n\n"), HEARTBEAT_MS)
    const lifetime = setTimeout(() => res.end(), MAX_LIFETIME_MS)
    res.on("close", () => {
      clearInterval(heartbeat)
      clearTimeout(lifetime)
      unsubscribe()
    })
  }
}
