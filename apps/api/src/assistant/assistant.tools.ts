import { Injectable } from "@nestjs/common"
import { HttpException } from "@nestjs/common"
import { asSchema, jsonSchema, tool, type JSONSchema7, type JSONValue, type ToolSet } from "ai"
import { z } from "zod"
import {
  hasPermission,
  type AnamnesisData,
  type AssistantAnamnesis,
  type AssistantCatalog,
  type AssistantChart,
  type AssistantFreeSlots,
  type AssistantNotifications,
  type AssistantPayments,
  type AssistantResources,
  type AssistantAccount,
  type AssistantAppointments,
  type AssistantDebtors,
  type AssistantFinanceSummary,
  type AssistantInstallments,
  type AssistantPatientCard,
  type AssistantPatients,
  type AssistantTreatments,
  type AssistantWaitingTreatments,
  type AssistantReport,
  type AssistantStock,
  type Permission,
  REPORT_KINDS,
} from "@clinic/contracts"
import type { ClinicScopedActor } from "../common/actor.js"
import { badRequest } from "../common/errors.js"
import { AppointmentsService } from "../appointments/appointments.service.js"
import { AnamnesisService } from "../clinical/anamnesis.service.js"
import { CatalogService } from "../clinical/catalog.service.js"
import { ClinicalService } from "../clinical/clinical.service.js"
import { FinanceService, today } from "../finance/finance.service.js"
import { NotificationsService } from "../notifications/notifications.service.js"
import { PatientsService } from "../patients/patients.service.js"
import { ReportsService } from "../reports/reports.service.js"
import { InventoryService } from "../inventory/inventory.service.js"
import { TenancyService } from "../tenancy/tenancy.service.js"
import { AssistantActions } from "./assistant.actions.js"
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

/**
 * What the model needs of a JSON schema, without the bulk zod emits: long
 * regexes (UUID, date, e-mail), string length limits and `$schema`. Every
 * step re-sends all tool schemas, so this is most of the prompt (K-029).
 */
export function slimSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(slimSchema)
  if (!node || typeof node !== "object") return node
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(node)) {
    if (k === "$schema" || k === "minLength" || k === "maxLength") continue
    if (k === "pattern" && (typeof v !== "string" || v.length > 40 || "format" in node)) continue
    out[k] = slimSchema(v)
  }
  return out
}

/** Same validation (zod), slimmer schema for the model. */
function slim<T>(schema: Parameters<typeof asSchema<T>>[0]) {
  const full = asSchema(schema)
  return jsonSchema<T>(async () => slimSchema(await full.jsonSchema) as JSONSchema7, {
    validate: full.validate,
  })
}

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : null)

/** Aggregates only (K-030): amounts in lira, rows trimmed for the prompt. */
export function reportForModel(r: AssistantReport): JSONValue {
  switch (r.kind) {
    case "overview": {
      const k = (x: typeof r.data.current) => ({
        treatmentRevenue: lira(x.charged),
        treatmentsDone: x.doneCount,
        treatedPatients: x.treatedPatients,
        collected: lira(x.collected),
        expenses: lira(x.expenses),
        newPatients: x.newPatients,
        appointments: x.appointments,
        noShowPct: pct(x.noShow, x.appointments),
        plansProposed: x.proposedCount,
        plansAccepted: x.acceptedCount,
        acceptedValue: lira(x.acceptedValue),
      })
      return {
        current: k(r.data.current),
        previousPeriod: k(r.data.previous),
        bucket: r.data.bucket,
        series: r.data.series.slice(-36).map((s) => ({
          key: s.key,
          revenue: lira(s.charged),
          collected: lira(s.collected),
          newPatients: s.newPatients,
          appointments: s.appointments,
        })),
      }
    }
    case "doctors":
      return r.data.slice(0, 20).map((d) => ({
        name: d.fullName,
        treatmentsDone: d.doneCount,
        revenue: lira(d.charged),
        patients: d.treatedPatients,
        appointments: d.appointments,
        noShowPct: pct(d.noShow, d.appointments),
        plansProposed: d.proposedCount,
        acceptancePct: pct(d.acceptedCount, d.proposedCount),
      }))
    case "treatments":
      return {
        top: r.data.top.slice(0, 15).map((t) => ({
          name: t.name,
          count: t.count,
          revenue: lira(t.charged),
        })),
        plans: r.data.plans.map((p) => ({ ...p, value: lira(p.value) })),
        pendingApproved: { ...r.data.pending, value: lira(r.data.pending.value) },
      }
    case "appointments": {
      const total = r.data.byStatus.reduce((s, x) => s + x.count, 0)
      return {
        byStatus: r.data.byStatus,
        total,
        busiest: [...r.data.heatmap]
          .sort((a, b) => b.count - a.count)
          .slice(0, 5)
          .map((h) => ({ isoWeekday: h.weekday, hour: h.hour, count: h.count })),
        units: r.data.units.map((u) => ({
          unit: `${u.branchName} / ${u.unitName}`,
          count: u.count,
          occupancyPct: u.openMinutes ? pct(u.bookedMinutes, u.openMinutes) : null,
        })),
        avgLeadDays: r.data.avgLeadDays,
      }
    }
    case "patients":
      return r.data
  }
}

/** Write tools: run only after the member approves the call in the chat (K-027). */
export const APPROVAL_TOOLS = ["runActions"] as const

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
    private readonly anamnesis: AnamnesisService,
    private readonly catalog: CatalogService,
    private readonly notifications: NotificationsService,
    private readonly actions: AssistantActions,
    private readonly reports: ReportsService,
    private readonly inventory: InventoryService,
  ) {}

  /** `blocked`: permissions of modules the platform switched off for the clinic (K-034). */
  build(
    actor: ClinicScopedActor,
    timeZone: string,
    blocked: ReadonlySet<string> = new Set(),
  ): ToolSet {
    const can = (...p: Permission[]) =>
      p.every((x) => hasPermission(actor.role, x) && !blocked.has(x))
    const tools: ToolSet = {}
    // Mouth chart and medical-history form exist only in dental clinics (K-044).
    const dental = actor.vertical !== "vet"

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
                appointmentId: a.id,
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
        // Plan and line ids with tooth and treatment name, so a change ("mark the
        // root canal on 36 done") can name the line (K-027). Keyed by the
        // patient's opaque id; the patient's name is not sent.
        toModelOutput: ({ output }) => ({
          type: "json",
          value: {
            plans: output.plans.map((p) => ({
              planId: p.id,
              status: p.status,
              items: p.items.map((i) => ({
                itemId: i.id,
                treatment: i.name,
                tooth: i.tooth,
                status: i.status,
                price: lira(i.price - i.discount),
              })),
            })),
          },
        }),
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
            installmentPlanId: account.installmentPlan?.id ?? null,
            payments: account.payments
              .filter((p) => !p.cancelledAt)
              .toReversed()
              .slice(0, 10)
              .map((p) => ({
                id: p.id,
                paidAt: iso(p.paidAt)!,
                kind: p.kind,
                method: p.method,
                amount: p.amount,
                receiptNo: p.receiptNo,
              })),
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
            installmentPlanId: output.installmentPlanId,
            recentPayments: output.payments.map((p) => ({
              paymentId: p.id,
              day: p.paidAt.slice(0, 10),
              kind: p.kind,
              amount: lira(p.amount),
              receiptNo: p.receiptNo,
            })),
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

    if (can("inventory.read"))
      tools.listStock = tool({
        description:
          "Malzeme stoğu: ada göre arama ya da yalnız kritik seviyedekiler. Stok hareketi için itemId buradan alınır.",
        inputSchema: z.object({
          query: z.string().max(100).optional(),
          lowOnly: z.boolean().optional(),
        }),
        execute: async ({ query, lowOnly }): Promise<AssistantStock> => {
          const q = query?.trim().toLocaleLowerCase("tr")
          const all = await this.inventory.list(actor)
          const rows = all.filter(
            (i) => (!lowOnly || i.low) && (!q || i.name.toLocaleLowerCase("tr").includes(q)),
          )
          return {
            total: rows.length,
            lowCount: all.filter((i) => i.low).length,
            items: rows.slice(0, MAX_ROWS).map((i) => ({
              id: i.id,
              name: i.name,
              unit: i.unit,
              stock: i.stock,
              minStock: i.minStock,
              low: i.low,
            })),
          }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: { ...output, items: output.items.slice(0, 20) },
        }),
      })

    if (can("reports.view"))
      tools.clinicReport = tool({
        description:
          "Klinik raporu (yalnız sayılar, hasta adı yok). overview: ciro, tahsilat, gider, yeni hasta, randevu, teklif/kabul ve önceki döneme göre; doctors: hekim başına tedavi, ciro, randevu, gelmeme, teklif kabulü; treatments: en çok yapılan/kazandıran tedaviler, plan durumları, bekleyen iş; appointments: durumlar, en yoğun gün/saat, ünit doluluğu; patients: yeni hasta kaynağı, cinsiyet, yaş, aktif hasta. Analiz sorularında kullan; cevabı rakamlarla, kısa yorumla. Dönem söylenmediyse sormadan bu ayın 1'inden bugüne kullan.",
        inputSchema: z.object({
          report: z.enum(REPORT_KINDS),
          from: day,
          to: day.describe("Dahil"),
        }),
        execute: async (input): Promise<AssistantReport> => {
          if (daysBetween(input.from, input.to) < 0) throw badRequest("ASSISTANT_RANGE")
          const period = {
            from: dayStart(input.from, timeZone).toISOString(),
            to: dayStart(addDays(input.to, 1), timeZone).toISOString(),
          }
          const base = { from: input.from, to: input.to }
          switch (input.report) {
            case "overview":
              return { ...base, kind: "overview", data: await this.reports.overview(actor, period) }
            case "doctors":
              return { ...base, kind: "doctors", data: await this.reports.doctors(actor, period) }
            case "treatments":
              return {
                ...base,
                kind: "treatments",
                data: await this.reports.treatments(actor, period),
              }
            case "appointments":
              return {
                ...base,
                kind: "appointments",
                data: await this.reports.appointments(actor, period),
              }
            case "patients":
              return { ...base, kind: "patients", data: await this.reports.patients(actor, period) }
          }
        },
        toModelOutput: ({ output }) => ({ type: "json", value: reportForModel(output) }),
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

    if (dental && can("clinical.read", "patients.read"))
      tools.patientAnamnesis = tool({
        description:
          "Hastanın anamnezini (hastalıklar, alerjiler, ilaçlar, kan sulandırıcı vb.) kullanıcıya gösterir.",
        inputSchema: z.object({ patientId }),
        execute: async (input): Promise<AssistantAnamnesis> => {
          const patient = ref(await this.patients.get(actor, input.patientId))
          const { current } = await this.anamnesis.current(actor, input.patientId)
          const d = current?.data as AnamnesisData | undefined
          return {
            patient,
            recordedAt: current ? iso(current.createdAt) : null,
            conditions: d?.conditions ?? [],
            allergies: d?.allergies ?? [],
            otherConditions: d?.otherConditions || null,
            otherAllergies: d?.otherAllergies || null,
            medications: d?.medications || null,
            flags: {
              anticoagulant: !!d?.anticoagulant,
              bisphosphonate: !!d?.bisphosphonate,
              pregnant: !!d?.pregnant,
              breastfeeding: !!d?.breastfeeding,
              smoker: !!d?.smoker,
              alcohol: !!d?.alcohol,
            },
          }
        },
        // Health data stays on the card; the model learns only whether there is any.
        toModelOutput: ({ output }) => ({
          type: "json",
          value: {
            shownToUser: true,
            recorded: !!output.recordedAt,
            conditionCount: output.conditions.length,
            allergyCount: output.allergies.length,
          },
        }),
      })

    if (can("clinical.read", "patients.read"))
      tools.patientChart = tool({
        description:
          "Hastanın diş şemasındaki bulgular (çürük, dolgu, eksik diş …). Bulgu silmek için findingId buradan alınır.",
        inputSchema: z.object({ patientId }),
        execute: async (input): Promise<AssistantChart> => {
          const patient = ref(await this.patients.get(actor, input.patientId))
          const findings = await this.clinical.listFindings(actor, input.patientId)
          return { patient, findings }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: {
            findings: output.findings.map((f) => ({
              findingId: f.id,
              tooth: f.tooth,
              kind: f.kind,
              surfaces: f.surfaces,
            })),
          },
        }),
      })

    if (can("finance.read"))
      tools.listPayments = tool({
        description: "Bir dönemde alınan tahsilat ve iadeler (iptal edilenler hariç).",
        inputSchema: z.object({ from: day, to: day.describe("Dahil") }),
        execute: async (input): Promise<AssistantPayments> => {
          if (daysBetween(input.from, input.to) < 0) throw badRequest("ASSISTANT_RANGE")
          const rows = await this.finance.listPayments(actor, {
            from: dayStart(input.from, timeZone).toISOString(),
            to: dayStart(addDays(input.to, 1), timeZone).toISOString(),
            includeCancelled: false,
            limit: MAX_ROWS,
          })
          return {
            from: input.from,
            to: input.to,
            payments: rows.map((p) => ({
              id: p.id,
              paidAt: iso(p.paidAt)!,
              kind: p.kind,
              method: p.method,
              amount: p.amount,
              receiptNo: p.receiptNo,
              patient: ref(p.patient),
            })),
          }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: {
            count: output.payments.length,
            rows: output.payments.map((p) => ({
              paymentId: p.id,
              patientId: p.patient.id,
              day: p.paidAt.slice(0, 10),
              kind: p.kind,
              method: p.method,
              amount: lira(p.amount),
            })),
          },
        }),
      })

    if (can("clinic.read"))
      tools.listNotifications = tool({
        description:
          "Kullanıcının bildirimleri (geciken taksit, bugünkü randevular, gelmeyenler, bekleyen tedavi). Okundu/ertele için key'ler buradan alınır.",
        inputSchema: z.object({}),
        execute: async (): Promise<AssistantNotifications> => {
          const { unread, items } = await this.notifications.list(actor)
          return {
            unread,
            items: items.slice(0, MAX_ROWS).map((i) => ({
              key: i.key,
              kind: i.kind,
              severity: i.severity,
              at: i.at,
              state: i.state,
              patient: i.patient && ref(i.patient),
            })),
          }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: {
            unread: output.unread,
            items: output.items.map((i) => ({
              key: i.key,
              kind: i.kind,
              state: i.state,
              patientId: i.patient?.id ?? null,
            })),
          },
        }),
      })

    if (can("clinic.read"))
      tools.clinicResources = tool({
        description: "Kliniğin şubeleri, ünitleri ve hekimleri (id'leriyle).",
        inputSchema: z.object({}),
        execute: async (): Promise<AssistantResources> => {
          const [branches, units, members] = await Promise.all([
            this.tenancy.listBranches(actor),
            this.tenancy.listUnits(actor),
            this.tenancy.listMembers(actor),
          ])
          const live = branches.filter((b) => b.isActive)
          return {
            branches: live.map((b) => ({ id: b.id, name: b.name })),
            units: units
              .filter((u) => u.isActive)
              .flatMap((u) => {
                const b = live.find((x) => x.id === u.branchId)
                return b ? [{ id: u.id, name: u.name, branchName: b.name }] : []
              }),
            doctors: members
              .filter((m) => m.isActive && TREATING.has(m.role))
              .map((m) => ({ id: m.id, name: m.fullName })),
          }
        },
      })

    if (can("clinical.read"))
      tools.searchCatalog = tool({
        description:
          "Tedavi kataloğunda ada göre arar (ör. 'kanal', 'dolgu', 'implant'). Tedavi eklemeden önce catalogId'yi buradan al.",
        inputSchema: z.object({ query: z.string().trim().min(2).max(60) }),
        execute: async ({ query }): Promise<AssistantCatalog> => {
          const q = query.toLocaleLowerCase("tr")
          const rows = (await this.catalog.list(actor, { includeInactive: false })).filter(
            (c) =>
              c.name.toLocaleLowerCase("tr").includes(q) ||
              c.category.toLocaleLowerCase("tr").includes(q),
          )
          return {
            query,
            items: rows.slice(0, 15).map((c) => ({
              id: c.id,
              name: c.name,
              category: c.category,
              scope: c.scope,
              price: c.price,
            })),
          }
        },
      })

    if (can("clinic.read"))
      tools.openPage = tool({
        description:
          "Kullanıcı için bir sayfayı açar: hasta kartı sekmesi, takvim günü, Finans sekmesi, Tedaviler, Bildirimler, Raporlar sekmesi; ya da yazdırma belgesi (plan, geçmiş, hasta dosyası, ekstre, makbuz) için düğme gösterir.",
        inputSchema: z.object({
          page: z.enum([
            "patient",
            "calendar",
            "finance",
            "treatments",
            "notifications",
            "reports",
            "print",
          ]),
          patientId: patientId.optional(),
          tab: z
            .enum(["info", "anamnesis", "treatment", "appointments", "finance", "history"])
            .optional()
            .describe("page=patient için"),
          date: day.optional().describe("page=calendar için gün; verilmezse hafta"),
          financeTab: z
            .enum([
              "summary",
              "payments",
              "debtors",
              "installments",
              "cash",
              "expenses",
              "earnings",
            ])
            .optional(),
          reportTab: z.enum(REPORT_KINDS).optional(),
          doc: z
            .enum(["plan", "history", "file", "statement", "receipt"])
            .optional()
            .describe("page=print için"),
          planId: z.uuid().optional().describe("doc=plan için"),
          paymentId: z.uuid().optional().describe("doc=receipt için"),
        }),
        execute: async (input) => {
          const p = input.patientId
          const href = (() => {
            switch (input.page) {
              case "patient":
                return p ? `/patients/${p}?tab=${input.tab ?? "info"}` : null
              case "calendar":
                return input.date ? `/appointments?view=day&date=${input.date}` : "/appointments"
              case "finance":
                return `/finance?tab=${input.financeTab ?? "summary"}`
              case "treatments":
                return "/treatments"
              case "notifications":
                return "/notifications"
              case "reports":
                return `/reports?tab=${input.reportTab ?? "overview"}`
              case "print":
                if (!p || !input.doc) return null
                if (input.doc === "statement") return `/print/patients/${p}/finance?doc=statement`
                if (input.doc === "receipt")
                  return input.paymentId
                    ? `/print/patients/${p}/finance?doc=receipt&payment=${input.paymentId}`
                    : null
                if (input.doc === "plan")
                  return input.planId ? `/print/patients/${p}?doc=plan&plan=${input.planId}` : null
                return `/print/patients/${p}?doc=${input.doc}`
            }
          })()
          if (!href) throw badRequest("VALIDATION_FAILED")
          return { href, print: input.page === "print", doc: input.doc ?? null }
        },
        toModelOutput: ({ output }) => ({
          type: "json",
          value: { opened: !output.print, printButtonShown: output.print },
        }),
      })

    const write = this.actions.build(actor, timeZone, blocked)
    if (write) tools.runActions = write

    // The model reads API error codes instead of Nest's generic messages.
    for (const t of Object.values(tools)) {
      t.inputSchema = slim(t.inputSchema)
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
