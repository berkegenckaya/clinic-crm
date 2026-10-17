import { Inject, Injectable } from "@nestjs/common"
import { eq } from "drizzle-orm"
import { CLINIC_FEATURES, FEATURE_PERMISSIONS, type ClinicFeature } from "@clinic/contracts"
import { clinicAccounts } from "@clinic/db"
import type { SystemActor } from "../common/actor.js"
import { TtlCache } from "../common/ttl-cache.js"
import { ENV, type Env } from "../config/env.js"
import { DbService } from "../db/db.service.js"

export type ClinicAccount = {
  tags: string[]
  aiMonthlyTokens: number | null
  aiBonusTokens: number
  aiBonusMonth: string | null
  disabledFeatures: ClinicFeature[]
}

const DEFAULTS: ClinicAccount = {
  tags: [],
  aiMonthlyTokens: null,
  aiBonusTokens: 0,
  aiBonusMonth: null,
  disabledFeatures: [],
}

const CACHE_TTL_MS = 30_000

/**
 * Platform-controlled settings of a clinic (K-034): switched-off modules and
 * the AI quota. Read on every clinic request by the guard, so cached like
 * memberships; a platform change takes effect within CACHE_TTL_MS on other
 * instances and immediately on this one.
 */
@Injectable()
export class ClinicAccountService {
  private readonly cache = new TtlCache<ClinicAccount>(CACHE_TTL_MS)

  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly db: DbService,
  ) {}

  get(clinicId: string): Promise<ClinicAccount> {
    return this.cache.getOrLoad(clinicId, () => this.load(clinicId))
  }

  invalidate(clinicId: string): void {
    this.cache.delete(clinicId)
  }

  /** The module of this permission is switched off for the clinic. */
  async permissionBlocked(clinicId: string, permission: string): Promise<boolean> {
    const { disabledFeatures } = await this.get(clinicId)
    return disabledFeatures.some((f) => FEATURE_PERMISSIONS[f].includes(permission))
  }

  async featureEnabled(clinicId: string, feature: ClinicFeature): Promise<boolean> {
    return !(await this.get(clinicId)).disabledFeatures.includes(feature)
  }

  /** Monthly AI token limit for `month` ("2026-10"): own or default limit + that month's bonus. */
  async aiLimit(clinicId: string, month: string): Promise<number> {
    return aiLimit(await this.get(clinicId), month, this.env.ASSISTANT_MONTHLY_TOKENS)
  }

  private async load(clinicId: string): Promise<ClinicAccount> {
    const actor: SystemActor = { type: "system", clinicId, ip: null }
    const [row] = await this.db.tx(actor, (tx) =>
      tx.select().from(clinicAccounts).where(eq(clinicAccounts.clinicId, clinicId)),
    )
    if (!row) return DEFAULTS
    return {
      tags: row.tags,
      aiMonthlyTokens: row.aiMonthlyTokens,
      aiBonusTokens: row.aiBonusTokens,
      aiBonusMonth: row.aiBonusMonth,
      disabledFeatures: CLINIC_FEATURES.filter((f) => row.features[f] === false),
    }
  }
}

/** 0 means no limit, and stays unlimited whatever the bonus. */
export function aiLimit(a: ClinicAccount, month: string, defaultTokens: number): number {
  const base = a.aiMonthlyTokens ?? defaultTokens
  if (base === 0) return 0
  return base + (a.aiBonusMonth === month ? a.aiBonusTokens : 0)
}
