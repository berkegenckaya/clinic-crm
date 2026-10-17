import { HttpException, HttpStatus, Injectable, Logger } from "@nestjs/common"
import type { LanguageModelUsage } from "ai"
import type { AssistantUsageSummary } from "@clinic/contracts"
import { ClinicAccountService } from "../platform/clinic-account.service.js"
import { ValkeyService } from "../valkey/valkey.service.js"

/** Counters are kept a little over a year. */
const TTL_SECONDS = 400 * 86_400

/**
 * Billable tokens of one model call: cached input is charged at a tenth by
 * OpenAI, so it counts a tenth here too.
 */
export function billable(u: LanguageModelUsage): number {
  const input = u.inputTokens ?? 0
  const cached = u.inputTokenDetails.cacheReadTokens ?? 0
  const fresh = u.inputTokenDetails.noCacheTokens ?? Math.max(0, input - cached)
  return fresh + Math.ceil(cached / 10) + (u.outputTokens ?? 0)
}

/**
 * Per-clinic monthly token usage of the assistant (K-029). Counts live in
 * Valkey (no content, only numbers); over the monthly limit the clinic's
 * model calls stop until the next month. Counting never fails a request.
 */
@Injectable()
export class AssistantUsage {
  private readonly logger = new Logger(AssistantUsage.name)

  constructor(
    private readonly valkey: ValkeyService,
    private readonly accounts: ClinicAccountService,
  ) {}

  private key = (clinicId: string, month: string) => `assistant:usage:${clinicId}:${month}`

  private async client() {
    const c = this.valkey.client
    if (c.status === "wait") await c.connect()
    return c
  }

  async summary(clinicId: string, month: string): Promise<AssistantUsageSummary> {
    const [counts, limit] = await Promise.all([
      this.counts(clinicId, month),
      // Own limit or the default, plus this month's bonus (K-034).
      this.accounts.aiLimit(clinicId, month),
    ])
    return { month, ...counts, limit }
  }

  /** Only the counters (no limit lookup): for totals across many clinics. */
  async counts(clinicId: string, month: string): Promise<{ tokens: number; requests: number }> {
    let row: Record<string, string> = {}
    try {
      row = await (await this.client()).hgetall(this.key(clinicId, month))
    } catch {
      // Valkey down: report zero rather than block the assistant.
    }
    return { tokens: Number(row.billable ?? 0), requests: Number(row.requests ?? 0) }
  }

  /** Throws ASSISTANT_QUOTA when the clinic used up this month's tokens. */
  async assertAllowed(clinicId: string, month: string) {
    const { tokens, limit } = await this.summary(clinicId, month)
    if (limit > 0 && tokens >= limit)
      throw new HttpException({ code: "ASSISTANT_QUOTA" }, HttpStatus.TOO_MANY_REQUESTS)
  }

  /** Adds one request's usage; logs the numbers (never the content). */
  async record(clinicId: string, month: string, kind: string, u: LanguageModelUsage) {
    const cost = billable(u)
    this.logger.log(
      JSON.stringify({
        event: "assistant.usage",
        kind,
        input: u.inputTokens ?? 0,
        cached: u.inputTokenDetails.cacheReadTokens ?? 0,
        output: u.outputTokens ?? 0,
        reasoning: u.outputTokenDetails.reasoningTokens ?? 0,
        billable: cost,
      }),
    )
    try {
      const key = this.key(clinicId, month)
      await (
        await this.client()
      )
        .multi()
        .hincrby(key, "billable", cost)
        .hincrby(key, "input", u.inputTokens ?? 0)
        .hincrby(key, "cached", u.inputTokenDetails.cacheReadTokens ?? 0)
        .hincrby(key, "output", u.outputTokens ?? 0)
        .hincrby(key, "requests", 1)
        .expire(key, TTL_SECONDS)
        .exec()
    } catch {
      this.logger.warn(JSON.stringify({ event: "assistant.usage.unrecorded" }))
    }
  }
}
