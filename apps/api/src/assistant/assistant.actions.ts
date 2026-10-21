import { HttpException, Injectable } from "@nestjs/common"
import { tool, type Tool } from "ai"
import {
  ASSISTANT_ACTION_NAMES,
  DENTAL_ONLY_ACTIONS,
  ASSISTANT_ACTIONS,
  STEP_REF,
  anamnesisSchema,
  assistantActionsSchema,
  hasPermission,
  paymentSchema,
  type AnamnesisData,
  type AssistantActionName,
  type AssistantActionStep,
  type AssistantActionsInput,
  type AssistantActionsResult,
  type AssistantStepResult,
} from "@clinic/contracts"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest } from "../common/errors.js"
import { AppointmentsService } from "../appointments/appointments.service.js"
import { AnamnesisService } from "../clinical/anamnesis.service.js"
import { ClinicalService } from "../clinical/clinical.service.js"
import { FinanceService } from "../finance/finance.service.js"
import { InventoryService } from "../inventory/inventory.service.js"
import { NotificationsService } from "../notifications/notifications.service.js"
import { PatientsService } from "../patients/patients.service.js"
import { dayStart, localDay, localTime } from "./time.js"

type Done = Omit<AssistantStepResult, "id" | "action" | "status">
type Input<K extends AssistantActionName> = Extract<AssistantActionStep, { action: K }>["input"]
type Handlers = {
  [K in AssistantActionName]: (actor: ClinicScopedActor, input: Input<K>) => Promise<Done>
}

const kurus = (lira: number) => Math.round(lira * 100)
const iso = (d: Date | string) => new Date(d).toISOString()
/** Snoozed notifications come back at this hour of the chosen day. */
const SNOOZE_HOUR = 8

/** Error code of a failed step: the API's `{ code }`, else a generic one. */
export function errorCode(e: unknown): string {
  if (e instanceof HttpException) {
    const body = e.getResponse() as { code?: string }
    return body.code ?? `HTTP_${e.getStatus()}`
  }
  return "ASSISTANT_ERROR"
}

/**
 * Write actions of the assistant (K-027). `runActions` takes a list of steps;
 * the member approves the whole list on one card, then the steps run in order
 * with the member's actor, each through the same service method (permissions,
 * RLS, audit) as the REST endpoint. A failed step stops the rest; steps that
 * already ran stay (each service call is its own transaction).
 */
@Injectable()
export class AssistantActions {
  constructor(
    private readonly patients: PatientsService,
    private readonly appointments: AppointmentsService,
    private readonly clinical: ClinicalService,
    private readonly anamnesis: AnamnesisService,
    private readonly finance: FinanceService,
    private readonly notifications: NotificationsService,
    private readonly inventory: InventoryService,
  ) {}

  /** The approved tool, offering only the actions the member's role may do (null: none). */
  build(
    actor: ClinicScopedActor,
    timeZone: string,
    blocked: ReadonlySet<string> = new Set(),
  ): Tool | null {
    const allowed = ASSISTANT_ACTION_NAMES.filter(
      (name) =>
        ASSISTANT_ACTIONS[name].permissions.every(
          (p) => hasPermission(actor.role, p) && !blocked.has(p),
        ) &&
        // Mouth chart and medical-history form exist only in dental clinics (K-044).
        (actor.vertical !== "vet" || !DENTAL_ONLY_ACTIONS.includes(name)),
    )
    if (!allowed.length) return null
    const list = allowed.map((n) => `- ${n}: ${ASSISTANT_ACTIONS[n].description}`).join("\n")
    return tool({
      description: `Klinikte değişiklik yapan TEK araç. Kullanıcıya tek bir onay kartı gösterilir, onaylanınca adımlar sırayla çalışır; ilk hatada durur. Birden çok işlem istendiyse hepsini tek çağrıda adım adım ver; adım id'leri sırayla s1, s2 … Id alanlarına kaydın id'sini, önceki adımın oluşturduğu kayıt için "@s1" gibi yaz. Eylemler:\n${list}`,
      inputSchema: assistantActionsSchema(allowed),
      execute: (input) => this.run(actor, timeZone, input as AssistantActionsInput),
      toModelOutput: ({ output }) => ({
        type: "json",
        value: {
          steps: output.steps.map((s) => ({
            id: s.id,
            action: s.action,
            status: s.status,
            ...(s.entityId ? { recordId: s.entityId } : {}),
            ...(s.error ? { error: s.error } : {}),
          })),
        },
      }),
    })
  }

  async run(
    actor: ClinicScopedActor,
    timeZone: string,
    input: AssistantActionsInput,
  ): Promise<AssistantActionsResult> {
    const handlers = this.handlers(timeZone)
    const created = new Map<string, string>()
    const out: AssistantStepResult[] = []
    let failed = false
    for (const step of input.steps) {
      if (failed) {
        out.push({ id: step.id, action: step.action, status: "skipped" })
        continue
      }
      try {
        const resolved = resolveRefs(step.input, created)
        const run = handlers[step.action] as (a: ClinicScopedActor, i: unknown) => Promise<Done>
        const done = await run(actor, resolved)
        if (done.entityId) created.set(step.id, done.entityId)
        out.push({ id: step.id, action: step.action, status: "done", ...done })
      } catch (e) {
        failed = true
        out.push({ id: step.id, action: step.action, status: "failed", error: errorCode(e) })
      }
    }
    return { steps: out }
  }

  private handlers(timeZone: string): Handlers {
    /** Clinic-local day + "HH:MM" → instant. */
    const at = (day: string, time: string) => {
      const [h, m] = time.split(":").map(Number) as [number, number]
      return new Date(dayStart(day, timeZone).getTime() + (h * 60 + m) * 60_000)
    }

    return {
      "patient.create": async (actor, input) => {
        const p = await this.patients.create(actor, input)
        return { entityId: p.id, patientId: p.id, detail: { fileNo: p.fileNo } }
      },

      "patient.update": async (actor, { patientId, ...fields }) => {
        const current = await this.patients.get(actor, patientId)
        await this.patients.update(actor, patientId, { ...fields, version: current.version })
        return { entityId: patientId, patientId }
      },

      "appointment.create": async (actor, input) => {
        const startsAt = at(input.date, input.time)
        const a = await this.appointments.create(actor, {
          patientId: input.patientId,
          unitId: input.unitId,
          doctorId: input.doctorId,
          startsAt: startsAt.toISOString(),
          endsAt: new Date(startsAt.getTime() + input.durationMinutes * 60_000).toISOString(),
          title: input.title,
        })
        return {
          entityId: a.id,
          patientId: a.patientId,
          detail: { startsAt: iso(a.startsAt), endsAt: iso(a.endsAt) },
        }
      },

      "appointment.update": async (actor, { appointmentId, ...input }) => {
        const current = await this.appointments.get(actor, appointmentId)
        const minutes =
          (new Date(current.endsAt).getTime() - new Date(current.startsAt).getTime()) / 60_000
        const moved = input.date || input.time || input.durationMinutes
        const startsAt = moved
          ? at(
              input.date ?? localDay(current.startsAt, timeZone),
              input.time ?? localTime(current.startsAt, timeZone),
            )
          : null
        const a = await this.appointments.update(actor, appointmentId, {
          version: current.version,
          unitId: input.unitId,
          doctorId: input.doctorId,
          title: input.title,
          ...(startsAt
            ? {
                startsAt: startsAt.toISOString(),
                endsAt: new Date(
                  startsAt.getTime() + (input.durationMinutes ?? minutes) * 60_000,
                ).toISOString(),
              }
            : {}),
        })
        return {
          entityId: a.id,
          patientId: a.patientId,
          detail: { startsAt: iso(a.startsAt), endsAt: iso(a.endsAt) },
        }
      },

      "appointment.setStatus": async (actor, { appointmentId, status }) => {
        const current = await this.appointments.get(actor, appointmentId)
        const a = await this.appointments.update(actor, appointmentId, {
          version: current.version,
          status,
        })
        return { entityId: a.id, patientId: a.patientId, detail: { startsAt: iso(a.startsAt) } }
      },

      "finding.add": async (actor, { patientId, ...finding }) => {
        const f = await this.clinical.createFinding(actor, patientId, finding)
        return { entityId: f.id, patientId }
      },

      "finding.remove": async (actor, { findingId }) => {
        await this.clinical.removeFinding(actor, findingId)
        return { entityId: findingId }
      },

      "plan.create": async (actor, { patientId, ...plan }) => {
        const p = await this.clinical.createPlan(actor, patientId, plan)
        return { entityId: p.id, patientId }
      },

      "plan.update": async (actor, { planId, ...input }) => {
        const current = await this.clinical.getPlan(actor, planId)
        const p = await this.clinical.updatePlan(actor, planId, {
          ...input,
          version: current.version,
        })
        return { entityId: p.id, patientId: p.patientId }
      },

      "item.add": async (actor, { planId, patientId, price, ...input }) => {
        const plan = planId
          ? await this.clinical.getPlan(actor, planId)
          : await this.openPlan(actor, patientId!)
        const items = await this.clinical.addItems(actor, plan.id, {
          ...input,
          price: price === undefined ? undefined : kurus(price),
        })
        return {
          entityId: items[0]?.id,
          patientId: plan.patientId,
          detail: { planId: plan.id, count: items.length },
        }
      },

      "item.update": async (actor, { itemId, price, discount, status }) => {
        const item = await this.clinical.updateItem(actor, itemId, {
          status,
          price: price === undefined ? undefined : kurus(price),
          discount: discount === undefined ? undefined : kurus(discount),
        })
        return { entityId: item.id, detail: { planId: item.planId } }
      },

      "plan.discount": async (actor, { planId, type, value }) => {
        const p = await this.clinical.discountPlan(actor, planId, {
          type,
          value: type === "amount" ? kurus(value) : value,
        })
        return { entityId: p.id, patientId: p.patientId }
      },

      "anamnesis.update": async (actor, { patientId, ...change }) => {
        const { current } = await this.anamnesis.current(actor, patientId)
        const was = (current?.data ?? anamnesisSchema.parse({})) as AnamnesisData
        const edit = <T extends string>(list: T[], add?: T[], remove?: T[]) =>
          [...new Set([...list, ...(add ?? [])])].filter((x) => !remove?.includes(x))
        const { addConditions, removeConditions, addAllergies, removeAllergies, ...fields } = change
        const data = anamnesisSchema.safeParse({
          ...was,
          ...fields,
          conditions: edit(was.conditions, addConditions, removeConditions),
          allergies: edit(was.allergies, addAllergies, removeAllergies),
        })
        if (!data.success) throw badRequest("VALIDATION_FAILED")
        const row = await this.anamnesis.record(actor, patientId, data.data)
        return { entityId: row.id, patientId }
      },

      "payment.create": async (actor, { patientId, kind, amount, method, notes }) => {
        const body = paymentSchema.safeParse({ kind, method, amount: kurus(amount), notes })
        if (!body.success) throw badRequest("VALIDATION_FAILED")
        const p = await this.finance.createPayment(actor, patientId, body.data)
        return {
          entityId: p.id,
          patientId,
          detail: { receiptNo: p.receiptNo, amount: p.amount },
        }
      },

      "payment.cancel": async (actor, { paymentId, reason }) => {
        const p = await this.finance.cancelPayment(actor, paymentId, { reason })
        return { entityId: p.id, patientId: p.patientId }
      },

      "installmentPlan.create": async (actor, { patientId, total, ...input }) => {
        const s = await this.finance.createSchedule(actor, patientId, {
          ...input,
          total: kurus(total),
        })
        return { entityId: s?.id, patientId }
      },

      "installmentPlan.cancel": async (actor, { installmentPlanId }) => {
        await this.finance.cancelSchedule(actor, installmentPlanId)
        return { entityId: installmentPlanId }
      },

      "expense.create": async (actor, { amount, ...input }) => {
        const e = await this.finance.createExpense(actor, { ...input, amount: kurus(amount) })
        return { entityId: e.id }
      },

      "stock.move": async (actor, { itemId, kind, quantity, unitCost, note }) => {
        const item = await this.inventory.move(actor, {
          itemId,
          kind,
          quantity: Math.round(quantity * 100) / 100,
          unitCost: kind === "in" && unitCost ? kurus(unitCost) : undefined,
          note,
        })
        return { entityId: itemId, detail: { stock: item.stock, unit: item.unit } }
      },

      "notification.mark": async (actor, { keys, action, until }) => {
        if (action === "snooze") {
          if (!until) throw badRequest("VALIDATION_FAILED")
          const wake = new Date(dayStart(until, timeZone).getTime() + SNOOZE_HOUR * 3_600_000)
          await this.notifications.mark(actor, { action, keys, until: wake.toISOString() })
        } else await this.notifications.mark(actor, { action, keys })
        return {}
      },
    }
  }

  /** The plan a treatment joins when none is named: newest open plan, else a new one. */
  private async openPlan(actor: ClinicScopedActor, patientId: string) {
    const plans = await this.clinical.listPlans(actor, patientId)
    const open =
      plans.findLast((p) => p.status === "approved") ?? plans.findLast((p) => p.status === "draft")
    return open ?? (await this.clinical.createPlan(actor, patientId, { name: "Tedavi planı" }))
  }
}

/** Replaces "@s1" values with the id step s1 created. */
function resolveRefs(value: unknown, created: Map<string, string>): unknown {
  if (typeof value === "string") {
    const m = STEP_REF.exec(value)
    if (!m) return value
    const id = created.get(m[1]!)
    if (!id) throw badRequest("STEP_REF_INVALID")
    return id
  }
  if (Array.isArray(value)) return value.map((v) => resolveRefs(v, created))
  if (value && typeof value === "object")
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveRefs(v, created)]))
  return value
}
