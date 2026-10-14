import type { AnamnesisAllergy, AnamnesisCondition, AnamnesisData } from "@clinic/contracts"

export const CONDITION_LABELS: Record<AnamnesisCondition, string> = {
  heart_disease: "Kalp hastalığı",
  hypertension: "Yüksek tansiyon",
  diabetes: "Diyabet",
  bleeding_disorder: "Kanama bozukluğu",
  asthma: "Astım / KOAH",
  epilepsy: "Epilepsi",
  hepatitis: "Hepatit",
  hiv: "HIV",
  kidney_disease: "Böbrek hastalığı",
  liver_disease: "Karaciğer hastalığı",
  thyroid: "Tiroid hastalığı",
  osteoporosis: "Osteoporoz",
  cancer: "Kanser",
  radiotherapy: "Baş-boyun radyoterapisi",
  rheumatic_fever: "Romatizmal ateş",
  psychiatric: "Psikiyatrik tedavi",
}

export const ALLERGY_LABELS: Record<AnamnesisAllergy, string> = {
  penicillin: "Penisilin",
  local_anesthetic: "Lokal anestezik",
  nsaid: "Ağrı kesici (NSAİİ)",
  latex: "Lateks",
  other_drug: "Diğer ilaç",
}

export const HABIT_LABELS = {
  anticoagulant: "Kan sulandırıcı kullanıyor",
  bisphosphonate: "Bifosfonat / kemik ilacı kullanıyor",
  pregnant: "Gebe",
  breastfeeding: "Emziriyor",
  smoker: "Sigara kullanıyor",
  alcohol: "Düzenli alkol",
} as const
export type AnamnesisFlag = keyof typeof HABIT_LABELS

export const EMPTY_ANAMNESIS: AnamnesisData = {
  conditions: [],
  allergies: [],
  anticoagulant: false,
  bisphosphonate: false,
  pregnant: false,
  breastfeeding: false,
  smoker: false,
  alcohol: false,
}

export type AnamnesisAlert = { label: string; level: "danger" | "warning" }

const DANGER_CONDITIONS = new Set<AnamnesisCondition>([
  "heart_disease",
  "bleeding_disorder",
  "radiotherapy",
])
const QUIET_CONDITIONS = new Set<AnamnesisCondition>(["thyroid", "psychiatric"])

/** What the treating dentist must see before touching the patient. */
export function anamnesisAlerts(d: AnamnesisData): AnamnesisAlert[] {
  const alerts: AnamnesisAlert[] = []
  for (const a of d.allergies)
    alerts.push({ label: `${ALLERGY_LABELS[a]} alerjisi`, level: "danger" })
  if (d.otherAllergies) alerts.push({ label: `Alerji: ${d.otherAllergies}`, level: "danger" })
  if (d.anticoagulant) alerts.push({ label: "Kan sulandırıcı", level: "danger" })
  if (d.bisphosphonate) alerts.push({ label: "Bifosfonat", level: "danger" })
  if (d.pregnant) alerts.push({ label: "Gebe", level: "danger" })
  for (const c of d.conditions) {
    if (QUIET_CONDITIONS.has(c)) continue
    alerts.push({
      label: CONDITION_LABELS[c],
      level: DANGER_CONDITIONS.has(c) ? "danger" : "warning",
    })
  }
  if (d.breastfeeding) alerts.push({ label: "Emziriyor", level: "warning" })
  return alerts.sort((a, b) => (a.level === b.level ? 0 : a.level === "danger" ? -1 : 1))
}
