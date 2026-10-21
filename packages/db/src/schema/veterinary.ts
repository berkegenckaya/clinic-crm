import { sql } from "drizzle-orm"
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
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
import { patients } from "./patients.js"
import { clinics, memberships } from "./tenancy.js"

export const SPECIES = ["cat", "dog", "bird", "rabbit", "rodent", "reptile", "other"] as const
export type Species = (typeof SPECIES)[number]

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
 * Vaccines the clinic gives (K-046): clinic configuration, tenant policy.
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
    manufacturer: text("manufacturer"),
    notes: text("notes"),
    doctorId: uuid("doctor_id"),
    /** The charged service line, cancelled with the vaccination. */
    planItemId: uuid("plan_item_id").references(() => treatmentPlanItems.id, {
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
