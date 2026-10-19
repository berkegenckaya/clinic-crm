import { Inject, Injectable, type OnModuleDestroy } from "@nestjs/common"
import { sql } from "drizzle-orm"
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres"
import pg from "pg"
import * as schema from "@clinic/db"
import type { Actor } from "../common/actor.js"
import { ENV, type Env } from "../config/env.js"

export type Db = NodePgDatabase<typeof schema>
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0]

/**
 * Switches the RLS clinic inside an open transaction. Only for flows that
 * create a clinic and must then write into it (signup, invitation accept).
 */
export async function setClinicContext(tx: Tx, clinicId: string): Promise<void> {
  await tx.execute(sql`select set_config('app.clinic_id', ${clinicId}, true)`)
}

/**
 * Runs `fn` without the doctor patient scope (K-037), for checks that must
 * see the whole calendar (overlaps, busy slots). Callers return no PHI.
 */
export async function withoutOwnScope<T>(tx: Tx, fn: () => Promise<T>): Promise<T> {
  const res = await tx.execute<{ s: string | null }>(
    sql`select current_setting('app.own_scope', true) as s`,
  )
  const prev = res.rows[0]?.s ?? ""
  if (!prev) return fn()
  await tx.execute(sql`select set_config('app.own_scope', '', true)`)
  try {
    return await fn()
  } finally {
    await tx.execute(sql`select set_config('app.own_scope', ${prev}, true)`)
  }
}

/** New UUIDv7 from the database (same generator as column defaults). */
export async function newId(tx: Tx): Promise<string> {
  const res = await tx.execute<{ id: string }>(sql`select uuidv7() as id`)
  return res.rows[0]!.id
}

/**
 * The only way application code reaches the database. Every unit of work runs
 * in a transaction whose first statement sets the RLS context (K-006); the
 * settings are transaction-local, so a pooled connection never leaks them.
 */
@Injectable()
export class DbService implements OnModuleDestroy {
  readonly pool: pg.Pool
  private readonly db: Db

  constructor(@Inject(ENV) env: Env) {
    this.pool = new pg.Pool({
      connectionString: env.DATABASE_URL,
      max: env.DATABASE_POOL_MAX,
      idleTimeoutMillis: 30_000,
      // Fail fast instead of piling up requests when the database is unreachable.
      connectionTimeoutMillis: 5_000,
      statement_timeout: 15_000,
    })
    this.db = drizzle(this.pool, { schema })
  }

  /**
   * @param clinicId overrides the actor's clinic; used only for platform
   * support access, where RLS additionally requires an active grant.
   */
  tx<T>(actor: Actor, fn: (tx: Tx) => Promise<T>, clinicId?: string): Promise<T> {
    const actorType = actor.type
    const actorId =
      actor.type === "user" ? actor.userId : actor.type === "platform" ? actor.adminId : ""
    const clinic = clinicId ?? (actor.type === "platform" ? "" : (actor.clinicId ?? ""))
    // K-037: restrictive RLS policies limit PHI to this doctor's care team.
    const ownScope =
      actor.type === "user" && actor.ownPatientsOnly && actor.membershipId ? actor.membershipId : ""
    return this.db.transaction(async (tx) => {
      await tx.execute(sql`select
        set_config('app.actor_type', ${actorType}, true),
        set_config('app.actor_id', ${actorId}, true),
        set_config('app.clinic_id', ${clinic}, true),
        set_config('app.own_scope', ${ownScope}, true)`)
      return fn(tx)
    })
  }

  async ping(): Promise<void> {
    await this.pool.query("select 1")
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end()
  }
}
