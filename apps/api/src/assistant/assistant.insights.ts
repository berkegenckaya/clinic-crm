import { Injectable } from "@nestjs/common"
import { hasPermission, type AssistantBriefing, type Permission } from "@clinic/contracts"
import type { ClinicScopedActor } from "../common/actor.js"
import { AppointmentsService } from "../appointments/appointments.service.js"
import { AnamnesisService } from "../clinical/anamnesis.service.js"
import { ClinicalService } from "../clinical/clinical.service.js"
import { FinanceService, today } from "../finance/finance.service.js"
import { PatientsService } from "../patients/patients.service.js"
import { addDays, dayStart, lira, localDay, localTime } from "./time.js"

const iso = (d: Date | string) => new Date(d).toISOString()

/**
 * The assistant's proactive side (K-028): the day's briefing on the dashboard
 * and the facts behind a patient summary. Each part needs the same permission
 * as the page that shows it in full.
 */
@Injectable()
export class AssistantInsights {
  constructor(
    private readonly patients: PatientsService,
    private readonly appointments: AppointmentsService,
    private readonly clinical: ClinicalService,
    private readonly finance: FinanceService,
    private readonly anamnesis: AnamnesisService,
  ) {}

  /** Today's appointments and, per patient, warnings, debt and waiting treatments. */
  async briefing(actor: ClinicScopedActor, timeZone: string): Promise<AssistantBriefing> {
    const can = (p: Permission) => hasPermission(actor.role, p)
    const day = today(timeZone)
    const rows = (
      await this.appointments.list(actor, {
        from: dayStart(day, timeZone).toISOString(),
        to: dayStart(addDays(day, 1), timeZone).toISOString(),
      })
    ).filter((a) => a.status !== "cancelled")
    const ids = [...new Set(rows.map((a) => a.patientId))]

    const [anamnesis, debtors, waiting] = await Promise.all([
      can("clinical.read") && ids.length ? this.anamnesis.currentMany(actor, ids) : null,
      can("finance.collect") && ids.length ? this.finance.debtors(actor) : null,
      can("clinical.read") && ids.length
        ? this.clinical.listItems(actor, { status: "planned", planStatus: "approved", limit: 500 })
        : null,
    ])
    const debt = new Map(debtors?.map((d) => [d.patient.id, d]))
    const waitingBy = new Map<string, number>()
    for (const i of waiting ?? [])
      waitingBy.set(i.patient.id, (waitingBy.get(i.patient.id) ?? 0) + 1)

    return {
      day,
      counts: {
        total: rows.length,
        done: rows.filter((a) => a.status === "completed").length,
        noShow: rows.filter((a) => a.status === "no_show").length,
        waiting: rows.filter((a) => a.status === "scheduled" || a.status === "arrived").length,
      },
      appointments: rows.map((a) => ({
        id: a.id,
        version: a.version,
        startsAt: iso(a.startsAt),
        endsAt: iso(a.endsAt),
        status: a.status,
        title: a.title,
        doctorName: a.doctorName,
        patient: { id: a.patientId, ...a.patient, animal: a.animal, owner: a.owner },
        ...(anamnesis ? { anamnesis: anamnesis.get(a.patientId) ?? null } : {}),
        ...(debtors
          ? {
              balance: debt.get(a.patientId)?.balance ?? 0,
              overdue: debt.get(a.patientId)?.overdue ?? null,
            }
          : {}),
        ...(waiting ? { waitingItems: waitingBy.get(a.patientId) ?? 0 } : {}),
      })),
    }
  }

  /**
   * What the model may know to summarise a patient: visits, treatments by
   * name and tooth, account totals. No name, contact or medical history.
   */
  async patientFacts(actor: ClinicScopedActor, patientId: string, timeZone: string) {
    const can = (p: Permission) => hasPermission(actor.role, p)
    // Existence and access check; also records patient.view.
    await this.patients.get(actor, patientId)
    const day = today(timeZone)
    const now = Date.now()
    const facts: Record<string, unknown> = { today: day }

    if (can("appointments.read")) {
      const rows = await this.appointments.list(actor, {
        patientId,
        from: dayStart(addDays(day, -730), timeZone).toISOString(),
        to: dayStart(addDays(day, 366), timeZone).toISOString(),
      })
      const past = rows.filter((a) => new Date(a.startsAt).getTime() < now)
      const done = past.filter((a) => a.status === "completed")
      const next = rows.find(
        (a) =>
          (a.status === "scheduled" || a.status === "arrived") &&
          new Date(a.startsAt).getTime() >= now,
      )
      const yearAgo = now - 365 * 86_400_000
      facts.visits = {
        completedLast2Years: done.length,
        lastVisit: done.at(-1) ? localDay(done.at(-1)!.startsAt, timeZone) : null,
        noShowsLastYear: past.filter(
          (a) => a.status === "no_show" && new Date(a.startsAt).getTime() >= yearAgo,
        ).length,
        nextAppointment: next
          ? {
              day: localDay(next.startsAt, timeZone),
              time: localTime(next.startsAt, timeZone),
              title: next.title,
            }
          : null,
      }
    }

    if (can("clinical.read")) {
      const plans = await this.clinical.listPlans(actor, patientId)
      const items = plans.flatMap((p) => p.items.map((i) => ({ ...i, planStatus: p.status })))
      const line = (i: (typeof items)[number]) => ({ treatment: i.name, tooth: i.tooth })
      facts.treatments = {
        done: items
          .filter((i) => i.status === "done" && i.doneAt)
          .sort((a, b) => iso(b.doneAt!).localeCompare(iso(a.doneAt!)))
          .slice(0, 15)
          .map((i) => ({ ...line(i), day: localDay(i.doneAt!, timeZone) })),
        waitingInApprovedPlan: items
          .filter((i) => i.status === "planned" && i.planStatus === "approved")
          .map(line),
        proposedNotApproved: items
          .filter((i) => i.status === "planned" && i.planStatus === "draft")
          .map(line),
      }
    }

    if (can("finance.collect")) {
      const account = await this.finance.account(actor, patientId)
      const open = account.installmentPlan?.installments.filter((i) => i.status !== "paid") ?? []
      const overdue = open.filter((i) => i.status === "overdue")
      facts.account = {
        treatmentsCharged: lira(account.summary.charged),
        paid: lira(account.summary.received - account.summary.refunded),
        balance: lira(account.summary.balance),
        owes: account.summary.balance > 0,
        overdueInstallments: overdue.length,
        overdueAmount: lira(overdue.reduce((s, i) => s + i.amount - i.paid, 0)),
        nextInstallment: open[0]
          ? { dueDate: open[0].dueDate, amount: lira(open[0].amount - open[0].paid) }
          : null,
      }
    }
    return facts
  }
}
