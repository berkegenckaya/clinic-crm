import { Injectable } from "@nestjs/common"
import { HttpException } from "@nestjs/common"
import { tool, type ToolSet } from "ai"
import { z } from "zod"
import {
  assistantCreateAppointmentSchema,
  assistantRecordPaymentSchema,
  hasPermission,
  paymentSchema,
  type AssistantCreatedAppointment,
  type AssistantFreeSlots,
  type AssistantRecordedPayment,
  type AssistantAccount,
  type AssistantAppointments,
  type AssistantDebtors,
  type AssistantFinanceSummary,
  type AssistantInstallments,
  type AssistantPatientCard,
  type AssistantPatients,
  type AssistantTreatments,
  type AssistantWaitingTreatments,
  type Permission,
} from "@clinic/contracts"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest } from "../common/errors.js"
import { AppointmentsService } from "../appointments/appointments.service.js"
import { ClinicalService } from "../clinical/clinical.service.js"
import { FinanceService, today } from "../finance/finance.service.js"
import { PatientsService } from "../patients/patients.service.js"
import { TenancyService } from "../tenancy/tenancy.service.js"
import { freeStarts, hhmm, openRanges } from "./slots.js"
import { addDays, dayStart, daysBetween, lira, localTime } from "./time.js"

const day = z.iso.date().describe("Takvim günü, YYYY-AA-GG")
const patientId = z.uuid().describe("findPatients sonucundaki hasta id'si")

/** Longest appointment range without a patient filter (days). */
const MAX_APPOINTMENT_DAYS = 31
/** Rows sent to the chat UI at most; the summary still counts all. */
const MAX_ROWS = 50

const ref = (p: { id: string; fileNo: number; firstName: string; lastName: string }) => ({
  id: p.id,
  fileNo: p.fileNo,
  firstName: p.firstName,
  lastName: p.lastName,
})
const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null)

/** Members who can be the doctor of an appointment or plan. */
const TREATING = new Set(["owner", "admin", "doctor"])
/** Free start times per unit given to the model (the card shows them all). */
const MODEL_SLOTS = 12

/**
 * Tool failure with the API's error code as its message: the model reads the
 * code (e.g. APPOINTMENT_OVERLAP) and the chat UI translates it.
 */
export class AssistantToolError extends Error {
  override name = "AssistantToolError"
}

function toolError(e: unknown): Error {
  if (e instanceof HttpException) {
    const body = e.getResponse() as { code?: string }
    return new AssistantToolError(body.code ?? `HTTP_${e.getStatus()}`)
  }
  return e instanceof Error ? e : new Error(String(e))
}

/** Write tools: run only after the member approves the call in the chat. */
export const APPROVAL_TOOLS = ["createAppointment", "recordPayment"] as const

/**
 * Read-only tools of the assistant (K-026). Each one calls the same service
 * method as the REST endpoint, with the member's actor (RLS, audit) and only
 * when the member's role has the endpoint's permission; tools a role may not
 * use are not offered to the model at all.
 *
 * `execute` returns the rows for the chat UI. `toModelOutput` sends the model
 * only counts, totals, times and patient ids (opaque UUIDs, so a follow-up
 * like "what was done for this patient?" can reuse the id) — patient names,
 * phone numbers and treatment names stay in the browser, except the search
 * results the model needs to pick a patient id.
 */
@Injectable()
export class AssistantTools {
  constructor(
    private readonly patients: PatientsService,
    private readonly appointments: AppointmentsService,
    private readonly clinical: ClinicalService,
    private readonly finance: FinanceService,
    private readonly tenancy: TenancyService,
  ) {}

  build(actor: ClinicScopedActor, timeZone: string): ToolSet {
    const can = (...p: Permission[]) => p.every((x) => hasPermission(actor.role, x))
    const tools: ToolSet = {}

    if (can("patients.read"))
      tools.findPatients = tool({
        description:
          "Ada, soyada, telefona veya dosya numarasına göre hasta arar. Kullanıcı bir hastadan adıyla söz ettiğinde, hastaya özel araçlardan önce bunu çağır.",
        inputSchema: z.object({ query: z.string().min(2).max(100) }),
        execute: async ({ query }): Promise<AssistantPatients> => {
          const page = await this.patients.list(actor, { q: query, limit: 8 })
          return {
            query,
            patients: page.items.map((p) => ({ ...ref(p), phoneE164: p.phoneE164 })),
          }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: {
            count: output.patients.length,
            patients: output.patients.map((p) => ({
              id: p.id,
              name: `${p.firstName} ${p.lastName}`,
              fileNo: p.fileNo,
            })),
          },
        }),
      })

    if (can("patients.read"))
      tools.showPatient = tool({
        description:
          "Bir hastanın kişi kartını (ad, dosya no, telefon, e-posta, doğum tarihi) kullanıcıya gösterir. Telefon/iletişim sorulduğunda kullan.",
        inputSchema: z.object({ patientId }),
        execute: async (input): Promise<AssistantPatientCard> => {
          const p = await this.patients.get(actor, input.patientId)
          return {
            patient: {
              ...ref(p),
              phoneE164: p.phoneE164,
              email: p.email,
              birthDate: p.birthDate,
            },
          }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: {
            shownToUser: true,
            hasPhone: !!output.patient.phoneE164,
            hasEmail: !!output.patient.email,
          },
        }),
      })

    if (can("appointments.read"))
      tools.listAppointments = tool({
        description:
          "Randevuları listeler. Gün aralığı verilir (iki uç dahil). Bir hastanın randevuları için patientId ver; 'sıradaki randevusu' için from=bugün, to=bugün+180.",
        inputSchema: z.object({
          from: day,
          to: day.optional().describe("Verilmezse yalnız from günü"),
          patientId: patientId.optional(),
        }),
        execute: async (input): Promise<AssistantAppointments> => {
          const to = input.to ?? input.from
          const span = daysBetween(input.from, to)
          if (span < 0 || (!input.patientId && span >= MAX_APPOINTMENT_DAYS))
            throw badRequest("ASSISTANT_RANGE")
          const patient = input.patientId
            ? ref(await this.patients.get(actor, input.patientId))
            : null
          const rows = await this.appointments.list(actor, {
            from: dayStart(input.from, timeZone).toISOString(),
            to: dayStart(addDays(to, 1), timeZone).toISOString(),
            patientId: input.patientId,
          })
          return {
            from: input.from,
            to,
            patient,
            appointments: rows.slice(0, MAX_ROWS).map((a) => ({
              id: a.id,
              version: a.version,
              startsAt: iso(a.startsAt)!,
              endsAt: iso(a.endsAt)!,
              status: a.status,
              title: a.title,
              doctorName: a.doctorName,
              patient: { id: a.patientId, ...a.patient },
            })),
          }
        },
        toModelOutput: ({ output }) => {
          const live = output.appointments.filter((a) => a.status !== "cancelled")
          return {
            type: "json",
            value: {
              count: live.length,
              cancelled: output.appointments.length - live.length,
              appointments: live.map((a) => ({
                patientId: a.patient.id,
                day: a.startsAt.slice(0, 10),
                time: localTime(a.startsAt, timeZone),
                status: a.status,
              })),
            },
          }
        },
      })

    if (can("finance.read"))
      tools.listDebtors = tool({
        description: "Borcu olan hastaları, en yüksek borçtan başlayarak listeler.",
        inputSchema: z.object({}),
        execute: async (): Promise<AssistantDebtors> => {
          const rows = await this.finance.debtors(actor)
          return {
            total: rows.reduce((s, r) => s + r.balance, 0),
            debtors: rows.slice(0, MAX_ROWS).map((r) => ({
              patient: { ...ref(r.patient), phoneE164: r.patient.phoneE164 },
              balance: r.balance,
              lastPaymentAt: iso(r.lastPaymentAt),
              overdue: r.overdue,
            })),
          }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: {
            debtorCount: output.debtors.length,
            totalDebt: lira(output.total),
            withOverdueInstallments: output.debtors.filter((d) => d.overdue).length,
            rows: output.debtors.map((d) => ({
              patientId: d.patient.id,
              balance: lira(d.balance),
              overdueInstallments: d.overdue?.count ?? 0,
            })),
          },
        }),
      })

    if (can("clinical.read", "patients.read"))
      tools.patientTreatments = tool({
        description:
          "Bir hastanın tedavi planlarını ve kalemlerini (bekleyen, yapılan, iptal) gösterir.",
        inputSchema: z.object({ patientId }),
        execute: async (input): Promise<AssistantTreatments> => {
          const patient = ref(await this.patients.get(actor, input.patientId))
          const plans = await this.clinical.listPlans(actor, input.patientId)
          return {
            patient,
            plans: plans.map((p) => ({
              id: p.id,
              name: p.name,
              status: p.status,
              doctorName: p.doctorName,
              items: p.items.map((i) => ({
                id: i.id,
                name: i.name,
                tooth: i.tooth,
                surfaces: i.surfaces,
                jaw: i.jaw,
                price: i.price,
                discount: i.discount,
                status: i.status,
                doneAt: iso(i.doneAt),
              })),
            })),
          }
        },
        toModelOutput: ({ output }) => {
          const items = output.plans.flatMap((p) => p.items.map((i) => ({ ...i, plan: p.status })))
          return {
            type: "json",
            value: {
              plans: output.plans.length,
              draftPlans: output.plans.filter((p) => p.status === "draft").length,
              approvedPlans: output.plans.filter((p) => p.status === "approved").length,
              waitingItems: items.filter((i) => i.plan === "approved" && i.status === "planned")
                .length,
              doneItems: items.filter((i) => i.status === "done").length,
            },
          }
        },
      })

    if (can("finance.collect", "patients.read"))
      tools.patientAccount = tool({
        description:
          "Bir hastanın hesap özeti: yapılan tedavi tutarı, ödenen, kalan borç, sıradaki taksit.",
        inputSchema: z.object({ patientId }),
        execute: async (input): Promise<AssistantAccount> => {
          const patient = ref(await this.patients.get(actor, input.patientId))
          const account = await this.finance.account(actor, input.patientId)
          const next = account.installmentPlan?.installments.find((i) => i.status !== "paid")
          return {
            patient,
            ...account.summary,
            nextInstallment: next
              ? { dueDate: next.dueDate, amount: next.amount - next.paid, status: next.status }
              : null,
          }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: {
            charged: lira(output.charged),
            paid: lira(output.received - output.refunded),
            balance: lira(output.balance),
            owes: output.balance > 0,
            plannedNotDone: lira(output.planned),
            nextInstallment: output.nextInstallment && {
              dueDate: output.nextInstallment.dueDate,
              amount: lira(output.nextInstallment.amount),
            },
          },
        }),
      })

    if (can("finance.read"))
      tools.listInstallments = tool({
        description:
          "Ödenmemiş taksitler. range: overdue (gecikenler), today, week (7 gün), month (30 gün), all.",
        inputSchema: z.object({
          range: z.enum(["overdue", "today", "week", "month", "all"]),
        }),
        execute: async ({ range }): Promise<AssistantInstallments> => {
          const on = today(timeZone)
          const until = { today: on, week: addDays(on, 7), month: addDays(on, 30) }
          const rows = (await this.finance.installments(actor)).filter((i) =>
            range === "all"
              ? true
              : range === "overdue"
                ? i.status === "overdue"
                : i.dueDate <= until[range],
          )
          return {
            range,
            installments: rows.slice(0, MAX_ROWS).map((i) => ({
              id: i.id,
              dueDate: i.dueDate,
              seq: i.seq,
              amount: i.amount,
              paid: i.paid,
              status: i.status,
              patient: { ...ref(i.patient), phoneE164: i.patient.phoneE164 },
            })),
          }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: {
            count: output.installments.length,
            overdue: output.installments.filter((i) => i.status === "overdue").length,
            remaining: lira(output.installments.reduce((s, i) => s + i.amount - i.paid, 0)),
            rows: output.installments.map((i) => ({
              patientId: i.patient.id,
              dueDate: i.dueDate,
              remaining: lira(i.amount - i.paid),
              status: i.status,
            })),
          },
        }),
      })

    if (can("finance.read"))
      tools.financeSummary = tool({
        description:
          "Bir dönemin finans özeti: tahsilat, iade, gider, yapılan tedavi tutarı, toplam alacak.",
        inputSchema: z.object({ from: day, to: day.describe("Dahil") }),
        execute: async (input): Promise<AssistantFinanceSummary> => {
          if (daysBetween(input.from, input.to) < 0) throw badRequest("ASSISTANT_RANGE")
          const s = await this.finance.summary(actor, {
            from: dayStart(input.from, timeZone).toISOString(),
            to: dayStart(addDays(input.to, 1), timeZone).toISOString(),
          })
          return {
            from: input.from,
            to: input.to,
            received: s.received,
            refunded: s.refunded,
            net: s.net,
            expenses: s.expenses,
            charged: s.charged,
            doneCount: s.doneCount,
            receivable: s.receivable,
            debtorCount: s.debtorCount,
          }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: {
            received: lira(output.received),
            refunded: lira(output.refunded),
            netCollected: lira(output.net),
            expenses: lira(output.expenses),
            treatmentsDone: output.doneCount,
            treatmentsDoneAmount: lira(output.charged),
            totalReceivable: lira(output.receivable),
            debtorCount: output.debtorCount,
          },
        }),
      })

    if (can("clinical.read"))
      tools.waitingTreatments = tool({
        description:
          "Onaylı planda bekleyen (henüz yapılmamış) tedavisi olan hastalar, en eski bekleyenden başlayarak.",
        inputSchema: z.object({}),
        execute: async (): Promise<AssistantWaitingTreatments> => {
          const items = await this.clinical.listItems(actor, {
            status: "planned",
            planStatus: "approved",
            limit: 500,
          })
          const byPatient = new Map<string, AssistantWaitingTreatments["patients"][number]>()
          for (const i of items) {
            const row = byPatient.get(i.patient.id) ?? {
              patient: ref(i.patient),
              count: 0,
              total: 0,
              oldestAt: iso(i.createdAt)!,
            }
            row.count++
            row.total += i.price - i.discount
            if (iso(i.createdAt)! < row.oldestAt) row.oldestAt = iso(i.createdAt)!
            byPatient.set(i.patient.id, row)
          }
          const patients = [...byPatient.values()].sort((a, b) =>
            a.oldestAt.localeCompare(b.oldestAt),
          )
          return { total: items.length, patients: patients.slice(0, MAX_ROWS) }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: {
            patients: output.patients.length,
            items: output.total,
            amount: lira(output.patients.reduce((s, p) => s + p.total, 0)),
            rows: output.patients.map((p) => ({ patientId: p.patient.id, items: p.count })),
          },
        }),
      })

    if (can("appointments.read", "clinic.read"))
      tools.findFreeSlots = tool({
        description:
          "Bir gün için ünitelerin boş randevu saatlerini ve atanabilecek hekimleri verir. Randevu vermeden önce saat/ünit belirsizse veya istenen saat doluysa kullan.",
        inputSchema: z.object({
          date: day,
          durationMinutes: z.number().int().min(5).max(480).default(30),
          doctorId: z.uuid().optional().describe("Yalnız bu hekimin de boş olduğu saatler"),
        }),
        execute: async (input): Promise<AssistantFreeSlots> => {
          const [branches, units, members, clinic] = await Promise.all([
            this.tenancy.listBranches(actor),
            this.tenancy.listUnits(actor),
            this.tenancy.listMembers(actor),
            this.tenancy.getClinic(actor),
          ])
          const start = dayStart(input.date, timeZone)
          const rows = (
            await this.appointments.list(actor, {
              from: start.toISOString(),
              to: dayStart(addDays(input.date, 1), timeZone).toISOString(),
            })
          ).filter((a) => a.status !== "cancelled")
          const toMin = (d: Date | string) =>
            Math.round((new Date(d).getTime() - start.getTime()) / 60_000)
          const span = (a: (typeof rows)[number]) => ({
            start: toMin(a.startsAt),
            end: toMin(a.endsAt),
          })
          const doctorBusy = input.doctorId
            ? rows.filter((a) => a.doctorId === input.doctorId).map(span)
            : []
          const now = toMin(new Date())
          const isoWeekday = ((new Date(`${input.date}T12:00:00Z`).getUTCDay() + 6) % 7) + 1
          const doctors = members
            .filter((m) => m.isActive && TREATING.has(m.role))
            .map((m) => ({ id: m.id, name: m.fullName }))
          const activeBranches = branches.filter((b) => b.isActive)
          return {
            date: input.date,
            durationMinutes: input.durationMinutes,
            doctor: doctors.find((d) => d.id === input.doctorId) ?? null,
            doctors,
            units: units
              .filter((u) => u.isActive)
              .flatMap((u) => {
                const branch = activeBranches.find((b) => b.id === u.branchId)
                if (!branch) return []
                const starts = freeStarts({
                  open: openRanges(branch.workingHours, isoWeekday),
                  busy: [...rows.filter((a) => a.unitId === u.id).map(span), ...doctorBusy],
                  step: clinic?.settings.slotMinutes ?? 15,
                  duration: input.durationMinutes,
                  notBefore: now > 0 ? now : undefined,
                })
                return [
                  {
                    unitId: u.id,
                    unitName: u.name,
                    branchName: branch.name,
                    slots: starts.map(hhmm),
                  },
                ]
              }),
          }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: {
            date: output.date,
            durationMinutes: output.durationMinutes,
            units: output.units.map((u) => ({
              unitId: u.unitId,
              unit: `${u.unitName} (${u.branchName})`,
              freeStarts: u.slots.slice(0, MODEL_SLOTS),
              more: Math.max(0, u.slots.length - MODEL_SLOTS),
            })),
            doctors: output.doctors,
          },
        }),
      })

    if (can("appointments.write", "patients.read"))
      tools.createAppointment = tool({
        description:
          "Randevu oluşturur. Kullanıcı onaylayınca çalışır (onay kartı gösterilir). Hasta, gün, saat, süre ve ünit belli olmalı; ünit/saat bilinmiyorsa önce findFreeSlots.",
        inputSchema: assistantCreateAppointmentSchema,
        execute: async (input): Promise<AssistantCreatedAppointment> => {
          const [h, m] = input.time.split(":").map(Number) as [number, number]
          const startsAt = new Date(
            dayStart(input.date, timeZone).getTime() + (h * 60 + m) * 60_000,
          )
          const a = await this.appointments.create(actor, {
            patientId: input.patientId,
            unitId: input.unitId,
            doctorId: input.doctorId,
            startsAt: startsAt.toISOString(),
            endsAt: new Date(startsAt.getTime() + input.durationMinutes * 60_000).toISOString(),
            title: input.title,
          })
          return {
            id: a.id,
            startsAt: iso(a.startsAt)!,
            endsAt: iso(a.endsAt)!,
            title: a.title,
            doctorName: a.doctorName,
            patient: { id: a.patientId, ...a.patient },
          }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: {
            created: true,
            day: output.startsAt.slice(0, 10),
            time: localTime(output.startsAt, timeZone),
          },
        }),
      })

    if (can("finance.collect", "patients.read"))
      tools.recordPayment = tool({
        description:
          "Hastadan tahsilat kaydeder (bugünün tarihiyle, makbuz no verilir). Kullanıcı onaylayınca çalışır. Tutar ve ödeme yöntemi (nakit/kart/havale) belli olmalı.",
        inputSchema: assistantRecordPaymentSchema,
        execute: async (input): Promise<AssistantRecordedPayment> => {
          const body = paymentSchema.safeParse({
            kind: "payment",
            method: input.method,
            amount: Math.round(input.amount * 100),
            notes: input.notes,
          })
          if (!body.success) throw new AssistantToolError("VALIDATION_FAILED")
          const p = await this.finance.createPayment(actor, input.patientId, body.data)
          return {
            id: p.id,
            amount: p.amount,
            method: p.method,
            receiptNo: p.receiptNo,
            patient: ref(p.patient),
          }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: { recorded: true, amount: lira(output.amount), receiptNo: output.receiptNo },
        }),
      })

    // The model reads API error codes instead of Nest's generic messages.
    for (const t of Object.values(tools)) {
      const run = t.execute
      if (run)
        t.execute = async (...args: Parameters<typeof run>) => {
          try {
            return await run(...args)
          } catch (e) {
            throw toolError(e)
          }
        }
    }
    return tools
  }
}
