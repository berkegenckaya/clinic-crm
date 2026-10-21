import { z } from "zod"
import type { MessageVars } from "./messaging.js"

// --- veterinary: owners and animals (K-045) ----------------------------------
export const SPECIES = ["cat", "dog", "bird", "rabbit", "rodent", "reptile", "other"] as const
export type Species = (typeof SPECIES)[number]
/** A person, or an organisation such as a shelter or municipality. */
export const CLIENT_KINDS = ["person", "organization"] as const
export type ClientKind = (typeof CLIENT_KINDS)[number]

const uuid = z.uuid()
const name = z.string().trim().min(1).max(120)
const text = (max: number) => z.string().trim().max(max)

const clientFields = z.object({
  kind: z.enum(CLIENT_KINDS).default("person"),
  /** Organisation name when kind = organization. */
  firstName: name,
  lastName: name.optional(),
  phone: z.string().max(32).optional(),
  email: z.email().max(254).optional(),
  nationalId: z
    .string()
    .regex(/^[1-9]\d{10}$/, "TC kimlik no 11 haneli olmalı")
    .optional(),
  address: text(500).optional(),
  notes: text(5000).optional(),
  kvkkConsent: z.boolean().optional(),
  marketingConsent: z.boolean().optional(),
})
const personHasLastName = (v: { kind?: ClientKind; lastName?: string | null }) =>
  v.kind === "organization" || !!v.lastName
const lastNameError = { message: "Soyad gerekli", path: ["lastName"] }

export const clientSchema = clientFields.refine(personHasLastName, lastNameError)
// Optional fields accept null on update so a value can be cleared.
const f = clientFields.shape
export const updateClientSchema = z.object({
  kind: f.kind.unwrap().optional(),
  firstName: name.optional(),
  lastName: name.nullable().optional(),
  phone: f.phone.unwrap().nullable().optional(),
  email: f.email.unwrap().nullable().optional(),
  nationalId: f.nationalId.unwrap().nullable().optional(),
  address: f.address.unwrap().nullable().optional(),
  notes: f.notes.unwrap().nullable().optional(),
  kvkkConsent: z.boolean().optional(),
  marketingConsent: z.boolean().optional(),
  version: z.number().int(),
})
export const listClientsSchema = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})

const animalFields = z.object({
  name,
  species: z.enum(SPECIES),
  breed: text(80).optional(),
  color: text(80).optional(),
  gender: z.enum(["female", "male"]).optional(),
  neutered: z.boolean().default(false),
  birthDate: z.iso.date().optional(),
  /** ISO 11784 chips are 15 digits; older ones are shorter or alphanumeric. */
  microchipNo: z
    .string()
    .trim()
    .regex(/^[0-9A-Za-z]{6,20}$/, "Geçersiz mikroçip numarası")
    .optional(),
  /** Short warnings on the patient header: "Isırır", "Penisilin alerjisi" … */
  alerts: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
  notes: text(5000).optional(),
})
/** Animal fields of the new-animal and edit forms. */
export const animalSchema = animalFields
/** New animal with an existing owner (`clientId`) or a new one (`client`). */
export const createAnimalSchema = animalFields
  .extend({ clientId: uuid.optional(), client: clientSchema.optional() })
  .refine((v) => !!v.clientId !== !!v.client, {
    message: "Sahip seçin",
    path: ["clientId"],
  })
const a = animalFields.shape
export const updateAnimalSchema = z.object({
  name: name.optional(),
  species: a.species.optional(),
  breed: a.breed.unwrap().nullable().optional(),
  color: a.color.unwrap().nullable().optional(),
  gender: a.gender.unwrap().nullable().optional(),
  neutered: z.boolean().optional(),
  birthDate: a.birthDate.unwrap().nullable().optional(),
  microchipNo: a.microchipNo.unwrap().nullable().optional(),
  alerts: a.alerts.unwrap().optional(),
  notes: a.notes.unwrap().nullable().optional(),
  /** Moves the animal to another owner. */
  clientId: uuid.optional(),
  deceased: z.boolean().optional(),
  /** The patient's version (optimistic lock). */
  version: z.number().int(),
})

export type ClientInput = z.infer<typeof clientSchema>
export type UpdateClientInput = z.infer<typeof updateClientSchema>
export type ListClientsInput = z.infer<typeof listClientsSchema>
export type CreateAnimalInput = z.infer<typeof createAnimalSchema>
export type UpdateAnimalInput = z.infer<typeof updateAnimalSchema>

// --- vaccinations (K-046) ------------------------------------------------------
const day = z.iso.date()
const days = (max: number) => z.number().int().min(1).max(max)

const vaccineTypeFields = z.object({
  name,
  /** Empty = every species. */
  species: z.array(z.enum(SPECIES)).max(SPECIES.length).default([]),
  seriesDoses: z.number().int().min(1).max(6).default(1),
  seriesIntervalDays: days(365).nullable().default(null),
  boosterDays: days(1825).nullable().default(null),
  /** Price list entry charged when the vaccine is given. */
  catalogId: uuid.nullable().default(null),
  isActive: z.boolean().default(true),
})
const seriesHasInterval = (v: { seriesDoses?: number; seriesIntervalDays?: number | null }) =>
  (v.seriesDoses ?? 1) === 1 || !!v.seriesIntervalDays
const seriesError = { message: "Seri aralığı gerekli", path: ["seriesIntervalDays"] }
export const vaccineTypeSchema = vaccineTypeFields.refine(seriesHasInterval, seriesError)
const vt = vaccineTypeFields.shape
export const updateVaccineTypeSchema = z
  .object({
    name: name.optional(),
    species: vt.species.unwrap().optional(),
    seriesDoses: vt.seriesDoses.unwrap().optional(),
    seriesIntervalDays: vt.seriesIntervalDays.unwrap().optional(),
    boosterDays: vt.boosterDays.unwrap().optional(),
    catalogId: vt.catalogId.unwrap().optional(),
    isActive: z.boolean().optional(),
  })
  .refine(seriesHasInterval, seriesError)

const vaccinationFields = {
  givenOn: day,
  /** Dose of the first series; null = booster or single shot. */
  dose: z.number().int().min(1).max(6).nullable(),
  /** Null: no reminder. */
  nextDueOn: day.nullable(),
  lotNo: text(60),
  manufacturer: text(80),
  notes: text(1000),
  doctorId: uuid,
}
/**
 * A vaccine given now. Left-out dose and next date are worked out from the
 * vaccine type and the animal's previous dose (`suggestDose`, `nextDueDate`).
 */
export const vaccinationSchema = z
  .object({
    vaccineTypeId: uuid.optional(),
    /** A vaccine outside the list (no series, no reminder unless `nextDueOn`). */
    name: name.optional(),
    givenOn: vaccinationFields.givenOn.optional(),
    dose: vaccinationFields.dose.optional(),
    nextDueOn: vaccinationFields.nextDueOn.optional(),
    lotNo: vaccinationFields.lotNo.optional(),
    manufacturer: vaccinationFields.manufacturer.optional(),
    notes: vaccinationFields.notes.optional(),
    /** Who gave it; the current member when left out. */
    doctorId: vaccinationFields.doctorId.optional(),
    /** Adds the type's service as performed (K-046: on by default). */
    charge: z.boolean().default(true),
  })
  .refine((v) => !!v.vaccineTypeId !== !!v.name, { message: "Aşı seçin", path: ["vaccineTypeId"] })
export const updateVaccinationSchema = z.object({
  givenOn: vaccinationFields.givenOn.optional(),
  dose: vaccinationFields.dose.optional(),
  nextDueOn: vaccinationFields.nextDueOn.optional(),
  lotNo: vaccinationFields.lotNo.nullable().optional(),
  manufacturer: vaccinationFields.manufacturer.nullable().optional(),
  notes: vaccinationFields.notes.nullable().optional(),
  doctorId: vaccinationFields.doctorId.optional(),
})
export const listVaccineTypesSchema = z.object({
  includeInactive: z
    .enum(["true", "false"])
    .optional()
    .transform((v) => v === "true"),
})
/** overdue: past due (up to a year); week / month: due from today on; all: both. */
export const DUE_WINDOWS = ["overdue", "week", "month", "all"] as const
export type DueWindow = (typeof DUE_WINDOWS)[number]
export const listDueVaccinationsSchema = z.object({
  window: z.enum(DUE_WINDOWS).default("all"),
  species: z.enum(SPECIES).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
})

export type VaccineTypeInput = z.infer<typeof vaccineTypeSchema>
export type UpdateVaccineTypeInput = z.infer<typeof updateVaccineTypeSchema>
export type VaccinationInput = z.infer<typeof vaccinationSchema>
export type UpdateVaccinationInput = z.infer<typeof updateVaccinationSchema>
export type ListVaccineTypesInput = z.infer<typeof listVaccineTypesSchema>
export type ListDueVaccinationsInput = z.infer<typeof listDueVaccinationsSchema>

export type VaccineType = {
  id: string
  name: string
  species: Species[]
  seriesDoses: number
  seriesIntervalDays: number | null
  boosterDays: number | null
  catalogId: string | null
  /** Price of the linked service (kuruş), null when none or unpriced. */
  price: number | null
  isActive: boolean
  sortOrder: number
}

export type Vaccination = {
  id: string
  patientId: string
  vaccineTypeId: string | null
  name: string
  dose: number | null
  seriesDoses: number
  givenOn: string
  nextDueOn: string | null
  /** A later dose of the same vaccine closed this one's reminder. */
  superseded: boolean
  lotNo: string | null
  manufacturer: string | null
  notes: string | null
  doctorId: string | null
  doctorName: string | null
  planItemId: string | null
  createdAt: string
}

export type DueVaccination = {
  id: string
  name: string
  nextDueOn: string
  /** Negative: overdue by that many days. */
  daysLeft: number
  patient: { id: string; fileNo: number; name: string; species: Species | null }
  owner: { id: string; name: string; phoneE164: string | null } | null
  /** Next appointment from today on, if any. */
  nextAppointmentAt: string | null
  /** Template values for the "Hatırlat" button: owner, animal, vaccine, date. */
  vars: MessageVars
  /** Last reminder about this due date (prepared or sent). */
  lastMessageAt: string | null
}

export type DueVaccinations = {
  rows: DueVaccination[]
  total: number
  counts: Record<Exclude<DueWindow, "all">, number>
}

/**
 * Common vaccines and antiparasitic treatments, copied into a vet clinic on
 * first use and linked to the default price list by name. Intervals are the
 * usual Turkish practice; the clinic adjusts them.
 */
export const DEFAULT_VACCINE_TYPES: ReadonlyArray<{
  name: string
  species: Species[]
  seriesDoses: number
  seriesIntervalDays: number | null
  boosterDays: number | null
  catalogName: string
}> = [
  {
    name: "Karma (köpek)",
    species: ["dog"],
    seriesDoses: 3,
    seriesIntervalDays: 21,
    boosterDays: 365,
    catalogName: "Karma aşı (köpek)",
  },
  {
    name: "Karma (kedi)",
    species: ["cat"],
    seriesDoses: 3,
    seriesIntervalDays: 21,
    boosterDays: 365,
    catalogName: "Karma aşı (kedi)",
  },
  {
    name: "Kuduz",
    species: ["dog", "cat"],
    seriesDoses: 1,
    seriesIntervalDays: null,
    boosterDays: 365,
    catalogName: "Kuduz aşısı",
  },
  {
    name: "Bronşin (kennel cough)",
    species: ["dog"],
    seriesDoses: 1,
    seriesIntervalDays: null,
    boosterDays: 365,
    catalogName: "Bronşin (kennel cough) aşısı",
  },
  {
    name: "Lösemi (FeLV)",
    species: ["cat"],
    seriesDoses: 2,
    seriesIntervalDays: 21,
    boosterDays: 365,
    catalogName: "Lösemi (FeLV) aşısı",
  },
  {
    name: "İç parazit",
    species: ["dog", "cat"],
    seriesDoses: 1,
    seriesIntervalDays: null,
    boosterDays: 90,
    catalogName: "İç parazit uygulaması",
  },
  {
    name: "Dış parazit",
    species: ["dog", "cat"],
    seriesDoses: 1,
    seriesIntervalDays: null,
    boosterDays: 30,
    catalogName: "Dış parazit uygulaması",
  },
]

type Series = { seriesDoses: number; seriesIntervalDays: number | null; boosterDays: number | null }

/** "2026-10-21" + 21 → "2026-11-11" (calendar days, no time zone). */
export function addCalendarDays(isoDay: string, n: number): string {
  const d = new Date(`${isoDay}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/**
 * Dose of a new shot given the animal's last one of the same vaccine: the
 * next dose while the first series runs, then null (booster).
 */
export function suggestDose(
  type: Pick<Series, "seriesDoses">,
  previous: { dose: number | null } | null,
): number | null {
  if (type.seriesDoses <= 1) return null
  if (!previous) return 1
  return previous.dose && previous.dose < type.seriesDoses ? previous.dose + 1 : null
}

/** Next series dose, else the booster, else none. */
export function nextDueDate(type: Series, dose: number | null, givenOn: string): string | null {
  if (dose && dose < type.seriesDoses && type.seriesIntervalDays)
    return addCalendarDays(givenOn, type.seriesIntervalDays)
  return type.boosterDays ? addCalendarDays(givenOn, type.boosterDays) : null
}
