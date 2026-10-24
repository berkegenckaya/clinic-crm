import { z } from "zod"
import { ANAMNESIS_ALLERGIES, ANAMNESIS_CONDITIONS } from "./anamnesis.js"
import { findingSchema, TOOTH_SURFACES, TREATMENT_PLAN_STATUSES } from "./clinical.js"
import { EXPENSE_CATEGORIES, PAYMENT_METHODS } from "./finance.js"
import type { Permission } from "./permissions.js"
import { APPOINTMENT_STATUSES, patientSchema, updatePatientSchema } from "./schemas.js"

// --- AI assistant write actions (K-027) -------------------------------------
// Every change the assistant makes goes through one approved tool call,
// `runActions`: a list of steps the member sees on one card and confirms with
// one "Onayla". Each action calls the same service method as its REST
// endpoint and needs the same permission.

const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
/** Marker for "the record step s1 created", resolved when the steps run. */
export const STEP_REF = /^@(s\d{1,2})$/

const uuid = z.uuid()
/** An existing record's id, or "@s1" for the record an earlier step of the same plan creates. */
// Explained once in the runActions tool description (repeating it per field costs tokens).
const ref = z.string().regex(new RegExp(`^(${UUID}|@s\\d{1,2})$`))
const day = z.iso.date().describe("YYYY-AA-GG")
const hhmm = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .describe("SS:DD (klinik saati)")
/** Lira as spoken ("1250,50 TL" → 1250.5); the API stores kuruş. */
const lira = z.number().positive().max(1_000_000_000).describe("Türk lirası, ör. 1250.50")
const duration = z.number().int().min(5).max(480)

const patientFields = updatePatientSchema.pick({
  firstName: true,
  lastName: true,
  phone: true,
  email: true,
  birthDate: true,
  gender: true,
  address: true,
  notes: true,
})

export const ASSISTANT_ACTIONS = {
  "patient.create": {
    permissions: ["patients.write"],
    description: "Yeni hasta kaydı",
    input: patientSchema.pick({
      firstName: true,
      lastName: true,
      phone: true,
      email: true,
      birthDate: true,
      gender: true,
      notes: true,
    }),
  },
  "patient.update": {
    permissions: ["patients.write"],
    description: "Hasta bilgilerini değiştirir; yalnız söylenen alanlar (null siler)",
    input: patientFields.extend({ patientId: ref }),
  },
  "appointment.create": {
    permissions: ["appointments.write", "patients.read"],
    description: "Randevu verir. Ünit/saat belli değilse önce findFreeSlots",
    input: z.object({
      patientId: ref,
      unitId: uuid,
      doctorId: uuid.optional(),
      date: day,
      time: hhmm,
      durationMinutes: duration,
      title: z.string().trim().max(200).optional().describe("Örn. Kontrol, Dolgu"),
    }),
  },
  "appointment.update": {
    permissions: ["appointments.write"],
    description: "Randevuyu taşır/değiştirir; verilmeyen alanlar aynı kalır",
    input: z.object({
      appointmentId: uuid,
      date: day.optional(),
      time: hhmm.optional(),
      durationMinutes: duration.optional(),
      unitId: uuid.optional(),
      doctorId: uuid.nullable().optional(),
      title: z.string().trim().max(200).nullable().optional(),
    }),
  },
  "appointment.setStatus": {
    permissions: ["appointments.write"],
    description:
      "Randevu durumu: arrived=geldi (bekliyor), completed=tamamlandı, no_show=gelmedi, cancelled=iptal",
    input: z.object({ appointmentId: uuid, status: z.enum(APPOINTMENT_STATUSES) }),
  },
  "finding.add": {
    permissions: ["clinical.write"],
    description: "Dişe bulgu ekler (çürük, kırık, eksik diş …)",
    input: findingSchema.extend({ patientId: ref }),
  },
  "finding.remove": {
    permissions: ["clinical.write"],
    description: "Bulguyu siler (patientChart'taki findingId)",
    input: z.object({ findingId: uuid }),
  },
  "plan.create": {
    permissions: ["clinical.write"],
    description: "Yeni tedavi planı (taslak)",
    input: z.object({
      patientId: ref,
      name: z.string().trim().min(1).max(120),
      doctorId: uuid.optional(),
    }),
  },
  "plan.update": {
    permissions: ["clinical.write"],
    description: "Planı yeniden adlandırır, hekimini değiştirir, onaylar/reddeder/taslağa alır",
    input: z.object({
      planId: ref,
      name: z.string().trim().min(1).max(120).optional(),
      doctorId: uuid.nullable().optional(),
      status: z.enum(TREATMENT_PLAN_STATUSES).optional(),
    }),
  },
  "item.add": {
    permissions: ["clinical.write"],
    description:
      "Plana tedavi ekler (diş başına bir satır). planId yoksa hastanın açık planına, o da yoksa yeni plana eklenir. done=true bugün yapıldı olarak kaydeder",
    input: z
      .object({
        planId: ref.optional(),
        patientId: ref.optional(),
        catalogId: uuid.optional().describe("searchCatalog sonucundaki id"),
        name: z.string().trim().min(1).max(120).optional().describe("Katalogda yoksa serbest ad"),
        teeth: z.array(z.number().int()).max(52).optional().describe("FDI diş numaraları"),
        surfaces: z.array(z.enum(TOOTH_SURFACES)).max(5).optional(),
        jaw: z.enum(["upper", "lower"]).optional(),
        price: lira.optional().describe("Katalog fiyatı yerine, TL"),
        done: z.boolean().optional(),
      })
      .refine((v) => !!v.planId || !!v.patientId, { message: "planId veya patientId" })
      .refine((v) => !!v.catalogId || !!v.name, { message: "catalogId veya name" }),
  },
  "item.update": {
    permissions: ["clinical.write"],
    description:
      "Tedavi satırı: done=yapıldı, cancelled=iptal, planned=geri al; fiyat/indirim (TL)",
    input: z.object({
      itemId: uuid,
      status: z.enum(["planned", "done", "cancelled"]).optional(),
      price: lira.optional(),
      discount: z.number().min(0).max(1_000_000_000).optional().describe("TL"),
    }),
  },
  "plan.discount": {
    permissions: ["clinical.write"],
    description: "Planın bekleyen satırlarına yüzde veya tutar (TL) indirim dağıtır",
    input: z.object({
      planId: ref,
      type: z.enum(["percent", "amount"]),
      value: z.number().positive().max(1_000_000_000),
    }),
  },
  "anamnesis.update": {
    permissions: ["patients.write"],
    description:
      "Anamnezi günceller: mevcut kayıt korunur, yalnız verilen alanlar eklenir/çıkarılır/değişir",
    input: z.object({
      patientId: ref,
      addConditions: z.array(z.enum(ANAMNESIS_CONDITIONS)).optional(),
      removeConditions: z.array(z.enum(ANAMNESIS_CONDITIONS)).optional(),
      addAllergies: z.array(z.enum(ANAMNESIS_ALLERGIES)).optional(),
      removeAllergies: z.array(z.enum(ANAMNESIS_ALLERGIES)).optional(),
      otherConditions: z.string().trim().max(1000).optional(),
      otherAllergies: z.string().trim().max(500).optional(),
      medications: z.string().trim().max(1000).optional(),
      surgeries: z.string().trim().max(1000).optional(),
      notes: z.string().trim().max(2000).optional(),
      anticoagulant: z.boolean().optional(),
      bisphosphonate: z.boolean().optional(),
      pregnant: z.boolean().optional(),
      breastfeeding: z.boolean().optional(),
      smoker: z.boolean().optional(),
      alcohol: z.boolean().optional(),
    }),
  },
  "payment.create": {
    permissions: ["finance.collect", "patients.read"],
    description: "Tahsilat (payment) veya iade (refund), bugünün tarihiyle",
    input: z.object({
      patientId: ref,
      kind: z.enum(["payment", "refund"]).default("payment"),
      amount: lira,
      method: z.enum(PAYMENT_METHODS).describe("cash=nakit, card=kart, transfer=havale/EFT"),
      notes: z.string().trim().max(500).optional(),
    }),
  },
  "payment.cancel": {
    permissions: ["finance.write"],
    description: "Tahsilatı iptal eder (patientAccount'taki paymentId)",
    input: z.object({ paymentId: uuid, reason: z.string().trim().min(3).max(500) }),
  },
  "installmentPlan.create": {
    permissions: ["finance.write"],
    description: "Taksit planı: toplam tutar eşit taksitlere bölünür",
    input: z.object({
      patientId: ref,
      total: lira,
      count: z.number().int().min(1).max(60),
      firstDueDate: day,
      intervalMonths: z.number().int().min(1).max(12).default(1),
    }),
  },
  "installmentPlan.cancel": {
    permissions: ["finance.write"],
    description: "Hastanın taksit planını iptal eder (patientAccount'taki installmentPlanId)",
    input: z.object({ installmentPlanId: uuid }),
  },
  "expense.create": {
    permissions: ["finance.write"],
    description: "Klinik gideri kaydeder",
    input: z.object({
      category: z.enum(EXPENSE_CATEGORIES),
      amount: lira,
      method: z.enum(PAYMENT_METHODS),
      spentOn: day,
      description: z.string().trim().max(300).optional(),
    }),
  },
  "stock.move": {
    permissions: ["inventory.write"],
    description:
      "Stok hareketi (listStock'taki itemId): in = alım/giriş, out = fire/çıkış, count = sayım (quantity = sayılan miktar)",
    input: z.object({
      itemId: uuid,
      itemName: z.string().max(200).describe("Kartta gösterilecek malzeme adı"),
      kind: z.enum(["in", "out", "count"]),
      quantity: z.number().min(0).max(1_000_000),
      unitCost: lira.optional().describe("Yalnız in: birim alış fiyatı"),
      note: z.string().trim().max(500).optional(),
    }),
  },
  "notification.mark": {
    permissions: ["clinic.read"],
    description: "Bildirimleri okundu/okunmadı yapar veya bir güne kadar erteler",
    input: z.object({
      keys: z.array(z.string().min(3).max(120)).min(1).max(100),
      action: z.enum(["read", "unread", "snooze"]),
      until: day.optional().describe("snooze için: bu günün sabahına kadar"),
    }),
  },
} satisfies Record<
  string,
  { permissions: Permission[]; description: string; input: z.ZodType<Record<string, unknown>> }
>

export type AssistantActionName = keyof typeof ASSISTANT_ACTIONS
export const ASSISTANT_ACTION_NAMES = Object.keys(ASSISTANT_ACTIONS) as AssistantActionName[]
/** Actions on the mouth chart and medical-history form; not offered to vet clinics (K-044). */
export const DENTAL_ONLY_ACTIONS: readonly AssistantActionName[] = [
  "finding.add",
  "finding.remove",
  "anamnesis.update",
]

export type AssistantActionStep = {
  [K in AssistantActionName]: {
    id: string
    action: K
    input: z.output<(typeof ASSISTANT_ACTIONS)[K]["input"]>
  }
}[AssistantActionName]

const stepId = z.string().regex(/^s\d{1,2}$/)

/** `runActions` input with only the actions `names` (the member's role) allows. */
export function assistantActionsSchema(names: AssistantActionName[]) {
  const steps = names.map((action) =>
    z.object({ id: stepId, action: z.literal(action), input: ASSISTANT_ACTIONS[action].input }),
  )
  return z.object({
    steps: z
      .array(z.discriminatedUnion("action", steps as [(typeof steps)[number]]))
      .min(1)
      .max(10)
      .refine((s) => new Set(s.map((x) => x.id)).size === s.length, "Adım id'si tekrar ediyor"),
  })
}

export type AssistantActionsInput = { steps: AssistantActionStep[] }

export type AssistantStepResult = {
  id: string
  action: AssistantActionName
  status: "done" | "failed" | "skipped"
  /** The record created or changed (what "@s1" resolves to). */
  entityId?: string
  /** For links on the card: the patient the step was about. */
  patientId?: string
  /** API error code of a failed step. */
  error?: string
  /** Card details: receipt no, appointment start … */
  detail?: Record<string, string | number | null>
}

export type AssistantActionsResult = { steps: AssistantStepResult[] }
