import { z } from "zod"
import type { MessageVars, ReminderState } from "./messaging.js"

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
/** What an application type is (K-050); only vaccines go on the vaccine card. */
export const VACCINE_KINDS = ["vaccine", "antiparasitic", "medication", "procedure"] as const
export type VaccineKind = (typeof VACCINE_KINDS)[number]

const day = z.iso.date()
const days = (max: number) => z.number().int().min(1).max(max)

const vaccineTypeFields = z.object({
  name,
  kind: z.enum(VACCINE_KINDS).default("vaccine"),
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
    kind: vt.kind.unwrap().optional(),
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
  expiresOn: day,
  manufacturer: text(80),
  notes: text(1000),
  doctorId: uuid,
}
/**
 * A vaccine or other application given now. Left-out dose and next date are
 * worked out from the type and the animal's previous dose (`suggestDose`,
 * `nextDueDate`). A stock product (K-050) brings its type and is taken out of
 * stock.
 */
export const vaccinationSchema = z
  .object({
    /** Defaults to the product's type. */
    vaccineTypeId: uuid.optional(),
    /** Outside the list (no series, no reminder unless `nextDueOn`). */
    name: name.optional(),
    inventoryItemId: uuid.optional(),
    /** Units taken out of stock (default 1). */
    quantity: z
      .number()
      .positive()
      .max(1000)
      .refine((n) => Math.round(n * 100) === n * 100, "En çok iki ondalık")
      .optional(),
    givenOn: vaccinationFields.givenOn.optional(),
    dose: vaccinationFields.dose.optional(),
    nextDueOn: vaccinationFields.nextDueOn.optional(),
    lotNo: vaccinationFields.lotNo.optional(),
    expiresOn: vaccinationFields.expiresOn.optional(),
    manufacturer: vaccinationFields.manufacturer.optional(),
    notes: vaccinationFields.notes.optional(),
    /** Who gave it; the current member when left out. */
    doctorId: vaccinationFields.doctorId.optional(),
    /** Given during this examination (K-051). */
    visitId: uuid.optional(),
    /** Adds the type's service as performed (K-046: on by default). */
    charge: z.boolean().default(true),
    /**
     * Fills the first open item of the same type in the animal's active
     * package instead of charging (K-050: on by default).
     */
    fromPackage: z.boolean().default(true),
  })
  .refine((v) => !(v.vaccineTypeId && v.name), { message: "Aşı seçin", path: ["vaccineTypeId"] })
  .refine((v) => !!(v.vaccineTypeId || v.name || v.inventoryItemId), {
    message: "Ürün ya da tür seçin",
    path: ["vaccineTypeId"],
  })
export const updateVaccinationSchema = z.object({
  givenOn: vaccinationFields.givenOn.optional(),
  dose: vaccinationFields.dose.optional(),
  nextDueOn: vaccinationFields.nextDueOn.optional(),
  lotNo: vaccinationFields.lotNo.nullable().optional(),
  expiresOn: vaccinationFields.expiresOn.nullable().optional(),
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
export const DUE_WINDOWS = ["overdue", "week", "month", "remind_again", "all"] as const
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
  kind: VaccineKind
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
  /** Null for a type deleted since or a vaccine outside the list. */
  kind: VaccineKind | null
  name: string
  dose: number | null
  seriesDoses: number
  givenOn: string
  nextDueOn: string | null
  /** A later dose of the same vaccine closed this one's reminder. */
  superseded: boolean
  lotNo: string | null
  expiresOn: string | null
  manufacturer: string | null
  notes: string | null
  doctorId: string | null
  doctorName: string | null
  planItemId: string | null
  inventoryItemId: string | null
  inventoryItemName: string | null
  /** The package item it filled (no separate charge). */
  package: { id: string; name: string } | null
  /** The examination it was given in (K-051). */
  visitId: string | null
  createdAt: string
}

export type DueVaccination = {
  /** The vaccination, or the package item for `source: "package"`. */
  id: string
  /** A package's open item (K-050) or a shot's next due date. */
  source: "vaccination" | "package"
  packageName: string | null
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
  reminderCount: number
  /** Repeat rule (V2.1); `scheduled` when an appointment is booked. */
  reminderState: ReminderState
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
  kind: VaccineKind
  species: Species[]
  seriesDoses: number
  seriesIntervalDays: number | null
  boosterDays: number | null
  catalogName: string | null
}> = [
  {
    name: "Karma (köpek)",
    kind: "vaccine",
    species: ["dog"],
    seriesDoses: 3,
    seriesIntervalDays: 21,
    boosterDays: 365,
    catalogName: "Karma aşı (köpek)",
  },
  {
    name: "Karma (kedi)",
    kind: "vaccine",
    species: ["cat"],
    seriesDoses: 3,
    seriesIntervalDays: 21,
    boosterDays: 365,
    catalogName: "Karma aşı (kedi)",
  },
  {
    name: "Kuduz",
    kind: "vaccine",
    species: ["dog", "cat"],
    seriesDoses: 1,
    seriesIntervalDays: null,
    boosterDays: 365,
    catalogName: "Kuduz aşısı",
  },
  {
    name: "Bronşin (kennel cough)",
    kind: "vaccine",
    species: ["dog"],
    seriesDoses: 1,
    seriesIntervalDays: null,
    boosterDays: 365,
    catalogName: "Bronşin (kennel cough) aşısı",
  },
  {
    name: "Lösemi (FeLV)",
    kind: "vaccine",
    species: ["cat"],
    seriesDoses: 2,
    seriesIntervalDays: 21,
    boosterDays: 365,
    catalogName: "Lösemi (FeLV) aşısı",
  },
  {
    name: "İç parazit",
    kind: "antiparasitic",
    species: ["dog", "cat"],
    seriesDoses: 1,
    seriesIntervalDays: null,
    boosterDays: 90,
    catalogName: "İç parazit uygulaması",
  },
  {
    name: "Dış parazit",
    kind: "antiparasitic",
    species: ["dog", "cat"],
    seriesDoses: 1,
    seriesIntervalDays: null,
    boosterDays: 30,
    catalogName: "Dış parazit uygulaması",
  },
  {
    name: "Ağrı kesici",
    kind: "medication",
    species: [],
    seriesDoses: 1,
    seriesIntervalDays: null,
    boosterDays: null,
    catalogName: null,
  },
  {
    name: "Antibiyotik",
    kind: "medication",
    species: [],
    seriesDoses: 1,
    seriesIntervalDays: null,
    boosterDays: null,
    catalogName: null,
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

// --- packages (K-050) ----------------------------------------------------------
export const PACKAGE_STATUSES = ["active", "completed", "cancelled"] as const
export type PackageStatus = (typeof PACKAGE_STATUSES)[number]

const kurus = z.number().int().min(0).max(100_000_000_000)

/** A template is replaced as a whole when edited. */
export const packageTemplateSchema = z.object({
  name,
  species: z.array(z.enum(SPECIES)).max(SPECIES.length).default([]),
  /** The service sold; its price is the package price. */
  catalogId: uuid,
  isActive: z.boolean().default(true),
  items: z
    .array(
      z.object({
        vaccineTypeId: uuid,
        /** Days after the package starts. */
        offsetDays: z.number().int().min(0).max(730),
        /** Part of the price kept if cancelled after this item (kuruş). */
        share: kurus.default(0),
      }),
    )
    .min(1, "En az bir uygulama ekleyin")
    .max(20),
})
export const sellPackageSchema = z.object({
  templateId: uuid,
  /** Defaults to today. */
  startedOn: day.optional(),
  doctorId: uuid.optional(),
})

export type PackageTemplateInput = z.infer<typeof packageTemplateSchema>
export type SellPackageInput = z.infer<typeof sellPackageSchema>

export type PackageTemplate = {
  id: string
  name: string
  species: Species[]
  catalogId: string
  catalogName: string
  /** The service's price (kuruş); null when unpriced. */
  price: number | null
  isActive: boolean
  items: { vaccineTypeId: string; name: string; offsetDays: number; share: number }[]
}

export type PatientPackage = {
  id: string
  patientId: string
  name: string
  /** Sale price (kuruş). */
  price: number
  startedOn: string
  status: PackageStatus
  planItemId: string | null
  cancelledAt: string | null
  /** Part of the price kept: given items' shares (all of it unless cancelled). */
  kept: number
  items: {
    id: string
    vaccineTypeId: string | null
    name: string
    position: number
    dueOn: string
    share: number
    vaccinationId: string | null
    givenOn: string | null
  }[]
}

/**
 * Splits `total` over items in proportion to `weights` (equal when all are
 * zero); rounding goes to the last item so the parts add up exactly.
 */
export function splitShares(total: number, weights: number[]): number[] {
  if (!weights.length) return []
  const sum = weights.reduce((a, b) => a + b, 0)
  const w = sum > 0 ? weights : weights.map(() => 1)
  const wSum = sum > 0 ? sum : weights.length
  const parts = w.map((x) => Math.floor((total * x) / wSum))
  parts[parts.length - 1]! += total - parts.reduce((a, b) => a + b, 0)
  return parts
}

// --- examinations and prescriptions (V3a, K-051) ------------------------------

/** At most `places` decimals (kg 0.01, °C 0.1). */
const decimals = (n: number, places: number) =>
  Math.abs(Math.round(n * 10 ** places) - n * 10 ** places) < 1e-6
const note = (max: number) => text(max).nullable().optional()

const visitFields = z.object({
  /** Defaults to now. */
  visitedAt: z.iso.datetime({ offset: true }).optional(),
  /** The examining vet; the current member when left out. */
  doctorId: uuid.optional(),
  weightKg: z
    .number()
    .positive()
    .max(9999.99)
    .refine((n) => decimals(n, 2), "En çok iki ondalık")
    .nullable()
    .optional(),
  temperatureC: z
    .number()
    .min(25)
    .max(45)
    .refine((n) => decimals(n, 1), "En çok bir ondalık")
    .nullable()
    .optional(),
  heartRate: z.number().int().min(1).max(600).nullable().optional(),
  respiratoryRate: z.number().int().min(1).max(300).nullable().optional(),
  /** Body condition score (VKS), 1–9. */
  bodyCondition: z.number().int().min(1).max(9).nullable().optional(),
  /** Şikayet / anamnez. */
  complaint: note(5000),
  /** Muayene bulguları. */
  findings: note(5000),
  diagnosis: note(300),
  /** Tedavi planı / not. */
  plan: note(5000),
})
/** A new examination; `charge` adds the clinic's examination service (K-051: on by default). */
export const visitSchema = visitFields.extend({ charge: z.boolean().default(true) })
export const updateVisitSchema = visitFields

export const prescriptionLineSchema = z.object({
  name: z.string().trim().min(1).max(120),
  /** Picked from stock (name only; a prescription is not taken out of stock). */
  inventoryItemId: uuid.nullable().optional(),
  dose: note(60),
  frequency: note(60),
  duration: note(60),
  instructions: note(300),
})
export const prescriptionSchema = z.object({
  visitId: uuid.optional(),
  /** Defaults to today. */
  issuedOn: day.optional(),
  doctorId: uuid.optional(),
  items: z.array(prescriptionLineSchema).min(1).max(30),
  notes: note(1000),
})
export const updatePrescriptionSchema = z.object({
  issuedOn: day.optional(),
  doctorId: uuid.optional(),
  items: z.array(prescriptionLineSchema).min(1).max(30).optional(),
  notes: note(1000),
})

export type VisitInput = z.infer<typeof visitSchema>
export type UpdateVisitInput = z.infer<typeof updateVisitSchema>
export type PrescriptionLineInput = z.infer<typeof prescriptionLineSchema>
export type PrescriptionInput = z.infer<typeof prescriptionSchema>
export type UpdatePrescriptionInput = z.infer<typeof updatePrescriptionSchema>

export type ClinicalVisit = {
  id: string
  patientId: string
  visitedAt: string
  doctorId: string | null
  doctorName: string | null
  weightKg: number | null
  temperatureC: number | null
  heartRate: number | null
  respiratoryRate: number | null
  bodyCondition: number | null
  complaint: string | null
  findings: string | null
  diagnosis: string | null
  plan: string | null
  /** The examination fee (a performed service line), cancelled with the visit. */
  fee: { id: string; name: string; price: number } | null
  createdAt: string
}

export type PrescriptionLine = {
  name: string
  inventoryItemId: string | null
  dose: string | null
  frequency: string | null
  duration: string | null
  instructions: string | null
}

export type Prescription = {
  id: string
  patientId: string
  visitId: string | null
  doctorId: string | null
  doctorName: string | null
  issuedOn: string
  items: PrescriptionLine[]
  notes: string | null
  createdAt: string
}

/** Default examination service of the vet price list (K-051). */
export const EXAM_CATALOG_NAME = "Muayene"

// --- lab results (V3b, K-052) ---------------------------------------------------

const refLimit = z.number().min(-1_000_000).max(1_000_000_000).nullable().default(null)

export const labParamSchema = z.object({
  /** Short code the values are compared by over time (WBC, ALT, …). */
  code: z.string().trim().min(1).max(20),
  name: z.string().trim().min(1).max(80),
  unit: z.string().trim().max(20).nullable().default(null),
  refLow: refLimit,
  refHigh: refLimit,
})
/** A panel is replaced as a whole when edited. */
export const labPanelSchema = z.object({
  name,
  species: z.array(z.enum(SPECIES)).max(SPECIES.length).default([]),
  /** Service charged when a result of this panel is recorded. */
  catalogId: uuid.nullable().default(null),
  isActive: z.boolean().default(true),
  params: z.array(labParamSchema).min(1, "En az bir parametre ekleyin").max(100),
})

export const labValueSchema = labParamSchema
  .extend({
    value: z.number().min(-1_000_000).max(1_000_000_000).nullable().default(null),
    /** Non-numeric results ("Negatif", "+2"). */
    text: z.string().trim().max(60).nullable().default(null),
  })
  .refine((v) => v.value !== null || !!v.text, { message: "Değer girin", path: ["value"] })
const labResultFields = {
  visitId: uuid.nullable().optional(),
  panelId: uuid.nullable().optional(),
  panelName: z.string().trim().min(1).max(120),
  /** Defaults to today. */
  takenOn: day.optional(),
  doctorId: uuid.optional(),
  /** Laboratory name; empty = in-house. */
  lab: note(120),
  values: z.array(labValueSchema).min(1, "En az bir değer girin").max(100),
  /** The lab's document, uploaded as a patient file. */
  fileId: uuid.nullable().optional(),
  notes: note(2000),
}
/** A new result; `charge` adds the panel's service as performed (K-052: on by default). */
export const labResultSchema = z.object({ ...labResultFields, charge: z.boolean().default(true) })
export const updateLabResultSchema = z.object(labResultFields).partial()
/** Reads an uploaded lab document (PDF or photo) into values; nothing is saved. */
export const extractLabSchema = z.object({ fileId: uuid })

export type LabParamInput = z.input<typeof labParamSchema>
export type LabPanelInput = z.infer<typeof labPanelSchema>
export type LabResultInput = z.infer<typeof labResultSchema>
export type UpdateLabResultInput = z.infer<typeof updateLabResultSchema>
export type ExtractLabInput = z.infer<typeof extractLabSchema>

export type LabParam = {
  code: string
  name: string
  unit: string | null
  refLow: number | null
  refHigh: number | null
}
export type LabValue = LabParam & { value: number | null; text: string | null }

export type LabPanel = {
  id: string
  name: string
  species: Species[]
  catalogId: string | null
  catalogName: string | null
  /** The service's price (kuruş); null when none or unpriced. */
  price: number | null
  isActive: boolean
  params: LabParam[]
}

export type LabResult = {
  id: string
  patientId: string
  visitId: string | null
  panelId: string | null
  panelName: string
  takenOn: string
  doctorId: string | null
  doctorName: string | null
  lab: string | null
  values: LabValue[]
  file: { id: string; fileName: string; mimeType: string } | null
  notes: string | null
  /** The panel's service line, cancelled with the result. */
  fee: { id: string; name: string; price: number } | null
  createdAt: string
}

/** What the AI read from a lab document, for the form to check (K-052). */
export type LabExtraction = {
  /** The clinic panel it matched; null when none fits. */
  panelId: string | null
  panelName: string | null
  takenOn: string | null
  lab: string | null
  values: LabValue[]
}

/** Codes compare case- and punctuation-blind ("Hct" = "HCT", "T.BIL" = "TBIL"). */
export const labCode = (code: string) =>
  code
    .toLocaleUpperCase("tr")
    .replace(/İ/g, "I")
    .replace(/[^A-Z0-9%#]/g, "")

/** Below or above the reference range; null when inside or not numeric. */
export function labFlag(v: {
  value: number | null
  refLow: number | null
  refHigh: number | null
}): "low" | "high" | null {
  if (v.value === null) return null
  if (v.refLow !== null && v.value < v.refLow) return "low"
  if (v.refHigh !== null && v.value > v.refHigh) return "high"
  return null
}

type Ref = [
  code: string,
  name: string,
  unit: string | null,
  low: number | null,
  high: number | null,
]
const params = (rows: Ref[]): LabParam[] =>
  rows.map(([code, name, unit, refLow, refHigh]) => ({ code, name, unit, refLow, refHigh }))

/**
 * Panels copied into a vet clinic on first use, linked to the default price
 * list by name. Reference ranges are common adult ranges (IDEXX-like); every
 * analyser differs, so the clinic adjusts them, and a lab's own printed range
 * wins when a document is read.
 */
export const DEFAULT_LAB_PANELS: ReadonlyArray<{
  name: string
  species: Species[]
  catalogName: string | null
  params: LabParam[]
}> = [
  {
    name: "Hemogram (köpek)",
    species: ["dog"],
    catalogName: "Hemogram",
    params: params([
      ["WBC", "Lökosit", "10⁹/L", 5.05, 16.76],
      ["NEU", "Nötrofil", "10⁹/L", 2.95, 11.64],
      ["LYM", "Lenfosit", "10⁹/L", 1.05, 5.1],
      ["MONO", "Monosit", "10⁹/L", 0.16, 1.12],
      ["EOS", "Eozinofil", "10⁹/L", 0.06, 1.23],
      ["RBC", "Eritrosit", "10¹²/L", 5.65, 8.87],
      ["HGB", "Hemoglobin", "g/dL", 13.1, 20.5],
      ["HCT", "Hematokrit", "%", 37.3, 61.7],
      ["MCV", "MCV", "fL", 61.6, 73.5],
      ["MCH", "MCH", "pg", 21.2, 25.9],
      ["MCHC", "MCHC", "g/dL", 32, 37.9],
      ["RDW", "RDW", "%", 13.6, 21.7],
      ["PLT", "Trombosit", "10⁹/L", 148, 484],
    ]),
  },
  {
    name: "Hemogram (kedi)",
    species: ["cat"],
    catalogName: "Hemogram",
    params: params([
      ["WBC", "Lökosit", "10⁹/L", 2.87, 17.02],
      ["NEU", "Nötrofil", "10⁹/L", 2.3, 10.29],
      ["LYM", "Lenfosit", "10⁹/L", 0.92, 6.88],
      ["MONO", "Monosit", "10⁹/L", 0.05, 0.67],
      ["EOS", "Eozinofil", "10⁹/L", 0.17, 1.57],
      ["RBC", "Eritrosit", "10¹²/L", 6.54, 12.2],
      ["HGB", "Hemoglobin", "g/dL", 9.8, 16.2],
      ["HCT", "Hematokrit", "%", 30.3, 52.3],
      ["MCV", "MCV", "fL", 35.9, 53.1],
      ["MCH", "MCH", "pg", 11.8, 17.3],
      ["MCHC", "MCHC", "g/dL", 28.1, 35.8],
      ["RDW", "RDW", "%", 15, 27],
      ["PLT", "Trombosit", "10⁹/L", 151, 600],
    ]),
  },
  {
    name: "Biyokimya (köpek)",
    species: ["dog"],
    catalogName: "Biyokimya paneli",
    params: params([
      ["GLU", "Glukoz", "mg/dL", 74, 143],
      ["BUN", "Üre azotu (BUN)", "mg/dL", 7, 27],
      ["CREA", "Kreatinin", "mg/dL", 0.5, 1.8],
      ["ALT", "ALT", "U/L", 10, 125],
      ["ALP", "ALP", "U/L", 23, 212],
      ["GGT", "GGT", "U/L", 0, 11],
      ["TBIL", "Total bilirubin", "mg/dL", 0, 0.9],
      ["TP", "Total protein", "g/dL", 5.2, 8.2],
      ["ALB", "Albümin", "g/dL", 2.3, 4],
      ["GLOB", "Globulin", "g/dL", 2.5, 4.5],
      ["CHOL", "Kolesterol", "mg/dL", 110, 320],
      ["CA", "Kalsiyum", "mg/dL", 7.9, 12],
      ["PHOS", "Fosfor", "mg/dL", 2.5, 6.8],
      ["AMYL", "Amilaz", "U/L", 500, 1500],
    ]),
  },
  {
    name: "Biyokimya (kedi)",
    species: ["cat"],
    catalogName: "Biyokimya paneli",
    params: params([
      ["GLU", "Glukoz", "mg/dL", 71, 159],
      ["BUN", "Üre azotu (BUN)", "mg/dL", 16, 36],
      ["CREA", "Kreatinin", "mg/dL", 0.8, 2.4],
      ["ALT", "ALT", "U/L", 12, 130],
      ["ALP", "ALP", "U/L", 14, 111],
      ["GGT", "GGT", "U/L", 0, 4],
      ["TBIL", "Total bilirubin", "mg/dL", 0, 0.9],
      ["TP", "Total protein", "g/dL", 5.7, 8.9],
      ["ALB", "Albümin", "g/dL", 2.2, 4],
      ["GLOB", "Globulin", "g/dL", 2.8, 5.1],
      ["CHOL", "Kolesterol", "mg/dL", 65, 225],
      ["CA", "Kalsiyum", "mg/dL", 7.8, 11.3],
      ["PHOS", "Fosfor", "mg/dL", 3.1, 7.5],
      ["AMYL", "Amilaz", "U/L", 500, 1500],
    ]),
  },
  {
    name: "İdrar tahlili",
    species: [],
    catalogName: "İdrar tahlili",
    params: params([
      ["USG", "Dansite", null, null, null],
      ["PH", "pH", null, 5.5, 7.5],
      ["PRO", "Protein", null, null, null],
      ["GLU", "Glukoz", null, null, null],
      ["KET", "Keton", null, null, null],
      ["BIL", "Bilirubin", null, null, null],
      ["BLD", "Kan", null, null, null],
    ]),
  },
]
