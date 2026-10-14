import { Controller, Get, HttpCode, ServiceUnavailableException } from "@nestjs/common"
import { ApiTags } from "@nestjs/swagger"
import { SkipThrottle } from "@nestjs/throttler"
import { Public } from "../common/decorators.js"
import { DbService } from "../db/db.service.js"
import { ValkeyService } from "../valkey/valkey.service.js"

/** Used by kamal-proxy (deploy health check) and the external uptime monitor. */
@Public()
@SkipThrottle()
@ApiTags("health")
@Controller()
export class HealthController {
  constructor(
    private readonly db: DbService,
    private readonly valkey: ValkeyService,
  ) {}

  /** Liveness: the process is up. No dependencies, so it never flaps. */
  @Get("health")
  health() {
    return { status: "ok" }
  }

  /** Readiness: can serve traffic (database and Valkey reachable). */
  @Get("ready")
  @HttpCode(200)
  async ready() {
    const checks = await Promise.allSettled([this.db.ping(), this.valkey.ping()])
    const [db, valkey] = checks.map((c) => c.status === "fulfilled")
    if (!db || !valkey) throw new ServiceUnavailableException({ code: "NOT_READY", db, valkey })
    return { status: "ok" }
  }
}
