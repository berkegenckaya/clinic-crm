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
      void reply.status(exception.getStatus()).send(exception.getResponse())
      return
    }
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
