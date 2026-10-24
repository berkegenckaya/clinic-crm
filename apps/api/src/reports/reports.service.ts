import { Injectable } from "@nestjs/common"
import { sql, type SQL } from "drizzle-orm"
import type {
  ReportAppointments,
  ReportDoctor,
  ReportKpis,
  ReportOverview,
  ReportPatients,
  ReportPeriodInput,
  ReportTreatments,
} from "@clinic/contracts"
import type { ClinicScopedActor } from "../common/actor.js"
import { DbService, type Tx } from "../db/db.service.js"

/** Members whose work is reported per doctor (same as the treating roles, K-020). */
const TREATING_ROLES = ["owner", "admin", "doctor"]
/** Up to this many days the series is daily, beyond it monthly. */
const DAILY_MAX_DAYS = 62

type Period = { from: Date; to: Date; tz: string }
type WorkingHours = Partial<Record<string, { open: string; close: string }[]>>

const num = (v: unknown) => Number(v ?? 0)
const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number) as [number, number]
  return h * 60 + m
}

/** Days from `fromDay` (inclusive) to `toDay` (exclusive), YYYY-MM-DD. */
export function eachDay(fromDay: string, toDay: string): string[] {
  const out: string[] = []
  const d = new Date(`${fromDay}T00:00:00Z`)
  const end = new Date(`${toDay}T00:00:00Z`)
  while (d < end && out.length < 4000) {
    out.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

/** Minutes a branch is open on the given days, from its weekly hours. */
export function openMinutes(hours: WorkingHours, days: string[]): number {
  const perWeekday = new Map<number, number>()
  for (let w = 1; w <= 7; w++)
    perWeekday.set(
      w,
      (hours[String(w)] ?? []).reduce(
        (s, r) => s + Math.max(0, minutes(r.close) - minutes(r.open)),
        0,
      ),
    )
  return days.reduce((s, day) => {
    const js = new Date(`${day}T00:00:00Z`).getUTCDay()
    return s + (perWeekday.get(js === 0 ? 7 : js) ?? 0)
  }, 0)
}

/**
 * Clinic reports (K-030): read-only aggregates over appointments, treatments,
 * payments, expenses and patients. Only counts and sums leave this service —
 * no patient is named — so the AI assistant may pass them to the model.
 */
@Injectable()
export class ReportsService {
  constructor(private readonly db: DbService) {}

  overview(actor: ClinicScopedActor, input: ReportPeriodInput): Promise<ReportOverview> {
    return this.db.tx(actor, async (tx) => {
      const p = await this.period(tx, actor, input)
      const span = p.to.getTime() - p.from.getTime()
      const prev = { ...p, from: new Date(p.from.getTime() - span), to: p.from }
      const bucket = span <= DAILY_MAX_DAYS * 86_400_000 ? "day" : "month"
      // One connection per transaction: run the queries one after another.
      const current = await this.kpis(tx, p)
      const previous = await this.kpis(tx, prev)
      const series = await this.series(tx, p, bucket)
      return { bucket, current, previous, series }
    })
  }

  doctors(
    actor: ClinicScopedActor,
    input: ReportPeriodInput,
    onlyMembershipId?: string,
  ): Promise<ReportDoctor[]> {
    return this.db.tx(actor, async (tx) => {
      const p = await this.period(tx, actor, input)
      const done = await tx.execute<{
        id: string
        done: number
        charged: string
        patients: number
      }>(sql`
        select coalesce(tp.doctor_id, i.done_by) as id, count(*)::int as done,
               sum(i.price - i.discount) as charged, count(distinct tp.patient_id)::int as patients
        from app.treatment_plan_items i
        join app.treatment_plans tp on tp.clinic_id = i.clinic_id and tp.id = i.plan_id
        where i.status = 'done' and i.done_at >= ${p.from} and i.done_at < ${p.to}
        group by 1`)
      const visits = await tx.execute<{
        id: string
        total: number
        completed: number
        no_show: number
      }>(sql`
        select doctor_id as id, count(*) filter (where status <> 'cancelled')::int as total,
               count(*) filter (where status = 'completed')::int as completed,
               count(*) filter (where status = 'no_show')::int as no_show
        from app.appointments
        where doctor_id is not null and starts_at >= ${p.from} and starts_at < ${p.to}
        group by 1`)
      const plans = await tx.execute<{
        id: string
        proposed: number
        proposed_value: string
        accepted: number
        accepted_value: string
      }>(sql`${this.planValues(p)}
        select doctor_id as id, count(*)::int as proposed, sum(value) as proposed_value,
               count(*) filter (where status = 'approved')::int as accepted,
               coalesce(sum(value) filter (where status = 'approved'), 0) as accepted_value
        from plans where doctor_id is not null group by 1`)
      const collected = await tx.execute<{ id: string; total: string }>(sql`
        select tp.doctor_id as id,
               sum(case when pay.kind = 'refund' then -pay.amount else pay.amount end) as total
        from app.payments pay
        join app.treatment_plans tp on tp.clinic_id = pay.clinic_id and tp.id = pay.plan_id
        where pay.cancelled_at is null and pay.paid_at >= ${p.from} and pay.paid_at < ${p.to}
          and tp.doctor_id is not null
        group by 1`)
      const people = await tx.execute<{
        id: string
        full_name: string
        role: string
        is_active: boolean
      }>(sql`
        select m.id, u.full_name, m.role, m.is_active
        from app.memberships m join app.users u on u.id = m.user_id`)

      const by = <T extends { id: string }>(rows: T[]) => new Map(rows.map((r) => [r.id, r]))
      const d = by(done.rows)
      const v = by(visits.rows)
      const pl = by(plans.rows)
      const c = by(collected.rows)
      return people.rows
        .filter((m) => (onlyMembershipId ? m.id === onlyMembershipId : true))
        .filter(
          (m) =>
            m.id === onlyMembershipId ||
            d.has(m.id) ||
            v.has(m.id) ||
            pl.has(m.id) ||
            (m.is_active && TREATING_ROLES.includes(m.role)),
        )
        .map((m) => ({
          membershipId: m.id,
          fullName: m.full_name,
          role: m.role,
          isActive: m.is_active,
          doneCount: d.get(m.id)?.done ?? 0,
          charged: num(d.get(m.id)?.charged),
          treatedPatients: d.get(m.id)?.patients ?? 0,
          appointments: v.get(m.id)?.total ?? 0,
          completed: v.get(m.id)?.completed ?? 0,
          noShow: v.get(m.id)?.no_show ?? 0,
          proposedCount: pl.get(m.id)?.proposed ?? 0,
          proposedValue: num(pl.get(m.id)?.proposed_value),
          acceptedCount: pl.get(m.id)?.accepted ?? 0,
          acceptedValue: num(pl.get(m.id)?.accepted_value),
          collectedOnPlans: num(c.get(m.id)?.total),
        }))
        .sort((a, b) => b.charged - a.charged || a.fullName.localeCompare(b.fullName, "tr"))
    })
  }

  treatments(actor: ClinicScopedActor, input: ReportPeriodInput): Promise<ReportTreatments> {
    return this.db.tx(actor, async (tx) => {
      const p = await this.period(tx, actor, input)
      const top = await tx.execute<{
        name: string
        category: string | null
        count: number
        charged: string
        discount: string
      }>(sql`
        select i.name, min(c.category) as category, count(*)::int as count,
               sum(i.price - i.discount) as charged, sum(i.discount) as discount
        from app.treatment_plan_items i
        left join app.treatment_catalog c on c.clinic_id = i.clinic_id and c.id = i.catalog_id
        where i.status = 'done' and i.done_at >= ${p.from} and i.done_at < ${p.to}
        group by i.name
        order by charged desc, count desc, i.name`)
      const plans = await tx.execute<{ status: string; count: number; value: string }>(sql`
        ${this.planValues(p)}
        select status, count(*)::int as count, sum(value) as value from plans group by status`)
      const pending = await tx.execute<{ count: number; value: string; patients: number }>(sql`
        select count(*)::int as count, coalesce(sum(i.price - i.discount), 0) as value,
               count(distinct tp.patient_id)::int as patients
        from app.treatment_plan_items i
        join app.treatment_plans tp on tp.clinic_id = i.clinic_id and tp.id = i.plan_id
        join app.patients pt on pt.clinic_id = tp.clinic_id and pt.id = tp.patient_id
        where tp.status = 'approved' and i.status = 'planned' and pt.deleted_at is null`)

      const rows = top.rows.map((r) => ({
        name: r.name,
        category: r.category,
        count: r.count,
        charged: num(r.charged),
        discount: num(r.discount),
      }))
      const cats = new Map<string | null, { count: number; charged: number }>()
      for (const r of rows) {
        const c = cats.get(r.category) ?? { count: 0, charged: 0 }
        cats.set(r.category, { count: c.count + r.count, charged: c.charged + r.charged })
      }
      const pend = pending.rows[0]!
      return {
        top: rows,
        byCategory: [...cats]
          .map(([category, c]) => ({ category, ...c }))
          .sort((a, b) => b.charged - a.charged),
        plans: plans.rows.map((r) => ({
          status: r.status as ReportTreatments["plans"][number]["status"],
          count: r.count,
          value: num(r.value),
        })),
        pending: { count: pend.count, value: num(pend.value), patients: pend.patients },
      }
    })
  }

  appointments(actor: ClinicScopedActor, input: ReportPeriodInput): Promise<ReportAppointments> {
    return this.db.tx(actor, async (tx) => {
      const p = await this.period(tx, actor, input)
      const inPeriod = sql`a.starts_at >= ${p.from} and a.starts_at < ${p.to}`
      const status = await tx.execute<{ status: string; count: number }>(sql`
        select status, count(*)::int as count from app.appointments a
        where ${inPeriod} group by status`)
      const heat = await tx.execute<{ weekday: number; hour: number; count: number }>(sql`
        select extract(isodow from a.starts_at at time zone ${p.tz}::text)::int as weekday,
               extract(hour from a.starts_at at time zone ${p.tz}::text)::int as hour,
               count(*)::int as count
        from app.appointments a
        where ${inPeriod} and a.status <> 'cancelled'
        group by 1, 2 order by 1, 2`)
      const units = await tx.execute<{
        unit_id: string
        unit_name: string
        branch_name: string
        working_hours: WorkingHours
        count: number
        booked: number
      }>(sql`
        select u.id as unit_id, u.name as unit_name, b.name as branch_name, b.working_hours,
               count(a.id)::int as count,
               coalesce(sum(extract(epoch from a.ends_at - a.starts_at) / 60), 0)::int as booked
        from app.units u
        join app.branches b on b.clinic_id = u.clinic_id and b.id = u.branch_id
        left join app.appointments a
          on a.clinic_id = u.clinic_id and a.unit_id = u.id and a.status <> 'cancelled'
         and ${inPeriod}
        where (u.is_active and b.is_active) or a.id is not null
        group by u.id, u.name, b.name, b.working_hours
        order by b.name, u.name`)
      const lead = await tx.execute<{ days: number | null }>(sql`
        select round(avg(extract(epoch from a.starts_at - a.created_at) / 86400)::numeric, 1)::float as days
        from app.appointments a
        where ${inPeriod} and a.status <> 'cancelled' and a.starts_at > a.created_at`)
      const days = await this.days(tx, p)
      return {
        byStatus: status.rows.map((r) => ({
          status: r.status as ReportAppointments["byStatus"][number]["status"],
          count: r.count,
        })),
        heatmap: heat.rows,
        units: units.rows.map((u) => ({
          unitId: u.unit_id,
          unitName: u.unit_name,
          branchName: u.branch_name,
          count: u.count,
          bookedMinutes: u.booked,
          openMinutes: openMinutes(u.working_hours ?? {}, days),
        })),
        avgLeadDays: lead.rows[0]?.days ?? null,
      }
    })
  }

  patients(actor: ClinicScopedActor, input: ReportPeriodInput): Promise<ReportPatients> {
    return this.db.tx(actor, async (tx) => {
      const p = await this.period(tx, actor, input)
      const fresh = sql`(select * from app.patients
        where deleted_at is null and created_at >= ${p.from} and created_at < ${p.to}) np`
      const group = async (col: SQL) =>
        (
          await tx.execute<{ key: string | null; count: number }>(sql`
            select ${col} as key, count(*)::int as count from ${fresh}
            group by 1 order by count desc`)
        ).rows
      const age = sql`case
        when np.birth_date is null then null
        when age((${p.to}::timestamptz at time zone ${p.tz}::text)::date, np.birth_date) < interval '18 years' then '0-17'
        when age((${p.to}::timestamptz at time zone ${p.tz}::text)::date, np.birth_date) < interval '30 years' then '18-29'
        when age((${p.to}::timestamptz at time zone ${p.tz}::text)::date, np.birth_date) < interval '45 years' then '30-44'
        when age((${p.to}::timestamptz at time zone ${p.tz}::text)::date, np.birth_date) < interval '65 years' then '45-64'
        else '65+' end`
      const bySource = await group(sql`np.source`)
      const byGender = await group(sql`np.gender`)
      const byAge = await group(age)
      const active = await tx.execute<{ active: number; active_new: number }>(sql`
        with seen as (
          select a.patient_id from app.appointments a
          where a.status in ('scheduled', 'arrived', 'completed')
            and a.starts_at >= ${p.from} and a.starts_at < ${p.to} and a.starts_at <= now()
          union
          select tp.patient_id from app.treatment_plan_items i
          join app.treatment_plans tp on tp.clinic_id = i.clinic_id and tp.id = i.plan_id
          where i.status = 'done' and i.done_at >= ${p.from} and i.done_at < ${p.to})
        select count(*)::int as active,
               count(*) filter (where pt.created_at >= ${p.from})::int as active_new
        from seen join app.patients pt on pt.id = seen.patient_id and pt.deleted_at is null`)
      return {
        newPatients: bySource.reduce((s, r) => s + r.count, 0),
        active: active.rows[0]!.active,
        activeNew: active.rows[0]!.active_new,
        bySource: bySource.map((r) => ({ source: r.key, count: r.count })),
        byGender: byGender.map((r) => ({ gender: r.key, count: r.count })),
        byAge: byAge.map((r) => ({ group: r.key, count: r.count })),
      }
    })
  }

  // --- helpers ----------------------------------------------------------------

  private async period(tx: Tx, actor: ClinicScopedActor, input: ReportPeriodInput) {
    const r = await tx.execute<{ timezone: string }>(
      sql`select timezone from app.clinics where id = ${actor.clinicId}`,
    )
    return { from: new Date(input.from), to: new Date(input.to), tz: r.rows[0]!.timezone }
  }

  /** Local calendar days the period covers. */
  private async days(tx: Tx, p: Period) {
    const r = await tx.execute<{ from_day: string; to_day: string }>(sql`
      select to_char(${p.from}::timestamptz at time zone ${p.tz}::text, 'YYYY-MM-DD') as from_day,
             to_char(${p.to}::timestamptz at time zone ${p.tz}::text - interval '1 microsecond' + interval '1 day',
                     'YYYY-MM-DD') as to_day`)
    return eachDay(r.rows[0]!.from_day, r.rows[0]!.to_day)
  }

  /** CTE `plans`: plans written in the period with the net value of their live lines. */
  private planValues(p: Period) {
    return sql`with plans as (
      select tp.id, tp.status, tp.doctor_id,
             coalesce(sum(i.price - i.discount) filter (where i.status <> 'cancelled'), 0) as value
      from app.treatment_plans tp
      join app.patients pt on pt.clinic_id = tp.clinic_id and pt.id = tp.patient_id
      left join app.treatment_plan_items i on i.clinic_id = tp.clinic_id and i.plan_id = tp.id
      where pt.deleted_at is null and tp.created_at >= ${p.from} and tp.created_at < ${p.to}
      group by tp.id, tp.status, tp.doctor_id)`
  }

  private async kpis(tx: Tx, p: Period): Promise<ReportKpis> {
    const r = await tx.execute<Record<string, string | number>>(sql`
      ${this.planValues(p)}
      select
        (select coalesce(sum(i.price - i.discount), 0) from app.treatment_plan_items i
          where i.status = 'done' and i.done_at >= ${p.from} and i.done_at < ${p.to}) as charged,
        (select count(*)::int from app.treatment_plan_items i
          where i.status = 'done' and i.done_at >= ${p.from} and i.done_at < ${p.to}) as done_count,
        (select count(distinct tp.patient_id)::int from app.treatment_plan_items i
          join app.treatment_plans tp on tp.clinic_id = i.clinic_id and tp.id = i.plan_id
          where i.status = 'done' and i.done_at >= ${p.from} and i.done_at < ${p.to}) as treated,
        (select coalesce(sum(case when kind = 'refund' then -amount else amount end), 0)
          from app.payments where cancelled_at is null
           and paid_at >= ${p.from} and paid_at < ${p.to}) as collected,
        (select coalesce(sum(amount), 0) from app.expenses
          where spent_on >= (${p.from}::timestamptz at time zone ${p.tz}::text)::date
            and spent_on < (${p.to}::timestamptz at time zone ${p.tz}::text)::date) as expenses,
        (select count(*)::int from app.patients where deleted_at is null
          and created_at >= ${p.from} and created_at < ${p.to}) as new_patients,
        (select count(*) filter (where status <> 'cancelled')::int from app.appointments
          where starts_at >= ${p.from} and starts_at < ${p.to}) as appointments,
        (select count(*) filter (where status = 'completed')::int from app.appointments
          where starts_at >= ${p.from} and starts_at < ${p.to}) as completed,
        (select count(*) filter (where status = 'no_show')::int from app.appointments
          where starts_at >= ${p.from} and starts_at < ${p.to}) as no_show,
        (select count(*) filter (where status = 'cancelled')::int from app.appointments
          where starts_at >= ${p.from} and starts_at < ${p.to}) as cancelled,
        (select count(*)::int from plans) as proposed_count,
        (select coalesce(sum(value), 0) from plans) as proposed_value,
        (select count(*)::int from plans where status = 'approved') as accepted_count,
        (select coalesce(sum(value), 0) from plans where status = 'approved') as accepted_value`)
    const k = r.rows[0]!
    return {
      charged: num(k.charged),
      doneCount: num(k.done_count),
      treatedPatients: num(k.treated),
      collected: num(k.collected),
      expenses: num(k.expenses),
      newPatients: num(k.new_patients),
      appointments: num(k.appointments),
      completed: num(k.completed),
      noShow: num(k.no_show),
      cancelled: num(k.cancelled),
      proposedCount: num(k.proposed_count),
      proposedValue: num(k.proposed_value),
      acceptedCount: num(k.accepted_count),
      acceptedValue: num(k.accepted_value),
    }
  }

  private async series(tx: Tx, p: Period, bucket: "day" | "month") {
    const fmt = bucket === "day" ? "YYYY-MM-DD" : "YYYY-MM"
    const key = (col: SQL) =>
      sql`to_char(date_trunc(${bucket}::text, ${col} at time zone ${p.tz}::text), ${fmt})`
    const r = await tx.execute<{
      key: string
      charged: string
      collected: string
      expenses: string
      new_patients: number
      appointments: number
    }>(sql`
      with keys as (
        select to_char(g, ${fmt}) as key from generate_series(
          date_trunc(${bucket}::text, ${p.from}::timestamptz at time zone ${p.tz}::text),
          ${p.to}::timestamptz at time zone ${p.tz}::text - interval '1 microsecond',
          ('1 ' || ${bucket}::text)::interval) g),
      charged as (
        select ${key(sql`done_at`)} as key, sum(price - discount) as v
        from app.treatment_plan_items
        where status = 'done' and done_at >= ${p.from} and done_at < ${p.to} group by 1),
      collected as (
        select ${key(sql`paid_at`)} as key,
               sum(case when kind = 'refund' then -amount else amount end) as v
        from app.payments
        where cancelled_at is null and paid_at >= ${p.from} and paid_at < ${p.to} group by 1),
      spent as (
        select to_char(date_trunc(${bucket}::text, spent_on::timestamp), ${fmt}) as key, sum(amount) as v
        from app.expenses
        where spent_on >= (${p.from}::timestamptz at time zone ${p.tz}::text)::date
          and spent_on < (${p.to}::timestamptz at time zone ${p.tz}::text)::date group by 1),
      fresh as (
        select ${key(sql`created_at`)} as key, count(*)::int as v from app.patients
        where deleted_at is null and created_at >= ${p.from} and created_at < ${p.to} group by 1),
      visits as (
        select ${key(sql`starts_at`)} as key, count(*)::int as v from app.appointments
        where status <> 'cancelled' and starts_at >= ${p.from} and starts_at < ${p.to} group by 1)
      select keys.key, coalesce(charged.v, 0) as charged, coalesce(collected.v, 0) as collected,
             coalesce(spent.v, 0) as expenses, coalesce(fresh.v, 0) as new_patients,
             coalesce(visits.v, 0) as appointments
      from keys
      left join charged using (key) left join collected using (key) left join spent using (key)
      left join fresh using (key) left join visits using (key)
      order by keys.key`)
    return r.rows.map((s) => ({
      key: s.key,
      charged: num(s.charged),
      collected: num(s.collected),
      expenses: num(s.expenses),
      newPatients: num(s.new_patients),
      appointments: num(s.appointments),
    }))
  }
}
