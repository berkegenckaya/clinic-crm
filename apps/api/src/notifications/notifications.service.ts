import { Injectable } from "@nestjs/common"
import { and, eq, inArray, sql } from "drizzle-orm"
import {
  hasPermission,
  type MarkNotificationsInput,
  type NotificationKind,
} from "@clinic/contracts"
import { clinics, notificationStates } from "@clinic/db"
import type { ClinicScopedActor } from "../common/actor.js"
import { DbService, type Tx } from "../db/db.service.js"
import { FinanceService, today } from "../finance/finance.service.js"
import { InventoryService } from "../inventory/inventory.service.js"

type Patient = {
  id: string
  fileNo: number
  firstName: string
  lastName: string
  phoneE164: string | null
}

export type Notification = {
  key: string
  kind: NotificationKind
  severity: "high" | "normal" | "info"
  /** Sort time: due date, appointment time, approval date … */
  at: string
  patient: Patient | null
  data: Record<string, unknown>
}

/** An instalment is "due" from this many days before its date. */
const DUE_SOON_DAYS = 3
/** An approved plan with nothing done for this long needs a recall. */
const WAITING_DAYS = 30
/** Missed appointments are listed for a week. */
const NO_SHOW_DAYS = 7

const SEVERITY_ORDER = { high: 0, normal: 1, info: 2 }

const addDays = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/**
 * In-app notifications (K-025). Nothing is stored about the notification
 * itself: each request computes what currently needs attention from the
 * data the member may see, so a paid instalment or a booked recall drops off
 * by itself. Only the member's read / snooze marks are kept.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly db: DbService,
    private readonly finance: FinanceService,
    private readonly inventory: InventoryService,
  ) {}

  list(actor: ClinicScopedActor) {
    return this.db.tx(actor, async (tx) => {
      const [clinic] = await tx
        .select({ timezone: clinics.timezone })
        .from(clinics)
        .where(eq(clinics.id, actor.clinicId))
      const tz = clinic?.timezone ?? "Europe/Istanbul"
      const can = (p: Parameters<typeof hasPermission>[1]) => hasPermission(actor.role, p)
      // Doctors are reminded about their own patients and calendar only.
      const own = actor.role === "doctor" ? actor.membershipId : null

      const items: Notification[] = [
        ...(can("finance.collect") ? await this.installments(tx, tz) : []),
        ...(can("appointments.read") ? await this.appointments(tx, tz, own) : []),
        ...(can("clinical.read") ? await this.waiting(tx, own) : []),
        ...(can("inventory.write") ? await this.stock(tx, actor) : []),
      ]

      const states = items.length
        ? await tx
            .select()
            .from(notificationStates)
            .where(
              and(
                eq(notificationStates.membershipId, actor.membershipId),
                inArray(
                  notificationStates.key,
                  items.map((i) => i.key),
                ),
              ),
            )
        : []
      const byKey = new Map(states.map((s) => [s.key, s]))
      const now = Date.now()
      const out = items
        .map((i) => {
          const s = byKey.get(i.key)
          const snoozed = !!s?.snoozedUntil && s.snoozedUntil.getTime() > now
          return {
            ...i,
            state: snoozed
              ? ("snoozed" as const)
              : s?.readAt
                ? ("read" as const)
                : ("new" as const),
            snoozedUntil: snoozed ? s!.snoozedUntil!.toISOString() : null,
          }
        })
        .sort(
          (a, b) =>
            SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || b.at.localeCompare(a.at),
        )
      return { unread: out.filter((i) => i.state === "new").length, items: out }
    })
  }

  /**
   * Materials at or under their minimum (K-031). The key carries the whole
   * units left, so a read warning comes back as the stock keeps falling.
   */
  private async stock(tx: Tx, actor: ClinicScopedActor): Promise<Notification[]> {
    return (await this.inventory.lowIn(tx, actor)).map((i) => ({
      key: `stock.low:${i.id}:${Math.floor(i.stock)}`,
      kind: "stock_low" as const,
      severity: i.stock <= 0 ? ("high" as const) : ("normal" as const),
      at: i.lastMovementAt ?? new Date().toISOString(),
      patient: null,
      data: { itemId: i.id, name: i.name, stock: i.stock, minStock: i.minStock, unit: i.unit },
    }))
  }

  mark(actor: ClinicScopedActor, input: MarkNotificationsInput) {
    return this.db.tx(actor, async (tx) => {
      const now = new Date()
      const set =
        input.action === "read"
          ? { readAt: now, snoozedUntil: null }
          : input.action === "unread"
            ? { readAt: null, snoozedUntil: null }
            : { snoozedUntil: new Date(input.until) }
      await tx
        .insert(notificationStates)
        .values(
          [...new Set(input.keys)].map((key) => ({
            clinicId: actor.clinicId,
            membershipId: actor.membershipId,
            key,
            readAt: "readAt" in set ? set.readAt : null,
            snoozedUntil: set.snoozedUntil,
          })),
        )
        .onConflictDoUpdate({
          target: [notificationStates.membershipId, notificationStates.key],
          set,
        })
    })
  }

  // --- sources --------------------------------------------------------------

  private async installments(tx: Tx, tz: string): Promise<Notification[]> {
    const on = today(tz)
    const soon = addDays(on, DUE_SOON_DAYS)
    return (await this.finance.schedules(tx, on)).flatMap((s) =>
      s.installments.flatMap((i): Notification[] => {
        const left = i.amount - i.paid
        if (i.status === "paid") return []
        const data = { dueDate: i.dueDate, seq: i.seq, count: s.installments.length, left }
        if (i.status === "overdue")
          return [
            {
              key: `inst.overdue:${i.id}`,
              kind: "installment_overdue",
              severity: "high",
              at: `${i.dueDate}T00:00:00Z`,
              patient: s.patient,
              data,
            },
          ]
        if (i.dueDate > soon) return []
        return [
          {
            key: `inst.due:${i.id}`,
            kind: "installment_due",
            severity: "normal",
            at: `${i.dueDate}T00:00:00Z`,
            patient: s.patient,
            data,
          },
        ]
      }),
    )
  }

  private async appointments(tx: Tx, tz: string, own: string | null): Promise<Notification[]> {
    const mine = own ? sql`and a.doctor_id = ${own}` : sql``
    const day = sql`(a.starts_at at time zone ${tz})::date`
    const localToday = sql`(now() at time zone ${tz})::date`
    const counts = await tx.execute<{ day: string; count: number; first: Date | string }>(sql`
      select ${day}::text as day, count(*)::int as count, min(a.starts_at) as first
      from app.appointments a
      where a.status in ('scheduled', 'arrived') and ${day} between ${localToday} and ${localToday} + 1 ${mine}
      group by 1
    `)
    const on = today(tz)
    const out: Notification[] = counts.rows.map((r) => {
      const isToday = r.day === on
      return {
        key: `appt.${isToday ? "today" : "tomorrow"}:${r.day}`,
        kind: isToday ? "appointments_today" : "appointments_tomorrow",
        severity: "info",
        at: `${r.day}T00:00:00Z`,
        patient: null,
        data: { date: r.day, count: r.count, first: new Date(r.first).toISOString() },
      }
    })

    // Missed visits without a new booking: call and reschedule.
    const missed = await tx.execute<{
      id: string
      starts_at: Date | string
      patient_id: string
      file_no: number
      first_name: string
      last_name: string
      phone_e164: string | null
    }>(sql`
      select a.id, a.starts_at, p.id as patient_id, p.file_no, p.first_name, p.last_name, p.phone_e164
      from app.appointments a
      join app.patients p on p.clinic_id = a.clinic_id and p.id = a.patient_id
      where a.status = 'no_show' and p.deleted_at is null
        and a.starts_at > now() - make_interval(days => ${NO_SHOW_DAYS}) ${mine}
        and not exists (
          select 1 from app.appointments f
          where f.clinic_id = a.clinic_id and f.patient_id = a.patient_id
            and f.status in ('scheduled', 'arrived') and f.starts_at > now())
    `)
    for (const r of missed.rows) {
      const at = new Date(r.starts_at).toISOString()
      out.push({
        key: `appt.noshow:${r.id}`,
        kind: "appointment_no_show",
        severity: "normal",
        at,
        patient: {
          id: r.patient_id,
          fileNo: r.file_no,
          firstName: r.first_name,
          lastName: r.last_name,
          phoneE164: r.phone_e164,
        },
        data: { startsAt: at },
      })
    }
    return out
  }

  /** Approved plans with planned work, untouched for a month and no visit booked. */
  private async waiting(tx: Tx, own: string | null): Promise<Notification[]> {
    const mine = own ? sql`and tp.doctor_id = ${own}` : sql``
    const res = await tx.execute<{
      plan_id: string
      plan_name: string
      approved_at: Date | string
      last_done: Date | string | null
      count: number
      total: string
      patient_id: string
      file_no: number
      first_name: string
      last_name: string
      phone_e164: string | null
    }>(sql`
      select tp.id as plan_id, tp.name as plan_name, tp.approved_at,
             (select max(d.done_at) from app.treatment_plan_items d
               where d.plan_id = tp.id and d.status = 'done') as last_done,
             count(i.id)::int as count, sum(i.price - i.discount) as total,
             p.id as patient_id, p.file_no, p.first_name, p.last_name, p.phone_e164
      from app.treatment_plans tp
      join app.treatment_plan_items i
        on i.clinic_id = tp.clinic_id and i.plan_id = tp.id and i.status = 'planned'
      join app.patients p on p.clinic_id = tp.clinic_id and p.id = tp.patient_id
      where tp.status = 'approved' and p.deleted_at is null ${mine}
        and greatest(tp.approved_at, (select max(d.done_at) from app.treatment_plan_items d
                                       where d.plan_id = tp.id and d.status = 'done'))
            < now() - make_interval(days => ${WAITING_DAYS})
        and not exists (
          select 1 from app.appointments f
          where f.clinic_id = tp.clinic_id and f.patient_id = tp.patient_id
            and f.status in ('scheduled', 'arrived') and f.starts_at > now())
      group by tp.id, p.id
    `)
    return res.rows.map((r) => {
      const since = new Date(r.last_done ?? r.approved_at).toISOString()
      return {
        key: `plan.waiting:${r.plan_id}:${since.slice(0, 10)}`,
        kind: "treatment_waiting",
        severity: "normal",
        at: since,
        patient: {
          id: r.patient_id,
          fileNo: r.file_no,
          firstName: r.first_name,
          lastName: r.last_name,
          phoneE164: r.phone_e164,
        },
        data: { planName: r.plan_name, count: r.count, total: Number(r.total), since },
      }
    })
  }
}
