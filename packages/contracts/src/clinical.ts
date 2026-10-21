import { z } from "zod"

// --- teeth (FDI) ------------------------------------------------------------
/** Permanent 11–48 and primary 51–85 teeth in FDI notation. */
export const isValidTooth = (n: number) => {
  const q = Math.floor(n / 10)
  const i = n % 10
  return (
    Number.isInteger(n) &&
    ((q >= 1 && q <= 4 && i >= 1 && i <= 8) || (q >= 5 && q <= 8 && i >= 1 && i <= 5))
  )
}
const quadrant = (q: number, count: number, reverse: boolean) => {
  const teeth = Array.from({ length: count }, (_, i) => q * 10 + i + 1)
  return reverse ? teeth.reverse() : teeth
}
/** Chart order as the dentist faces the patient: patient's right on the left. */
export const PERMANENT_TEETH = {
  upper: [...quadrant(1, 8, true), ...quadrant(2, 8, false)],
  lower: [...quadrant(4, 8, true), ...quadrant(3, 8, false)],
}
export const PRIMARY_TEETH = {
  upper: [...quadrant(5, 5, true), ...quadrant(6, 5, false)],
  lower: [...quadrant(8, 5, true), ...quadrant(7, 5, false)],
}
export const jawOfTooth = (n: number): "upper" | "lower" =>
  [1, 2, 5, 6].includes(Math.floor(n / 10)) ? "upper" : "lower"

export const TOOTH_SURFACES = ["M", "O", "D", "B", "L"] as const
export type ToothSurface = (typeof TOOTH_SURFACES)[number]
/** `general`: not tied to the mouth (veterinary services, K-044). */
export const TREATMENT_SCOPES = ["tooth", "surface", "jaw", "mouth", "general"] as const
export type TreatmentScope = (typeof TREATMENT_SCOPES)[number]
export const TOOTH_FINDING_KINDS = [
  "caries",
  "filling",
  "root_canal",
  "crown",
  "bridge",
  "implant",
  "missing",
  "fracture",
  "impacted",
] as const
export type ToothFindingKind = (typeof TOOTH_FINDING_KINDS)[number]
export const TREATMENT_EFFECTS = [
  "filling",
  "root_canal",
  "crown",
  "bridge",
  "implant",
  "missing",
] as const
export type TreatmentEffect = (typeof TREATMENT_EFFECTS)[number]
export const TREATMENT_PLAN_STATUSES = ["draft", "approved", "rejected"] as const
export const TREATMENT_ITEM_STATUSES = ["planned", "done", "cancelled"] as const

const uuid = z.uuid()
const tooth = z.number().int().refine(isValidTooth, "Geçersiz diş numarası")
const surfaces = z
  .array(z.enum(TOOTH_SURFACES))
  .max(5)
  .refine((s) => new Set(s).size === s.length, "Yüzey tekrar ediyor")
const jaw = z.enum(["upper", "lower"])
/** Kuruş, up to one billion lira. */
const price = z.number().int().min(0).max(100_000_000_000)
const label = z.string().trim().min(1).max(120)

// --- catalogue --------------------------------------------------------------
export const catalogItemSchema = z.object({
  category: label,
  name: label,
  scope: z.enum(TREATMENT_SCOPES),
  price: price.nullable().optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(1_000_000).optional(),
  effect: z.enum(TREATMENT_EFFECTS).nullable().optional(),
})
export const updateCatalogItemSchema = catalogItemSchema.partial()
export const listCatalogSchema = z.object({
  includeInactive: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
})

// --- findings ---------------------------------------------------------------
export const findingSchema = z.object({
  tooth,
  surfaces: surfaces.default([]),
  kind: z.enum(TOOTH_FINDING_KINDS),
  notes: z.string().max(1000).optional(),
})
export const updateFindingSchema = z.object({
  surfaces: surfaces.optional(),
  kind: z.enum(TOOTH_FINDING_KINDS).optional(),
  notes: z.string().max(1000).nullable().optional(),
})

// --- plans ------------------------------------------------------------------
export const treatmentPlanSchema = z.object({
  name: label,
  doctorId: uuid.optional(),
  notes: z.string().max(2000).optional(),
})
export const updateTreatmentPlanSchema = z.object({
  name: label.optional(),
  doctorId: uuid.nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  status: z.enum(TREATMENT_PLAN_STATUSES).optional(),
  version: z.number().int(),
})
/**
 * Adds one line per tooth (or one line for jaw/mouth treatments). Either a
 * catalogue entry or a free-text name; the catalogue scope decides which
 * location fields are required.
 */
export const addPlanItemsSchema = z
  .object({
    catalogId: uuid.optional(),
    name: label.optional(),
    teeth: z
      .array(tooth)
      .max(52)
      .refine((t) => new Set(t).size === t.length, "Diş tekrar ediyor")
      .optional(),
    surfaces: surfaces.optional(),
    jaw: jaw.optional(),
    /** Overrides the catalogue price (kuruş). */
    price: price.optional(),
    notes: z.string().max(1000).optional(),
    /** Performed today: lines are saved as done and a draft plan is approved. */
    done: z.boolean().optional(),
  })
  .refine((v) => !!v.catalogId || !!v.name, { message: "Tedavi seçin", path: ["catalogId"] })
/** A service performed now, without an offer (veterinary "Hizmetler", K-045). */
export const addServiceSchema = z
  .object({
    catalogId: uuid.optional(),
    name: label.optional(),
    /** Overrides the catalogue price (kuruş). */
    price: price.optional(),
    notes: z.string().max(1000).optional(),
    /** Who performed it (commission); the current user when left out. */
    doctorId: uuid.optional(),
  })
  .refine((v) => !!v.catalogId || !!v.name, { message: "Hizmet seçin", path: ["catalogId"] })
export const updatePlanItemSchema = z.object({
  status: z.enum(TREATMENT_ITEM_STATUSES).optional(),
  price: price.optional(),
  /** Kuruş off the price (K-024); at most the price. */
  discount: price.optional(),
  surfaces: surfaces.optional(),
  notes: z.string().max(1000).nullable().optional(),
})

/** Spreads a discount over the plan's planned lines in proportion to their price (K-024). */
export const planDiscountSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("percent"), value: z.number().min(0).max(100) }),
  z.object({ type: z.literal("amount"), value: price }),
])

/** Clinic-wide treatment list (Tedaviler page). `from`/`to` filter on done date when status=done, else on creation. */
export const listPlanItemsSchema = z.object({
  patientId: uuid.optional(),
  status: z.enum(TREATMENT_ITEM_STATUSES).optional(),
  planStatus: z.enum(TREATMENT_PLAN_STATUSES).optional(),
  doctorId: uuid.optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
})

export type ListPlanItemsInput = z.infer<typeof listPlanItemsSchema>
export type CatalogItemInput = z.infer<typeof catalogItemSchema>
export type UpdateCatalogItemInput = z.infer<typeof updateCatalogItemSchema>
export type ListCatalogInput = z.infer<typeof listCatalogSchema>
export type FindingInput = z.infer<typeof findingSchema>
export type UpdateFindingInput = z.infer<typeof updateFindingSchema>
export type TreatmentPlanInput = z.infer<typeof treatmentPlanSchema>
export type UpdateTreatmentPlanInput = z.infer<typeof updateTreatmentPlanSchema>
export type AddPlanItemsInput = z.infer<typeof addPlanItemsSchema>
export type UpdatePlanItemInput = z.infer<typeof updatePlanItemSchema>
export type AddServiceInput = z.infer<typeof addServiceSchema>
export type PlanDiscountInput = z.infer<typeof planDiscountSchema>

// --- default catalogue (K-020) ----------------------------------------------
/**
 * Common Turkish treatment names, copied into each new clinic. No prices and
 * no official tariff codes: the clinic fills its own prices.
 */
export const DEFAULT_TREATMENT_CATALOG: ReadonlyArray<{
  category: string
  name: string
  scope: TreatmentScope
  effect: TreatmentEffect | null
}> = (
  [
    ["Muayene ve Teşhis", "Muayene", "mouth"],
    ["Muayene ve Teşhis", "Kontrol muayenesi", "mouth"],
    ["Muayene ve Teşhis", "Konsültasyon", "mouth"],
    ["Radyoloji", "Periapikal röntgen", "tooth"],
    ["Radyoloji", "Panoramik röntgen", "mouth"],
    ["Radyoloji", "Bite-wing röntgen", "mouth"],
    ["Radyoloji", "Konik ışınlı BT (CBCT)", "jaw"],
    ["Koruyucu", "Diş taşı temizliği", "mouth"],
    ["Koruyucu", "Polisaj", "mouth"],
    ["Koruyucu", "Flor uygulaması", "mouth"],
    ["Koruyucu", "Fissür örtücü", "tooth"],
    ["Restoratif", "Kompozit dolgu", "surface", "filling"],
    ["Restoratif", "Cam iyonomer dolgu", "surface", "filling"],
    ["Restoratif", "İnley / onley", "surface", "filling"],
    ["Restoratif", "Fiber post", "tooth"],
    ["Endodonti", "Kanal tedavisi (tek kanal)", "tooth", "root_canal"],
    ["Endodonti", "Kanal tedavisi (iki kanal)", "tooth", "root_canal"],
    ["Endodonti", "Kanal tedavisi (üç kanal)", "tooth", "root_canal"],
    ["Endodonti", "Kanal tedavisi yenileme", "tooth", "root_canal"],
    ["Periodontoloji", "Subgingival küretaj", "jaw"],
    ["Periodontoloji", "Gingivektomi", "tooth"],
    ["Periodontoloji", "Flap operasyonu", "jaw"],
    ["Cerrahi", "Diş çekimi", "tooth", "missing"],
    ["Cerrahi", "Cerrahi diş çekimi", "tooth", "missing"],
    ["Cerrahi", "Gömülü diş çekimi", "tooth", "missing"],
    ["Cerrahi", "Apikal rezeksiyon", "tooth"],
    ["İmplant", "İmplant", "tooth", "implant"],
    ["İmplant", "Kemik grefti", "tooth"],
    ["İmplant", "Sinüs lifting", "jaw"],
    ["İmplant", "İmplant üstü kron", "tooth", "crown"],
    ["Protez", "Metal destekli porselen kron", "tooth", "crown"],
    ["Protez", "Zirkonyum kron", "tooth", "crown"],
    ["Protez", "E-max kron", "tooth", "crown"],
    ["Protez", "Geçici kron", "tooth"],
    ["Protez", "Tam protez", "jaw"],
    ["Protez", "Bölümlü protez", "jaw"],
    ["Protez", "Gece plağı", "jaw"],
    ["Estetik", "Ofis tipi beyazlatma", "mouth"],
    ["Estetik", "Ev tipi beyazlatma", "mouth"],
    ["Estetik", "Porselen lamina", "tooth"],
    ["Estetik", "Kompozit lamina", "tooth"],
    ["Ortodonti", "Sabit ortodontik tedavi", "mouth"],
    ["Ortodonti", "Şeffaf plak tedavisi", "mouth"],
    ["Ortodonti", "Pekiştirme apareyi", "jaw"],
    ["Pedodonti", "Süt dişi dolgusu", "surface", "filling"],
    ["Pedodonti", "Amputasyon (pulpotomi)", "tooth"],
    ["Pedodonti", "Yer tutucu", "tooth"],
  ] satisfies (
    [string, string, TreatmentScope] | [string, string, TreatmentScope, TreatmentEffect]
  )[]
).map(([category, name, scope, effect]) => ({ category, name, scope, effect: effect ?? null }))

/**
 * Patient who accepted a plan but has no upcoming appointment (K-039): the
 * front desk calls them to book the remaining treatment.
 */
export type UnscheduledTreatmentPatient = {
  patient: {
    id: string
    fileNo: number
    firstName: string
    lastName: string
    phoneE164: string | null
  }
  /** Accepted plans with planned lines. */
  plans: number
  /** Planned lines and their net total (kuruş). */
  items: number
  amount: number
  /** Oldest acceptance among those plans. */
  approvedAt: string | null
  doctorId: string | null
  doctorName: string | null
  /** Last completed appointment. */
  lastVisit: string | null
}
