import { sql } from "drizzle-orm"
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core"
import { app, createdAt, id, tstz, updatedAt } from "./_common.js"
import { treatmentCatalog, treatmentPlanItems } from "./clinical.js"
import { users } from "./identity.js"
import { inventoryItems } from "./inventory.js"
import { patientFiles, patients } from "./patients.js"
import { clinics, memberships } from "./tenancy.js"

export const SPECIES = ["cat", "dog", "bird", "rabbit", "rodent", "reptile", "other"] as const
export type Species = (typeof SPECIES)[number]
/** What an application type is (V5, K-050); only vaccines go on the vaccine card. */
export const VACCINE_KINDS = ["vaccine", "antiparasitic", "medication", "procedure"] as const
export type VaccineKind = (typeof VACCINE_KINDS)[number]
export const PACKAGE_STATUSES = ["active", "completed", "cancelled"] as const
export type PackageStatus = (typeof PACKAGE_STATUSES)[number]

/**
 * Animal details of a veterinary patient (K-045). Name, birth date and sex
 * stay on `patients`; the owner is `patients.client_id`.
 */
export const animalProfiles = app.table(
  "animal_profiles",
  {
    patientId: uuid("patient_id").primaryKey(),
    clinicId: uuid("clinic_id").notNull(),
    species: text("species").$type<Species>().notNull(),
    breed: text("breed"),
    color: text("color"),
    neutered: boolean("neutered").notNull().default(false),
    microchipNo: text("microchip_no"),
    /** Short warnings shown on the patient header (bites, allergy, chronic illness). */
    alerts: text("alerts")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    deceasedAt: tstz("deceased_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "animal_profiles_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    uniqueIndex("animal_profiles_clinic_id_microchip_no_key")
      .on(t.clinicId, t.microchipNo)
      .where(sql`microchip_no is not null`),
    check(
      "animal_profiles_species_check",
      sql`${t.species} in ('cat', 'dog', 'bird', 'rabbit', 'rodent', 'reptile', 'other')`,
    ),
  ],
)

/**
 * Vaccines and other applications the clinic gives (K-046, K-050): clinic
 * configuration, tenant policy.
 * A first series of `seriesDoses` doses `seriesIntervalDays` apart, then a
 * booster every `boosterDays` (none when null).
 */
export const vaccineTypes = app.table(
  "vaccine_types",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    kind: text("kind").$type<VaccineKind>().notNull().default("vaccine"),
    /** Species it is offered for; empty = all. */
    species: text("species")
      .array()
      .$type<Species[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    seriesDoses: smallint("series_doses").notNull().default(1),
    seriesIntervalDays: integer("series_interval_days"),
    boosterDays: integer("booster_days"),
    /** Service charged when the vaccine is given (price list entry). */
    catalogId: uuid("catalog_id"),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("vaccine_types_clinic_id_id_key").on(t.clinicId, t.id),
    foreignKey({
      name: "vaccine_types_catalog_fk",
      columns: [t.clinicId, t.catalogId],
      foreignColumns: [treatmentCatalog.clinicId, treatmentCatalog.id],
    }),
    check("vaccine_types_series_doses_check", sql`${t.seriesDoses} between 1 and 6`),
    check(
      "vaccine_types_kind_check",
      sql`${t.kind} in ('vaccine', 'antiparasitic', 'medication', 'procedure')`,
    ),
    check(
      "vaccine_types_series_interval_check",
      sql`${t.seriesDoses} = 1 or ${t.seriesIntervalDays} between 1 and 365`,
    ),
    check(
      "vaccine_types_booster_days_check",
      sql`${t.boosterDays} is null or ${t.boosterDays} between 1 and 1825`,
    ),
  ],
)

/**
 * A vaccine given to an animal (K-046). Health record: PHI policy. The name
 * is a snapshot of the type. `nextDueOn` drives the reminders until a later
 * dose of the same vaccine supersedes the record (`supersededBy`); deleting
 * that dose reopens it.
 */
export const vaccinations = app.table(
  "vaccinations",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    vaccineTypeId: uuid("vaccine_type_id"),
    name: text("name").notNull(),
    /** Dose of the first series (1..seriesDoses); null = booster or single shot. */
    dose: smallint("dose"),
    seriesDoses: smallint("series_doses").notNull().default(1),
    givenOn: date("given_on").notNull(),
    nextDueOn: date("next_due_on"),
    lotNo: text("lot_no"),
    expiresOn: date("expires_on"),
    manufacturer: text("manufacturer"),
    notes: text("notes"),
    doctorId: uuid("doctor_id"),
    /** The stock product given (K-050); its "use" movement goes with the record. */
    inventoryItemId: uuid("inventory_item_id"),
    /** The charged service line, cancelled with the vaccination. */
    planItemId: uuid("plan_item_id").references(() => treatmentPlanItems.id, {
      onDelete: "set null",
    }),
    /** Given during this examination (K-051). */
    visitId: uuid("visit_id").references((): AnyPgColumn => clinicalVisits.id, {
      onDelete: "set null",
    }),
    supersededBy: uuid("superseded_by").references((): AnyPgColumn => vaccinations.id, {
      onDelete: "set null",
    }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "vaccinations_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "vaccinations_type_fk",
      columns: [t.clinicId, t.vaccineTypeId],
      foreignColumns: [vaccineTypes.clinicId, vaccineTypes.id],
    }),
    foreignKey({
      name: "vaccinations_inventory_item_fk",
      columns: [t.clinicId, t.inventoryItemId],
      foreignColumns: [inventoryItems.clinicId, inventoryItems.id],
    }),
    foreignKey({
      name: "vaccinations_doctor_fk",
      columns: [t.clinicId, t.doctorId],
      foreignColumns: [memberships.clinicId, memberships.id],
    }),
    index("vaccinations_patient_id_idx").on(t.patientId, t.givenOn),
    index("vaccinations_clinic_id_next_due_on_idx")
      .on(t.clinicId, t.nextDueOn)
      .where(sql`next_due_on is not null and superseded_by is null`),
    index("vaccinations_superseded_by_idx")
      .on(t.supersededBy)
      .where(sql`superseded_by is not null`),
    index("vaccinations_type_idx").on(t.vaccineTypeId),
    index("vaccinations_visit_id_idx")
      .on(t.visitId)
      .where(sql`visit_id is not null`),
    check(
      "vaccinations_dose_check",
      sql`${t.dose} is null or ${t.dose} between 1 and ${t.seriesDoses}`,
    ),
    check(
      "vaccinations_next_due_check",
      sql`${t.nextDueOn} is null or ${t.nextDueOn} > ${t.givenOn}`,
    ),
  ],
)

/**
 * A package the clinic sells (K-050), e.g. "Yavru kedi paketi": clinic
 * configuration, tenant policy. The price is the linked service's.
 */
export const packageTemplates = app.table(
  "package_templates",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Species it is offered for; empty = all. */
    species: text("species")
      .array()
      .$type<Species[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    catalogId: uuid("catalog_id").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("package_templates_clinic_id_id_key").on(t.clinicId, t.id),
    foreignKey({
      name: "package_templates_catalog_fk",
      columns: [t.clinicId, t.catalogId],
      foreignColumns: [treatmentCatalog.clinicId, treatmentCatalog.id],
    }),
  ],
)

/**
 * One application of a package template, `offsetDays` after the start.
 * `share` (kuruş) is its part of the price, kept when the package is
 * cancelled after it was given (K-050).
 */
export const packageTemplateItems = app.table(
  "package_template_items",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    templateId: uuid("template_id").notNull(),
    vaccineTypeId: uuid("vaccine_type_id").notNull(),
    position: smallint("position").notNull(),
    offsetDays: integer("offset_days").notNull().default(0),
    share: bigint("share", { mode: "number" }).notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "package_template_items_template_fk",
      columns: [t.clinicId, t.templateId],
      foreignColumns: [packageTemplates.clinicId, packageTemplates.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "package_template_items_type_fk",
      columns: [t.clinicId, t.vaccineTypeId],
      foreignColumns: [vaccineTypes.clinicId, vaccineTypes.id],
    }),
    unique("package_template_items_template_id_position_key").on(t.templateId, t.position),
    index("package_template_items_type_idx").on(t.vaccineTypeId),
    check("package_template_items_offset_check", sql`${t.offsetDays} between 0 and 730`),
    check("package_template_items_share_check", sql`${t.share} >= 0`),
  ],
)

/**
 * A package sold to an animal (K-050). Health record: PHI policy. Name and
 * price are snapshots; the sale is one performed service line
 * (`planItemId`), replaced by the kept part when cancelled.
 */
export const patientPackages = app.table(
  "patient_packages",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    templateId: uuid("template_id").references(() => packageTemplates.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    price: bigint("price", { mode: "number" }).notNull(),
    startedOn: date("started_on").notNull(),
    status: text("status").$type<PackageStatus>().notNull().default("active"),
    planItemId: uuid("plan_item_id").references(() => treatmentPlanItems.id, {
      onDelete: "set null",
    }),
    cancelledAt: tstz("cancelled_at"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("patient_packages_clinic_id_id_key").on(t.clinicId, t.id),
    foreignKey({
      name: "patient_packages_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    index("patient_packages_patient_id_idx").on(t.patientId),
    index("patient_packages_template_id_idx").on(t.templateId),
    check(
      "patient_packages_status_check",
      sql`${t.status} in ('active', 'completed', 'cancelled')`,
    ),
    check("patient_packages_price_check", sql`${t.price} >= 0`),
  ],
)

/**
 * An application a sold package owes (K-050). `vaccinationId` is filled when
 * it is given; deleting that record reopens it.
 */
export const patientPackageItems = app.table(
  "patient_package_items",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    packageId: uuid("package_id").notNull(),
    /** Copied from the package for the doctor scope (K-037). */
    patientId: uuid("patient_id").notNull(),
    vaccineTypeId: uuid("vaccine_type_id"),
    name: text("name").notNull(),
    position: smallint("position").notNull(),
    dueOn: date("due_on").notNull(),
    share: bigint("share", { mode: "number" }).notNull().default(0),
    vaccinationId: uuid("vaccination_id").references(() => vaccinations.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "patient_package_items_package_fk",
      columns: [t.clinicId, t.packageId],
      foreignColumns: [patientPackages.clinicId, patientPackages.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "patient_package_items_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "patient_package_items_type_fk",
      columns: [t.clinicId, t.vaccineTypeId],
      foreignColumns: [vaccineTypes.clinicId, vaccineTypes.id],
    }),
    unique("patient_package_items_package_id_position_key").on(t.packageId, t.position),
    uniqueIndex("patient_package_items_vaccination_id_key")
      .on(t.vaccinationId)
      .where(sql`vaccination_id is not null`),
    index("patient_package_items_open_idx")
      .on(t.patientId, t.vaccineTypeId)
      .where(sql`vaccination_id is null`),
    check("patient_package_items_share_check", sql`${t.share} >= 0`),
  ],
)

/**
 * An examination (V3a, K-051): SOAP notes and vital signs. Health record:
 * PHI policy. `planItemId` is the examination fee, cancelled with the visit.
 */
export const clinicalVisits = app.table(
  "clinical_visits",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    visitedAt: tstz("visited_at").notNull().defaultNow(),
    doctorId: uuid("doctor_id"),
    weightKg: numeric("weight_kg", { precision: 6, scale: 2, mode: "number" }),
    temperatureC: numeric("temperature_c", { precision: 3, scale: 1, mode: "number" }),
    heartRate: smallint("heart_rate"),
    respiratoryRate: smallint("respiratory_rate"),
    /** Body condition score, 1–9. */
    bodyCondition: smallint("body_condition"),
    complaint: text("complaint"),
    findings: text("findings"),
    diagnosis: text("diagnosis"),
    plan: text("plan"),
    planItemId: uuid("plan_item_id").references(() => treatmentPlanItems.id, {
      onDelete: "set null",
    }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "clinical_visits_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "clinical_visits_doctor_fk",
      columns: [t.clinicId, t.doctorId],
      foreignColumns: [memberships.clinicId, memberships.id],
    }),
    index("clinical_visits_patient_id_idx").on(t.patientId, t.visitedAt),
    check("clinical_visits_weight_check", sql`${t.weightKg} is null or ${t.weightKg} > 0`),
    check(
      "clinical_visits_temperature_check",
      sql`${t.temperatureC} is null or ${t.temperatureC} between 25 and 45`,
    ),
    check(
      "clinical_visits_heart_rate_check",
      sql`${t.heartRate} is null or ${t.heartRate} between 1 and 600`,
    ),
    check(
      "clinical_visits_respiratory_rate_check",
      sql`${t.respiratoryRate} is null or ${t.respiratoryRate} between 1 and 300`,
    ),
    check(
      "clinical_visits_body_condition_check",
      sql`${t.bodyCondition} is null or ${t.bodyCondition} between 1 and 9`,
    ),
  ],
)

/** A prescribed medicine: free text, or a stock product's name (not taken out of stock). */
export type PrescriptionLine = {
  name: string
  inventoryItemId: string | null
  dose: string | null
  frequency: string | null
  duration: string | null
  instructions: string | null
}

/**
 * A prescription for the owner to fill (V3a, K-051). Health record: PHI
 * policy. The lines are edited as a whole, so they are one jsonb array.
 */
export const prescriptions = app.table(
  "prescriptions",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    visitId: uuid("visit_id").references(() => clinicalVisits.id, { onDelete: "set null" }),
    doctorId: uuid("doctor_id"),
    issuedOn: date("issued_on").notNull(),
    items: jsonb("items").$type<PrescriptionLine[]>().notNull(),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "prescriptions_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "prescriptions_doctor_fk",
      columns: [t.clinicId, t.doctorId],
      foreignColumns: [memberships.clinicId, memberships.id],
    }),
    index("prescriptions_patient_id_idx").on(t.patientId, t.issuedOn),
    index("prescriptions_visit_id_idx")
      .on(t.visitId)
      .where(sql`visit_id is not null`),
    check("prescriptions_items_check", sql`jsonb_array_length(${t.items}) between 1 and 30`),
  ],
)

/** A measured value of a lab panel; reference limits are the panel's or the lab's own. */
export type LabParam = {
  code: string
  name: string
  unit: string | null
  refLow: number | null
  refHigh: number | null
}
/** One line of a lab result: a number, or text such as "Negatif". */
export type LabValue = LabParam & { value: number | null; text: string | null }

/**
 * A lab panel template (V3b, K-052): parameters with units and reference
 * ranges, copied into a vet clinic on first use and adjusted to its own
 * analyser. Clinic configuration, tenant policy. Edited as a whole.
 */
export const labPanels = app.table(
  "lab_panels",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Species it is offered for; empty = all. */
    species: text("species")
      .array()
      .$type<Species[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    /** Service charged when a result of this panel is recorded. */
    catalogId: uuid("catalog_id"),
    params: jsonb("params").$type<LabParam[]>().notNull(),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("lab_panels_clinic_id_id_key").on(t.clinicId, t.id),
    foreignKey({
      name: "lab_panels_catalog_fk",
      columns: [t.clinicId, t.catalogId],
      foreignColumns: [treatmentCatalog.clinicId, treatmentCatalog.id],
    }),
    check("lab_panels_params_check", sql`jsonb_array_length(${t.params}) between 1 and 100`),
  ],
)

/**
 * A lab result of an animal (V3b, K-052). Health record: PHI policy. The
 * panel name is a snapshot; the values are one jsonb array, edited as a
 * whole. The lab's own document is a patient file (kind `lab`).
 */
export const labResults = app.table(
  "lab_results",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    visitId: uuid("visit_id").references(() => clinicalVisits.id, { onDelete: "set null" }),
    panelId: uuid("panel_id").references(() => labPanels.id, { onDelete: "set null" }),
    panelName: text("panel_name").notNull(),
    takenOn: date("taken_on").notNull(),
    doctorId: uuid("doctor_id"),
    /** Laboratory name; null = in-house. */
    lab: text("lab"),
    values: jsonb("values").$type<LabValue[]>().notNull(),
    fileId: uuid("file_id").references(() => patientFiles.id, { onDelete: "set null" }),
    notes: text("notes"),
    planItemId: uuid("plan_item_id").references(() => treatmentPlanItems.id, {
      onDelete: "set null",
    }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "lab_results_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "lab_results_doctor_fk",
      columns: [t.clinicId, t.doctorId],
      foreignColumns: [memberships.clinicId, memberships.id],
    }),
    index("lab_results_patient_id_idx").on(t.patientId, t.takenOn),
    index("lab_results_visit_id_idx")
      .on(t.visitId)
      .where(sql`visit_id is not null`),
    check("lab_results_values_check", sql`jsonb_array_length(${t.values}) between 1 and 100`),
  ],
)
