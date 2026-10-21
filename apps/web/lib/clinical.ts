import type {
  ToothFindingKind,
  ToothSurface,
  TreatmentEffect,
  TreatmentScope,
} from "@clinic/contracts"

export type CatalogItem = {
  id: string
  category: string
  name: string
  scope: TreatmentScope
  /** Kuruş; null = not priced yet. */
  price: number | null
  currency: string
  isActive: boolean
  sortOrder: number
  effect: TreatmentEffect | null
}

export type Finding = {
  id: string
  tooth: number
  surfaces: ToothSurface[]
  kind: ToothFindingKind
  notes: string | null
  createdAt: string
}

export type PlanStatus = "draft" | "approved" | "rejected"
export type ItemStatus = "planned" | "done" | "cancelled"

export type PlanItem = {
  id: string
  planId: string
  catalogId: string | null
  name: string
  tooth: number | null
  surfaces: ToothSurface[]
  jaw: "upper" | "lower" | null
  price: number
  /** Kuruş off the price (K-024). */
  discount: number
  currency: string
  status: ItemStatus
  doneAt: string | null
  effect: TreatmentEffect | null
  /** Who performed it; present on list/plan views, not on write responses. */
  doneByName?: string | null
  notes: string | null
}

export type TreatmentPlan = {
  id: string
  patientId: string
  name: string
  status: PlanStatus
  doctorId: string | null
  doctorName: string | null
  notes: string | null
  approvedAt: string | null
  version: number
  createdAt: string
  items: PlanItem[]
}

export const FINDING_LABELS: Record<ToothFindingKind, string> = {
  caries: "Çürük",
  filling: "Dolgu",
  root_canal: "Kanal tedavili",
  crown: "Kron",
  bridge: "Köprü",
  implant: "İmplant",
  missing: "Eksik diş",
  fracture: "Kırık",
  impacted: "Gömülü",
}

/** Findings that only make sense on surfaces (others apply to the whole tooth). */
export const SURFACE_FINDINGS: ReadonlySet<ToothFindingKind> = new Set([
  "caries",
  "filling",
  "fracture",
])

/** Theme tokens only: findings red/orange/slate, treatments blue (planned) / green (done). */
export const FINDING_COLOR: Record<ToothFindingKind, string> = {
  caries: "var(--chart-4)",
  fracture: "var(--chart-3)",
  filling: "var(--chart-5)",
  root_canal: "var(--chart-5)",
  crown: "var(--chart-5)",
  bridge: "var(--chart-5)",
  implant: "var(--chart-5)",
  missing: "var(--muted-foreground)",
  impacted: "var(--muted-foreground)",
}
export const PLANNED_COLOR = "var(--chart-1)"
export const DONE_COLOR = "var(--chart-2)"

/** Catalogue setting: what the chart shows once the treatment is done. */
export const EFFECT_LABELS: Record<TreatmentEffect, string> = {
  filling: "Dolgu (çürüğü kaldırır)",
  root_canal: "Kanal tedavili",
  crown: "Kron",
  bridge: "Köprü",
  implant: "İmplant",
  missing: "Eksik diş (çekim)",
}

export const SURFACE_LABELS: Record<ToothSurface, string> = {
  M: "Mezial",
  O: "Okluzal / insizal",
  D: "Distal",
  B: "Bukkal / labial",
  L: "Lingual / palatinal",
}

export const SCOPE_LABELS: Record<TreatmentScope, string> = {
  tooth: "Diş",
  surface: "Yüzey",
  jaw: "Çene",
  mouth: "Ağız",
  general: "Genel",
}

export const PLAN_STATUS_LABELS: Record<PlanStatus, string> = {
  draft: "Teklif",
  approved: "Kabul etti",
  rejected: "Kabul etmedi",
}

export const ITEM_STATUS_LABELS: Record<ItemStatus, string> = {
  planned: "Planlandı",
  done: "Yapıldı",
  cancelled: "İptal",
}

export const JAW_LABELS = { upper: "Üst çene", lower: "Alt çene" } as const

const money = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" })
/** Kuruş → "₺1.250,00". */
export const formatMoney = (kurus: number) => money.format(kurus / 100)

/** What the patient pays for a line: price minus discount (K-024). */
export const itemNet = (i: { price: number; discount: number }) => i.price - i.discount

/** "1.250,50" / "1250.5" / "1250" → kuruş; null when empty or invalid. */
export function parseMoney(text: string): number | null {
  let s = text.replace(/[₺\s]/g, "")
  if (!s) return null
  // Turkish style uses "." for thousands and "," for decimals.
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".")
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "")
  const n = Number(s)
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null
}

/** Kuruş → "1250,50" for an input field. */
export const moneyInput = (kurus: number | null) =>
  kurus === null ? "" : (kurus / 100).toFixed(2).replace(".", ",").replace(/,00$/, "")

export const surfacesText = (s: readonly string[]) => s.join("")

export function itemLocation(i: Pick<PlanItem, "tooth" | "surfaces" | "jaw">): string {
  if (i.tooth)
    return i.surfaces.length ? `${i.tooth} · ${surfacesText(i.surfaces)}` : String(i.tooth)
  if (i.jaw) return JAW_LABELS[i.jaw]
  return "Tüm ağız"
}
