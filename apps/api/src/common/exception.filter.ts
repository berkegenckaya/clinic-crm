import {
  Catch,
  HttpException,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from "@nestjs/common"
import * as Sentry from "@sentry/nestjs"
import type { FastifyReply, FastifyRequest } from "fastify"
import { pgError } from "./pg-error.js"

/** 5xx responses per UTC hour ("2026-10-18T14"), last 24 hours, this process only (K-034). */
const serverErrors = new Map<string, number>()
const hourKey = (d: Date) => d.toISOString().slice(0, 13)

function countServerError(now = new Date()): void {
  const key = hourKey(now)
  serverErrors.set(key, (serverErrors.get(key) ?? 0) + 1)
  if (serverErrors.size > 24) {
    const oldest = hourKey(new Date(now.getTime() - 24 * 3600_000))
    for (const k of serverErrors.keys()) if (k < oldest) serverErrors.delete(k)
  }
}

/** Oldest first, one row per hour including empty ones. */
export function serverErrorsLast24h(now = new Date()): { hour: string; count: number }[] {
  return Array.from({ length: 24 }, (_, i) => {
    const hour = hourKey(new Date(now.getTime() - (23 - i) * 3600_000))
    return { hour: `${hour}:00:00Z`, count: serverErrors.get(hour) ?? 0 }
  })
}

/**
 * Last line of defence for logs (KVKK). Database errors carry the failed query
 * and its parameters — patient names, phone numbers — so unexpected errors are
 * logged with only their class, Postgres code/constraint and the route
 * pattern, never messages, params, bodies or query strings.
 */
@Catch()
export class SafeExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger("Unhandled")

  catch(exception: unknown, host: ArgumentsHost): void {
    const reply = host.switchToHttp().getResponse<FastifyReply>()
    if (exception instanceof HttpException) {
      if (exception.getStatus() >= 500) countServerError()
      void reply.status(exception.getStatus()).send(exception.getResponse())
      return
    }
    countServerError()
    const req = host.switchToHttp().getRequest<FastifyRequest>()
    const pg = pgError(exception)
    this.logger.error(
      JSON.stringify({
        error: exception instanceof Error ? exception.constructor.name : typeof exception,
        pgCode: pg?.code,
        constraint: pg?.constraint,
        route: `${req.method} ${req.routeOptions.url ?? "unknown"}`,
      }),
    )
    // No-op without SENTRY_DSN; the event is scrubbed in instrument.ts.
    Sentry.captureException(exception)
    void reply.status(500).send({ code: "INTERNAL_ERROR" })
  }
}
