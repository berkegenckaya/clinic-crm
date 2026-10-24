// Veterinary terms and helpers (K-045), in one place.
import type { ClientKind, PackageStatus, Species, VaccineKind } from "@clinic/contracts"

export const SPECIES_LABELS: Record<Species, string> = {
  cat: "Kedi",
  dog: "Köpek",
  bird: "Kuş",
  rabbit: "Tavşan",
  rodent: "Kemirgen",
  reptile: "Sürüngen",
  other: "Diğer",
}

export const ANIMAL_GENDER_LABELS = { female: "Dişi", male: "Erkek" } as const

export const CLIENT_KIND_LABELS: Record<ClientKind, string> = {
  person: "Kişi",
  organization: "Kurum",
}

/** Person: "Ahmet Yılmaz"; organisation (shelter, municipality): its name. */
export function ownerName(o: { kind: ClientKind; firstName: string; lastName: string | null }) {
  return o.kind === "organization" ? o.firstName : `${o.firstName} ${o.lastName ?? ""}`.trim()
}

type Labelled = {
  firstName: string
  lastName: string
  animal?: { species: Species } | null
  owner?: { kind: ClientKind; firstName: string; lastName: string | null } | null
}

/**
 * Vet: "Pamuk (Kedi) — Ahmet Yılmaz" (an animal's last name is a copy of its
 * owner's, so "Pamuk Yılmaz" would read as a person); dental: "Ayşe Yılmaz".
 */
export function patientLabel(p: Labelled, vet: boolean) {
  if (!vet) return `${p.firstName} ${p.lastName}`
  const species = p.animal ? ` (${SPECIES_LABELS[p.animal.species]})` : ""
  return `${p.firstName}${species}${p.owner ? ` — ${ownerName(p.owner)}` : ""}`
}

/** An appointment row carries the animal and owner beside `patient` (K-053). */
export const appointmentLabel = (
  a: { patient: Labelled; animal?: Labelled["animal"]; owner?: Labelled["owner"] },
  vet: boolean,
) => patientLabel({ ...a.patient, animal: a.animal, owner: a.owner }, vet)

/** "3 yaş", "8 aylık", "2 haftalık": young animals are counted in months or weeks. */
export function animalAge(birthDate: string, now = new Date()): string {
  const b = new Date(`${birthDate}T12:00:00`)
  let months = (now.getFullYear() - b.getFullYear()) * 12 + now.getMonth() - b.getMonth()
  if (now.getDate() < b.getDate()) months--
  if (months >= 24) return `${Math.floor(months / 12)} yaş`
  if (months >= 1) return `${months} aylık`
  const weeks = Math.max(0, Math.floor((+now - +b) / (7 * 86_400_000)))
  return weeks ? `${weeks} haftalık` : "yeni doğmuş"
}

/** "Kedi · British Shorthair" */
export function speciesLine(a: { species: Species | null; breed: string | null }) {
  return [a.species ? SPECIES_LABELS[a.species] : null, a.breed].filter(Boolean).join(" · ")
}

// --- vaccinations (K-046) ------------------------------------------------------

/** Application kinds (K-050). */
export const VACCINE_KIND_LABELS: Record<VaccineKind, string> = {
  vaccine: "Aşı",
  antiparasitic: "Parazit",
  medication: "İlaç",
  procedure: "İşlem",
}

export const PACKAGE_STATUS_LABELS: Record<PackageStatus, string> = {
  active: "Devam ediyor",
  completed: "Tamamlandı",
  cancelled: "İptal edildi",
}

/** Today in the browser, "2026-10-21". */
export const localToday = () => new Date().toLocaleDateString("en-CA")

/** Whole days from today to an ISO date; negative when past. */
export function daysFromToday(isoDay: string): number {
  const [y, m, d] = isoDay.split("-").map(Number)
  const t = new Date()
  return Math.round(
    (Date.UTC(y!, m! - 1, d!) - Date.UTC(t.getFullYear(), t.getMonth(), t.getDate())) / 86_400_000,
  )
}

/** "2/3", or "Tekrar" for a booster of a series; single shots have none. */
export function doseText(v: { dose: number | null; seriesDoses: number }) {
  if (v.seriesDoses <= 1) return null
  return v.dose ? `${v.dose}/${v.seriesDoses}` : "Tekrar"
}

/** "5 gün gecikti", "bugün", "yarın", "12 gün sonra" */
export function dueText(isoDay: string) {
  const n = daysFromToday(isoDay)
  if (n < 0) return `${-n} gün gecikti`
  if (n === 0) return "bugün"
  if (n === 1) return "yarın"
  return `${n} gün sonra`
}

/** "Kedi, köpek" or "Tüm türler". */
export function speciesList(species: Species[]) {
  if (!species.length) return "Tüm türler"
  return species
    .map((s, i) => (i ? SPECIES_LABELS[s].toLocaleLowerCase("tr") : SPECIES_LABELS[s]))
    .join(", ")
}

/** "3 doz, 21 gün arayla · sonra 365 günde bir" */
export function scheduleText(t: {
  seriesDoses: number
  seriesIntervalDays: number | null
  boosterDays: number | null
}) {
  const series =
    t.seriesDoses > 1 ? `${t.seriesDoses} doz, ${t.seriesIntervalDays} gün arayla` : "Tek doz"
  const booster = t.boosterDays
    ? `${t.seriesDoses > 1 ? "sonra " : ""}${t.boosterDays} günde bir`
    : "tekrar yok"
  return `${series} · ${booster}`
}

// --- examinations (V3a, K-051) ---------------------------------------------------

/** "4,2", "38,5": comma or dot; empty = null, malformed = NaN. */
export function parseDecimal(text: string): number | null {
  const t = text.trim().replace(",", ".")
  if (!t) return null
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN
}

/** Number shown in a form input ("4,25"). */
export const decimalInput = (n: number | null | undefined) =>
  n == null ? "" : n.toLocaleString("tr-TR", { maximumFractionDigits: 2, useGrouping: false })

export const formatKg = (n: number) =>
  `${n.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} kg`

/** "4,2 kg · 38,9 °C · Nabız 180 · Solunum 30 · VKS 5/9" */
export function vitalsText(v: {
  weightKg: number | null
  temperatureC: number | null
  heartRate: number | null
  respiratoryRate: number | null
  bodyCondition: number | null
}) {
  return [
    v.weightKg != null ? formatKg(v.weightKg) : null,
    v.temperatureC != null ? `${v.temperatureC.toLocaleString("tr-TR")} °C` : null,
    v.heartRate != null ? `Nabız ${v.heartRate}` : null,
    v.respiratoryRate != null ? `Solunum ${v.respiratoryRate}` : null,
    v.bodyCondition != null ? `VKS ${v.bodyCondition}/9` : null,
  ]
    .filter(Boolean)
    .join(" · ")
}

/** "3 damla · Günde 2 · 7 gün" */
export function prescriptionLineText(l: {
  dose: string | null
  frequency: string | null
  duration: string | null
}) {
  return [l.dose, l.frequency, l.duration].filter(Boolean).join(" · ")
}
