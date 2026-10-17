import { readFileSync } from "node:fs"
import { join } from "node:path"
import { Inject, Injectable } from "@nestjs/common"
import { and, desc, eq, sql } from "drizzle-orm"
import type {
  Announcement,
  ClinicFeature,
  ClinicNote,
  CreateAnnouncementInput,
  CreateClinicNoteInput,
  MemberSupportAction,
  PlatformAnnouncement,
  PlatformSystem,
  UpdateClinicAccountInput,
} from "@clinic/contracts"
import { announcements, clinicAccounts, clinicNotes, clinics, users } from "@clinic/db"
import { migrationsFolder } from "@clinic/db/migrate"
import type { ClinicScopedActor, PlatformActor, SystemActor } from "../common/actor.js"
import { badRequest, conflict, notFound } from "../common/errors.js"
import { serverErrorsLast24h } from "../common/exception.filter.js"
import { AuditService } from "../audit/audit.service.js"
import { ENV, type Env } from "../config/env.js"
import { DbService } from "../db/db.service.js"
import { AuthService } from "../identity/auth.service.js"
import { MembershipService } from "../identity/membership.service.js"
import { SessionsService } from "../identity/sessions.service.js"
import { ValkeyService } from "../valkey/valkey.service.js"
import { ClinicAccountService } from "./clinic-account.service.js"
import { month, PlatformService } from "./platform.service.js"

type Journal = { entries: { tag: string; when: number }[] }
const journal = (): Journal =>
  JSON.parse(readFileSync(join(migrationsFolder, "meta", "_journal.json"), "utf8")) as Journal

const startedAt = Date.now()

/** Keeps the first spelling of tags that differ only in case ("Pilot", "pilot"). */
const uniqueTags = (tags: string[]) => {
  const seen = new Set<string>()
  return tags.filter((t) => {
    const key = t.toLocaleLowerCase("tr-TR")
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

async function timed<T>(
  fn: () => Promise<T>,
): Promise<{ ok: boolean; ms: number | null; value?: T }> {
  const t = performance.now()
  try {
    const value = await fn()
    return { ok: true, ms: Math.round(performance.now() - t), value }
  } catch {
    return { ok: false, ms: null }
  }
}

/**
 * Platform operations beyond the clinic list (K-034): account settings
 * (tags, AI quota, modules), internal notes, clinic user support,
 * announcements and system health. Never reads patient data.
 */
@Injectable()
export class PlatformOpsService {
  constructor(
    @Inject(ENV) private readonly env: Env,
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly platform: PlatformService,
    private readonly accounts: ClinicAccountService,
    private readonly memberships: MembershipService,
    private readonly sessions: SessionsService,
    private readonly auth: AuthService,
    private readonly valkey: ValkeyService,
  ) {}

  // --- account settings ------------------------------------------------------

  /** Tags: any platform role. Quota and modules: owner / billing. */
  async updateAccount(actor: PlatformActor, clinicId: string, input: UpdateClinicAccountInput) {
    const commercial =
      input.aiMonthlyTokens !== undefined ||
      input.aiBonusTokens !== undefined ||
      input.disabledFeatures !== undefined
    if (commercial) await this.platform.assertRole(actor, ["owner", "billing"])
    await this.db.tx(
      actor,
      async (tx) => {
        const [c] = await tx
          .select({ timezone: clinics.timezone })
          .from(clinics)
          .where(eq(clinics.id, clinicId))
        if (!c) throw notFound()
        const set: Partial<typeof clinicAccounts.$inferInsert> = {}
        if (input.tags) set.tags = uniqueTags(input.tags)
        if (input.aiMonthlyTokens !== undefined) set.aiMonthlyTokens = input.aiMonthlyTokens
        if (input.aiBonusTokens !== undefined) {
          set.aiBonusTokens = input.aiBonusTokens
          set.aiBonusMonth = month(c.timezone)
        }
        if (input.disabledFeatures)
          set.features = Object.fromEntries(
            input.disabledFeatures.map((f) => [f, false]),
          ) as Partial<Record<ClinicFeature, boolean>>
        await tx
          .insert(clinicAccounts)
          .values({ clinicId, ...set })
          .onConflictDoUpdate({ target: clinicAccounts.clinicId, set })
        // Tags are internal; quota and module changes show in the clinic's audit log.
        if (commercial)
          await this.audit.record(tx, actor, {
            action: "platform.account_update",
            clinicId,
            entityType: "clinic",
            entityId: clinicId,
            meta: {
              ...(input.aiMonthlyTokens !== undefined && {
                aiMonthlyTokens: input.aiMonthlyTokens,
              }),
              ...(input.aiBonusTokens !== undefined && { aiBonusTokens: input.aiBonusTokens }),
              ...(input.disabledFeatures && { disabledFeatures: input.disabledFeatures }),
            },
          })
      },
      clinicId,
    )
    this.accounts.invalidate(clinicId)
    return this.accounts.get(clinicId)
  }

  /** Every tag in use, for the filter and autocomplete. */
  async tags(actor: PlatformActor): Promise<string[]> {
    const rows = await this.db.tx(actor, (tx) =>
      tx.execute<{ tag: string }>(sql`
        select distinct unnest(tags) as tag from app.clinic_accounts order by 1`),
    )
    return rows.rows.map((r) => r.tag)
  }

  // --- notes -----------------------------------------------------------------

  notes(actor: PlatformActor, clinicId: string): Promise<ClinicNote[]> {
    return this.db.tx(actor, async (tx) => {
      const rows = await tx.execute<ClinicNote>(sql`
        select n.id, n.body, n.pinned, n.author_id as "authorId", p.full_name as "authorName",
               n.created_at as "createdAt"
        from app.clinic_notes n left join app.platform_admins p on p.id = n.author_id
        where n.clinic_id = ${clinicId}
        order by n.pinned desc, n.created_at desc
        limit 200`)
      return rows.rows
    })
  }

  async addNote(actor: PlatformActor, clinicId: string, input: CreateClinicNoteInput) {
    return this.db.tx(actor, async (tx) => {
      const [c] = await tx.select({ id: clinics.id }).from(clinics).where(eq(clinics.id, clinicId))
      if (!c) throw notFound()
      const [n] = await tx
        .insert(clinicNotes)
        .values({ clinicId, authorId: actor.adminId, body: input.body, pinned: input.pinned })
        .returning({ id: clinicNotes.id })
      return n!
    })
  }

  async pinNote(actor: PlatformActor, clinicId: string, noteId: string, pinned: boolean) {
    const [n] = await this.db.tx(actor, (tx) =>
      tx
        .update(clinicNotes)
        .set({ pinned })
        .where(and(eq(clinicNotes.id, noteId), eq(clinicNotes.clinicId, clinicId)))
        .returning({ id: clinicNotes.id }),
    )
    if (!n) throw notFound()
    return { ok: true }
  }

  /** The author or a platform owner. */
  async deleteNote(actor: PlatformActor, clinicId: string, noteId: string) {
    const [n] = await this.db.tx(actor, (tx) =>
      tx
        .select({ authorId: clinicNotes.authorId })
        .from(clinicNotes)
        .where(and(eq(clinicNotes.id, noteId), eq(clinicNotes.clinicId, clinicId))),
    )
    if (!n) throw notFound()
    if (n.authorId !== actor.adminId) await this.platform.assertRole(actor, ["owner"])
    await this.db.tx(actor, (tx) => tx.delete(clinicNotes).where(eq(clinicNotes.id, noteId)))
    return { ok: true }
  }

  // --- clinic user support ---------------------------------------------------

  /**
   * Account help for a clinic member (owner / support role). Never touches
   * patient data. Recorded in the clinic's audit log, so the clinic sees it.
   */
  async memberAction(
    actor: PlatformActor,
    clinicId: string,
    membershipId: string,
    action: MemberSupportAction,
  ) {
    await this.platform.assertRole(actor, ["owner", "support"])
    const member = await this.db.tx(actor, async (tx) => {
      const rows = await tx.execute<{
        userId: string
        role: string
        isActive: boolean
        totpEnabled: boolean
      }>(sql`
        select m.user_id as "userId", m.role, m.is_active as "isActive",
               u.totp_enabled_at is not null as "totpEnabled"
        from app.memberships m join app.users u on u.id = m.user_id
        where m.id = ${membershipId} and m.clinic_id = ${clinicId}`)
      return rows.rows[0]
    })
    if (!member) throw notFound()
    const userId = member.userId

    switch (action) {
      case "password-reset":
        await this.auth.sendPasswordReset(userId)
        break
      case "reset-2fa":
        if (!member.totpEnabled) throw badRequest("TOTP_NOT_ENABLED")
        await this.db.tx(actor, (tx) =>
          tx
            .update(users)
            .set({ totpSecretEnc: null, totpEnabledAt: null })
            .where(eq(users.id, userId)),
        )
        await this.sessions.revokeAllForUser(userId, "platform_2fa_reset")
        break
      case "unlock":
        await this.db.tx(actor, (tx) =>
          tx
            .update(users)
            .set({ lockedUntil: null, failedLoginCount: 0 })
            .where(eq(users.id, userId)),
        )
        break
      case "revoke-sessions":
        await this.sessions.revokeAllForUser(userId, "platform_revoke")
        break
      case "make-owner":
        if (!member.isActive) throw badRequest("MEMBER_INACTIVE")
        if (member.role === "owner") throw conflict("ALREADY_OWNER")
        await this.transferOwnership(clinicId, membershipId)
        break
    }

    await this.db.tx(
      actor,
      (tx) =>
        this.audit.record(tx, actor, {
          action: `platform.member_${action.replace(/-/g, "_")}`,
          clinicId,
          entityType: "membership",
          entityId: membershipId,
        }),
      clinicId,
    )
    return { ok: true }
  }

  /**
   * Memberships are written only inside the clinic (RLS refuses the platform
   * actor), so the change runs as the system in the clinic's context; the
   * audit row still names the platform admin (K-034).
   */
  private async transferOwnership(clinicId: string, membershipId: string) {
    const system: SystemActor = { type: "system", clinicId, ip: null }
    const changed = await this.db.tx(system, async (tx) => {
      const rows = await tx.execute<{ userId: string }>(sql`
        update app.memberships
        set role = case when id = ${membershipId} then 'owner' else 'admin' end
        where clinic_id = ${clinicId} and (id = ${membershipId} or role = 'owner')
        returning user_id as "userId"`)
      return rows.rows
    })
    for (const r of changed) this.memberships.invalidate(r.userId, clinicId)
  }

  // --- announcements ---------------------------------------------------------

  async listAnnouncements(actor: PlatformActor): Promise<PlatformAnnouncement[]> {
    const rows = await this.db.tx(actor, (tx) =>
      tx.execute<Omit<PlatformAnnouncement, "state">>(sql`
        select a.id, a.title, a.body, a.level, a.clinic_ids as "clinicIds",
               coalesce((select array_agg(c.name order by array_position(a.clinic_ids, c.id))
                         from app.clinics c where c.id = any(a.clinic_ids)), '{}') as "clinicNames",
               a.starts_at as "startsAt", a.ends_at as "endsAt",
               p.full_name as "createdByName", a.created_at as "createdAt"
        from app.announcements a left join app.platform_admins p on p.id = a.created_by
        order by a.starts_at desc
        limit 100`),
    )
    const now = Date.now()
    return rows.rows.map((a) => ({
      ...a,
      state:
        new Date(a.startsAt).getTime() > now
          ? "scheduled"
          : a.endsAt && new Date(a.endsAt).getTime() <= now
            ? "ended"
            : "live",
    }))
  }

  async createAnnouncement(actor: PlatformActor, input: CreateAnnouncementInput) {
    await this.platform.assertRole(actor, ["owner", "support"])
    const startsAt = input.startsAt ? new Date(input.startsAt) : new Date()
    const endsAt = input.endsAt ? new Date(input.endsAt) : null
    if (endsAt && endsAt <= new Date()) throw badRequest("ANNOUNCEMENT_ENDS_IN_PAST")
    if (endsAt && endsAt <= startsAt) throw badRequest("ANNOUNCEMENT_PERIOD")
    return this.db.tx(actor, async (tx) => {
      const [a] = await tx
        .insert(announcements)
        .values({
          title: input.title,
          body: input.body || null,
          level: input.level,
          clinicIds: input.clinicIds?.length ? [...new Set(input.clinicIds)] : null,
          startsAt,
          endsAt,
          createdBy: actor.adminId,
        })
        .returning({ id: announcements.id })
      await this.audit.record(tx, actor, {
        action: "platform.announcement_create",
        clinicId: null,
        entityType: "announcement",
        entityId: a!.id,
        meta: { level: input.level, clinics: input.clinicIds?.length ?? "all" },
      })
      return a!
    })
  }

  /** Ends a live or scheduled announcement now (kept for the record). */
  async endAnnouncement(actor: PlatformActor, id: string) {
    await this.platform.assertRole(actor, ["owner", "support"])
    return this.db.tx(actor, async (tx) => {
      const [a] = await tx
        .update(announcements)
        .set({
          endsAt: sql`now()`,
          startsAt: sql`least(${announcements.startsAt}, now() - interval '1 second')`,
        })
        .where(
          and(
            eq(announcements.id, id),
            sql`(${announcements.endsAt} is null or ${announcements.endsAt} > now())`,
          ),
        )
        .returning({ id: announcements.id })
      if (!a) throw notFound()
      await this.audit.record(tx, actor, {
        action: "platform.announcement_end",
        clinicId: null,
        entityType: "announcement",
        entityId: id,
      })
      return { ok: true }
    })
  }

  /** What the clinic panel shows now; RLS picks the live ones aimed at this clinic. */
  clinicAnnouncements(actor: ClinicScopedActor): Promise<Announcement[]> {
    return this.db.tx(actor, (tx) =>
      tx
        .select({
          id: announcements.id,
          title: announcements.title,
          body: announcements.body,
          level: announcements.level,
          startsAt: announcements.startsAt,
          endsAt: announcements.endsAt,
        })
        .from(announcements)
        .orderBy(desc(announcements.startsAt))
        .limit(5),
    ) as unknown as Promise<Announcement[]>
  }

  // --- system health ---------------------------------------------------------

  async system(actor: PlatformActor): Promise<PlatformSystem> {
    const db = await timed(() =>
      this.db.tx(actor, async (tx) => {
        const r = await tx.execute<{ size: string; version: string }>(sql`
          select pg_database_size(current_database())::text as size,
                 current_setting('server_version') as version`)
        return r.rows[0]!
      }),
    )
    const valkey = await timed(() => this.valkey.ping())
    const migrations = await this.db
      .tx(actor, async (tx) => {
        const [m] = (
          await tx.execute<{ applied: number; last: string | null }>(sql`
            select applied, last_applied_at::text as last from app.migration_status()`)
        ).rows
        const entries = journal().entries
        const last = m?.last ? Number(m.last) : null
        return {
          applied: m?.applied ?? 0,
          total: entries.length,
          latest: entries.find((e) => e.when === last)?.tag ?? null,
          appliedAt: last ? new Date(last).toISOString() : null,
        }
      })
      .catch(() => ({ applied: 0, total: 0, latest: null, appliedAt: null }))
    const partitions = await this.db
      .tx(actor, async (tx) => {
        const r = await tx.execute<{ ahead: number }>(sql`
          select count(*)::int as ahead from pg_inherits i
          join pg_class c on c.oid = i.inhrelid
          where i.inhparent = 'app.audit_log'::regclass
            and c.relname > 'audit_log_' || to_char(now(), 'YYYY_MM')
            and c.relname <> 'audit_log_default'`)
        return r.rows[0]?.ahead ?? 0
      })
      .catch(() => 0)

    return {
      checkedAt: new Date().toISOString(),
      version: process.env.KAMAL_VERSION ?? "dev",
      environment: this.env.NODE_ENV,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      node: process.version,
      database: {
        ok: db.ok,
        latencyMs: db.ms,
        sizeBytes: db.value ? Number(db.value.size) : null,
        version: db.value?.version ?? null,
      },
      valkey: { ok: valkey.ok, latencyMs: valkey.ms },
      migrations,
      auditPartitionsAhead: partitions,
      serverErrors: serverErrorsLast24h(),
      integrations: [
        { name: "openai", configured: !!this.env.OPENAI_API_KEY },
        { name: "sentry", configured: !!process.env.SENTRY_DSN?.startsWith("https://") },
        // Mail is only logged until SES is set up (MailService).
        { name: "email", configured: false },
        { name: "sms", configured: false },
      ],
    }
  }
}
