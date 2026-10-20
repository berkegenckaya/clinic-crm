import { z } from "zod"

/**
 * Standard dental medical history (K-021). Stored append-only as jsonb in
 * `patient_anamnesis`; the latest row is the current one. Labels live in the
 * web app; these keys are the stored values.
 */
export const ANAMNESIS_CONDITIONS = [
  "heart_disease",
  "hypertension",
  "diabetes",
  "bleeding_disorder",
  "asthma",
  "epilepsy",
  "hepatitis",
  "hiv",
  "kidney_disease",
  "liver_disease",
  "thyroid",
  "osteoporosis",
  "cancer",
  "radiotherapy",
  "rheumatic_fever",
  "psychiatric",
] as const
export type AnamnesisCondition = (typeof ANAMNESIS_CONDITIONS)[number]

export const ANAMNESIS_ALLERGIES = [
  "penicillin",
  "local_anesthetic",
  "nsaid",
  "latex",
  "other_drug",
] as const
export type AnamnesisAllergy = (typeof ANAMNESIS_ALLERGIES)[number]

// Older rows (demo data) may hold null for an empty field; treat it as empty.
const text = (max: number) =>
  z.preprocess((v) => (v === null ? undefined : v), z.string().trim().max(max).optional())
const unique = <T extends string>(values: readonly [T, ...T[]]) =>
  z
    .array(z.enum(values))
    .refine((v) => new Set(v).size === v.length, "Tekrar ediyor")
    .default([])

export const anamnesisSchema = z.object({
  conditions: unique(ANAMNESIS_CONDITIONS),
  otherConditions: text(1000),
  allergies: unique(ANAMNESIS_ALLERGIES),
  otherAllergies: text(500),
  medications: text(1000),
  /** Blood thinners (warfarin, aspirin, NOAC…): bleeding risk in surgery. */
  anticoagulant: z.boolean().default(false),
  /** Bisphosphonates / antiresorptives: osteonecrosis risk in extractions. */
  bisphosphonate: z.boolean().default(false),
  pregnant: z.boolean().default(false),
  breastfeeding: z.boolean().default(false),
  smoker: z.boolean().default(false),
  alcohol: z.boolean().default(false),
  surgeries: text(1000),
  notes: text(2000),
})

export type AnamnesisInput = z.input<typeof anamnesisSchema>
export type AnamnesisData = z.output<typeof anamnesisSchema>
