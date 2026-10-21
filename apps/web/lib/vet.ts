// Veterinary terms and helpers (K-045), in one place.
import type { ClientKind, Species } from "@clinic/contracts"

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
