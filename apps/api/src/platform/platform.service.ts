import { Inject, Injectable } from "@nestjs/common"
import { and, eq, gt, isNull, or, sql, type SQL } from "drizzle-orm"
import type {
  ClinicOnboarding,
  ClinicStatus,
  OnboardingFunnel,
  StalledClinic,
  ExtendTrialInput,
  PlatformAuditPage,
  PlatformAuditQuery,
  PlatformAuditRow,
  PlatformClinicDetail,
  PlatformClinicRow,
  PlatformMember,
  PlatformOverview,
  PlatformRole,
} from "@clinic/contracts"
import { clinics, platformAdmins, supportAccessGrants } from "@clinic/db"
import { AssistantUsage } from "../assistant/assistant.usage.js"
import type { PlatformActor } from "../common/actor.js"
import { badRequest, forbidden, notFound } from "../common/errors.js"
import { AuditService } from "../audit/audit.service.js"
import { DbService } from "../db/db.service.js"
import { today } from "../finance/finance.service.js"
import { ENV, type Env } from "../config/env.js"
import { MembershipService } from "../identity/membership.service.js"
import { ClinicAccountService } from "./clinic-account.service.js"

const TZ = "Europe/Istanbul"
/** AI usage month ("2026-10"); the platform view uses Istanbul time. */
export const month = (timeZone = TZ) => today(timeZone).slice(0, 7)

/** Clinic rows with owner and last staff activity (last 90 days). */
const clinicRows = (id?: string) => sql`
  select c.id, c.name, c.slug, c.status, c.trial_ends_at as "trialEndsAt",
         c.suspended_at as "suspendedAt", c.created_at as "createdAt",
         (select count(*)::int from app.memberships m
          where m.clinic_id = c.id and m.is_active) as "memberCount",
         o.full_name as "ownerName", o.email as "ownerEmail",
         (select max(a.occurred_at) from app.audit_log a
          where a.clinic_id = c.id and a.actor_type = 'user'
            and a.occurred_at > now() - interval '90 days') as "lastActivityAt",
         coalesce(ca.tags, '{}') as tags
  from app.clinics c
  left join app.clinic_accounts ca on ca.clinic_id = c.id
  left join lateral (
    select u.full_name, u.email from app.memberships m join app.users u on u.id = m.user_id
    where m.clinic_id = c.id and m.role = 'owner' and m.is_active
    order by m.created_at limit 1) o on true
  ${id ? sql`where c.id = ${id}` : sql``}
  order by c.created_at desc
  limit 500`

/** Platform operations on clinics. Never returns patient data. */
@Injectable()
export class PlatformService {
  constructor(
    private readonly db: DbService,
    private readonly audit: AuditService,
    private readonly memberships: MembershipService,
    private readonly usage: AssistantUsage,
    private readonly accounts: ClinicAccountService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  listClinics(actor: PlatformActor): Promise<PlatformClinicRow[]> {
    return this.db.tx(actor, async (tx) => (await tx.execute<PlatformClinicRow>(clinicRows())).rows)
  }

  /** Counts across all clinics; no patient data (K-033). */
  async overview(actor: PlatformActor): Promise<PlatformOverview> {
    const data = await this.db.tx(actor, async (tx) => {
      const status = await tx.execute<{ status: ClinicStatus; count: number; ids: string[] }>(sql`
        select status, count(*)::int as count, array_agg(id) as ids
        from app.clinics group by status`)
      const signups = await tx.execute<{ day: string; count: number }>(sql`
        select to_char(d, 'YYYY-MM-DD') as day,
               (select count(*)::int from app.clinics c
                where (c.created_at at time zone ${TZ})::date = d) as count
        from generate_series((now() at time zone ${TZ})::date - 29,
                             (now() at time zone ${TZ})::date, interval '1 day') as g(d)
        order by d`)
      const trials = await tx.execute<{ id: string; name: string; trialEndsAt: Date }>(sql`
        select id, name, trial_ends_at as "trialEndsAt" from app.clinics
        where status = 'trial' and trial_ends_at < now() + interval '7 days'
        order by trial_ends_at limit 20`)
      const active = await tx.execute<{ count: number }>(sql`
        select count(distinct clinic_id)::int as count from app.audit_log
        where occurred_at > now() - interval '7 days' and actor_type = 'user'
          and clinic_id is not null`)
      // Onboarding funnel from the audit log: no patient data is read (K-034).
      const [funnel] = (
        await tx.execute<Omit<OnboardingFunnel, "days">>(sql`
          with cohort as (
            select id from app.clinics where created_at > now() - interval '90 days'),
          steps as (
            select a.clinic_id,
                   bool_or(a.action = 'patient.create') as patient,
                   bool_or(a.action = 'appointment.create') as appointment,
                   bool_or(a.action = 'payment.create') as payment,
                   bool_or(a.actor_type = 'user' and a.occurred_at > now() - interval '7 days') as active
            from app.audit_log a
            where a.clinic_id in (select id from cohort)
              and a.occurred_at > now() - interval '91 days'
            group by a.clinic_id)
          select (select count(*)::int from cohort) as "signedUp",
                 count(*) filter (where patient)::int as "firstPatient",
                 count(*) filter (where appointment)::int as "firstAppointment",
                 count(*) filter (where payment)::int as "firstPayment",
                 count(*) filter (where active)::int as "activeNow"
          from steps`)
      ).rows
      const stalled = await tx.execute<StalledClinic>(sql`
        select * from (
          select c.id, c.name, c.status, c.created_at as "createdAt",
                 (select max(a.occurred_at) from app.audit_log a
                  where a.clinic_id = c.id and a.actor_type = 'user'
                    and a.occurred_at > now() - interval '90 days') as "lastActivityAt"
          from app.clinics c
          where c.status in ('trial', 'active') and c.created_at < now() - interval '7 days') s
        where s."lastActivityAt" is null or s."lastActivityAt" < now() - interval '7 days'
        order by s."lastActivityAt" nulls first
        limit 20`)
      return {
        status: status.rows,
        signups: signups.rows,
        trials: trials.rows,
        active,
        funnel: funnel!,
        stalled: stalled.rows,
      }
    })
    const clinicsByStatus = { trial: 0, active: 0, suspended: 0, cancelled: 0, total: 0 }
    const ids: string[] = []
    for (const r of data.status) {
      clinicsByStatus[r.status] = r.count
      clinicsByStatus.total += r.count
      ids.push(...r.ids)
    }
    const m = month()
    const usage = await Promise.all(ids.map((id) => this.usage.counts(id, m)))
    return {
      clinics: clinicsByStatus,
      signups: data.signups,
      trialsEnding: data.trials.map((t) => ({ ...t, trialEndsAt: t.trialEndsAt.toISOString() })),
      activeLast7Days: data.active.rows[0]?.count ?? 0,
      activeGrants: (await this.activeGrants(actor)).length,
      ai: {
        month: m,
        tokens: usage.reduce((s, u) => s + u.tokens, 0),
        requests: usage.reduce((s, u) => s + u.requests, 0),
        clinics: usage.filter((u) => u.requests > 0).length,
      },
      onboarding: { days: 90, ...data.funnel },
      stalled: data.stalled,
    }
  }

  async clinic(actor: PlatformActor, clinicId: string): Promise<PlatformClinicDetail> {
    const d = await this.db.tx(actor, async (tx) => {
      const [row] = (await tx.execute<PlatformClinicRow>(clinicRows(clinicId))).rows
      if (!row) throw notFound()
      const [extra] = (
        await tx.execute<{
          timezone: string
          suspendedReason: string | null
          aiAssistant: boolean
          events30d: number
        }>(sql`
          select c.timezone, c.suspended_reason as "suspendedReason",
                 coalesce((c.settings->>'aiAssistant')::boolean, false) as "aiAssistant",
                 (select count(*)::int from app.audit_log a
                  where a.clinic_id = c.id and a.occurred_at > now() - interval '30 days') as "events30d"
          from app.clinics c where c.id = ${clinicId}`)
      ).rows
      const members = await tx.execute<PlatformMember>(sql`
        select m.id as "membershipId", u.id as "userId", u.full_name as "fullName", u.email,
               m.role, m.is_active as "isActive", u.totp_enabled_at is not null as "totpEnabled",
               coalesce(u.locked_until > now(), false) as locked,
               (select max(s.last_used_at) from app.sessions s where s.user_id = u.id) as "lastSeenAt",
               m.created_at as "createdAt"
        from app.memberships m join app.users u on u.id = m.user_id
        where m.clinic_id = ${clinicId}
        order by m.is_active desc, m.created_at`)
      const [onboarding] = (
        await tx.execute<ClinicOnboarding>(sql`
          select min(occurred_at) filter (where action = 'patient.create') as "firstPatientAt",
                 min(occurred_at) filter (where action = 'appointment.create') as "firstAppointmentAt",
                 min(occurred_at) filter (where action = 'payment.create') as "firstPaymentAt",
                 min(occurred_at) filter (where action = 'invitation.create') as "invitedStaffAt"
          from app.audit_log
          where clinic_id = ${clinicId}
            and action in ('patient.create', 'appointment.create', 'payment.create', 'invitation.create')
            and occurred_at > now() - interval '400 days'`)
      ).rows
      return { ...row, ...extra!, members: members.rows, onboarding: onboarding! }
    })
    const m = month(d.timezone)
    const u = await this.usage.summary(clinicId, m)
    const account = await this.accounts.get(clinicId)
    return {
      ...d,
      disabledFeatures: account.disabledFeatures,
      ai: {
        month: m,
        tokens: u.tokens,
        requests: u.requests,
        limit: u.limit,
        monthlyTokens: account.aiMonthlyTokens,
        defaultTokens: this.env.ASSISTANT_MONTHLY_TOKENS,
        bonusTokens: account.aiBonusMonth === m ? account.aiBonusTokens : 0,
      },
    }
  }

  /** Sets the trial end; a clinic still on trial (or whose trial lapsed) stays/returns to trial. */
  async extendTrial(actor: PlatformActor, clinicId: string, input: ExtendTrialInput) {
    await this.assertRole(actor, ["owner", "billing"])
    // End of that day in Istanbul.
    const endsAt = new Date(`${input.trialEndsAt}T23:59:59+03:00`)
    if (endsAt.getTime() <= Date.now()) throw badRequest("TRIAL_DATE_PAST")
    return this.db.tx(
      actor,
      async (tx) => {
        const [c] = await tx
          .update(clinics)
          .set({
            trialEndsAt: endsAt,
            // Suspended or cancelled clinics keep their status.
            status: sql`case when ${clinics.status} in ('trial', 'active') then 'trial' else ${clinics.status} end`,
          })
          .where(eq(clinics.id, clinicId))
          .returning({ id: clinics.id, status: clinics.status, trialEndsAt: clinics.trialEndsAt })
        if (!c) throw notFound()
        await this.audit.record(tx, actor, {
          action: "platform.trial_extend",
          clinicId,
          entityType: "clinic",
          entityId: clinicId,
          meta: { trialEndsAt: input.trialEndsAt },
        })
        return c
      },
      clinicId,
    )
  }

  /** Audit trail across clinics, newest first, keyset paged. Rows never hold PHI (K-008). */
  async auditLog(actor: PlatformActor, q: PlatformAuditQuery): Promise<PlatformAuditPage> {
    const where: SQL[] = [sql`a.occurred_at > now() - interval '400 days'`]
    if (q.clinicId) where.push(sql`a.clinic_id = ${q.clinicId}`)
    if (q.actorType) where.push(sql`a.actor_type = ${q.actorType}`)
    if (q.platformOnly)
      where.push(
        sql`(a.actor_type = 'platform' or a.action like 'support.%' or a.action like 'platform.%')`,
      )
    if (q.before) where.push(sql`a.id < ${q.before}`)
    const rows = await this.db.tx(
      actor,
      async (tx) =>
        (
          await tx.execute<PlatformAuditRow>(sql`
            select a.id::int as id, a.occurred_at as "occurredAt", a.clinic_id as "clinicId",
                   c.name as "clinicName", a.actor_type as "actorType",
                   case a.actor_type when 'user' then u.full_name
                                     when 'platform' then p.full_name end as "actorName",
                   a.action, a.entity_type as "entityType", a.meta
            from app.audit_log a
            left join app.clinics c on c.id = a.clinic_id
            left join app.users u on a.actor_type = 'user' and u.id = a.actor_id
            left join app.platform_admins p on a.actor_type = 'platform' and p.id = a.actor_id
            where ${sql.join(where, sql` and `)}
            order by a.id desc
            limit ${q.limit + 1}`)
        ).rows,
    )
    const more = rows.length > q.limit
    const items = more ? rows.slice(0, q.limit) : rows
    return { items, next: more ? items.at(-1)!.id : null }
  }

  /** Write actions on clinics need one of these platform roles. */
  async assertRole(actor: PlatformActor, roles: PlatformRole[]) {
    const [a] = await this.db.tx(actor, (tx) =>
      tx
        .select({ role: platformAdmins.role })
        .from(platformAdmins)
        .where(eq(platformAdmins.id, actor.adminId)),
    )
    if (!a || !roles.includes(a.role)) throw forbidden("PLATFORM_ROLE")
  }

  /** Runs in the clinic's context so the audit row (clinic_id set) passes RLS. */
  async setSuspended(actor: PlatformActor, clinicId: string, suspended: boolean, reason?: string) {
    await this.assertRole(actor, ["owner", "billing"])
    const result = await this.db.tx(
      actor,
      async (tx) => {
        const [c] = await tx
          .update(clinics)
          .set(
            suspended
              ? { status: "suspended", suspendedAt: new Date(), suspendedReason: reason }
              : {
                  // Back to trial if the trial has not ended yet.
                  status: sql`case when ${clinics.trialEndsAt} > now() then 'trial' else 'active' end`,
                  suspendedAt: null,
                  suspendedReason: null,
                },
          )
          .where(eq(clinics.id, clinicId))
          .returning({ id: clinics.id, status: clinics.status })
        if (!c) throw notFound()
        // clinic_id set so the clinic sees this in its own audit log.
        await this.audit.record(tx, actor, {
          action: suspended ? "platform.clinic_suspend" : "platform.clinic_unsuspend",
          clinicId,
          entityType: "clinic",
          entityId: clinicId,
          meta: reason ? { reason } : {},
        })
        return c
      },
      clinicId,
    )
    this.memberships.invalidateClinic(clinicId)
    return result
  }

  /** Grants this admin can currently use (clinic owners create them). */
  activeGrants(actor: PlatformActor) {
    return this.db.tx(actor, (tx) =>
      tx
        .select({
          id: supportAccessGrants.id,
          clinicId: supportAccessGrants.clinicId,
          clinicName: clinics.name,
          scope: supportAccessGrants.scope,
          reason: supportAccessGrants.reason,
          expiresAt: supportAccessGrants.expiresAt,
        })
        .from(supportAccessGrants)
        .innerJoin(clinics, eq(clinics.id, supportAccessGrants.clinicId))
        .where(
          and(
            isNull(supportAccessGrants.revokedAt),
            gt(supportAccessGrants.expiresAt, new Date()),
            or(
              isNull(supportAccessGrants.platformAdminId),
              eq(supportAccessGrants.platformAdminId, actor.adminId),
            ),
          ),
        ),
    )
  }

  /** API-side check before support access; RLS enforces the same rule again. */
  async assertGrant(actor: PlatformActor, clinicId: string): Promise<void> {
    const grants = await this.activeGrants(actor)
    if (!grants.some((g) => g.clinicId === clinicId)) throw forbidden("NO_SUPPORT_GRANT")
  }
}
