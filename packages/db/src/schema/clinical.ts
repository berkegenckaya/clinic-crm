import { sql } from "drizzle-orm"
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  smallint,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core"
import { app, createdAt, id, tstz, updatedAt } from "./_common.js"
import { users } from "./identity.js"
import { patients } from "./patients.js"
import { clinics, memberships } from "./tenancy.js"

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
/** Finding a performed treatment leaves on the chart (K-020 devamı). */
export const TREATMENT_EFFECTS = [
  "filling",
  "root_canal",
  "crown",
  "bridge",
  "implant",
  "missing",
] as const
export type TreatmentEffect = (typeof TREATMENT_EFFECTS)[number]
const EFFECT_CHECK = (col: unknown) =>
  sql`${col} is null or ${col} in ('filling', 'root_canal', 'crown', 'bridge', 'implant', 'missing')`
export const TREATMENT_PLAN_STATUSES = ["draft", "approved", "rejected"] as const
export type TreatmentPlanStatus = (typeof TREATMENT_PLAN_STATUSES)[number]
export const TREATMENT_ITEM_STATUSES = ["planned", "done", "cancelled"] as const
export type TreatmentItemStatus = (typeof TREATMENT_ITEM_STATUSES)[number]

/** M, O (occlusal/incisal), D, B (buccal/labial), L (lingual/palatal). */
const SURFACES_CHECK = (col: unknown) => sql`${col} <@ array['M','O','D','B','L']::text[]`
/** FDI permanent 11–48 and primary 51–85 teeth. */
const TOOTH_CHECK = (col: unknown) =>
  sql`(${col} / 10 between 1 and 4 and ${col} % 10 between 1 and 8)
   or (${col} / 10 between 5 and 8 and ${col} % 10 between 1 and 5)`

/**
 * Clinic price list (K-020). Seeded from the default Turkish list on signup;
 * prices start empty because we do not invent official tariffs.
 */
export const treatmentCatalog = app.table(
  "treatment_catalog",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    name: text("name").notNull(),
    scope: text("scope").$type<TreatmentScope>().notNull(),
    /** Kuruş; null = not priced yet. */
    price: bigint("price", { mode: "number" }),
    currency: text("currency").notNull().default("TRY"),
    isActive: boolean("is_active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    /** What the chart shows once this treatment is done; null = nothing. */
    effect: text("effect").$type<TreatmentEffect>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("treatment_catalog_clinic_id_id_key").on(t.clinicId, t.id),
    index("treatment_catalog_clinic_id_sort_order_idx").on(t.clinicId, t.sortOrder),
    check(
      "treatment_catalog_scope_v2_check",
      sql`${t.scope} in ('tooth', 'surface', 'jaw', 'mouth', 'general')`,
    ),
    check("treatment_catalog_effect_check", EFFECT_CHECK(t.effect)),
    check("treatment_catalog_price_check", sql`${t.price} is null or ${t.price} >= 0`),
  ],
)

/** Current state of the mouth, independent of any plan (K-020). */
export const toothFindings = app.table(
  "tooth_findings",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    tooth: smallint("tooth").notNull(),
    surfaces: text("surfaces")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    kind: text("kind").$type<ToothFindingKind>().notNull(),
    notes: text("notes"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "tooth_findings_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    index("tooth_findings_patient_id_idx").on(t.patientId),
    check("tooth_findings_tooth_check", TOOTH_CHECK(t.tooth)),
    check("tooth_findings_surfaces_check", SURFACES_CHECK(t.surfaces)),
    check(
      "tooth_findings_kind_check",
      sql`${t.kind} in ('caries', 'filling', 'root_canal', 'crown', 'bridge', 'implant', 'missing', 'fracture', 'impacted')`,
    ),
  ],
)

/** Alternative plans per patient: draft → approved / rejected (K-020). */
export const TREATMENT_PLAN_KINDS = ["plan", "services"] as const
export type TreatmentPlanKind = (typeof TREATMENT_PLAN_KINDS)[number]

export const treatmentPlans = app.table(
  "treatment_plans",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    name: text("name").notNull(),
    status: text("status").$type<TreatmentPlanStatus>().notNull().default("draft"),
    /** Membership of the responsible doctor. */
    doctorId: uuid("doctor_id"),
    notes: text("notes"),
    /**
     * `services`: the one approved plan per patient that collects services
     * added as done without an offer (veterinary "Hizmetler", K-045).
     */
    kind: text("kind").$type<TreatmentPlanKind>().notNull().default("plan"),
    approvedAt: tstz("approved_at"),
    version: integer("version").notNull().default(1),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("treatment_plans_clinic_id_id_key").on(t.clinicId, t.id),
    foreignKey({
      name: "treatment_plans_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "treatment_plans_doctor_fk",
      columns: [t.clinicId, t.doctorId],
      foreignColumns: [memberships.clinicId, memberships.id],
    }),
    index("treatment_plans_patient_id_idx").on(t.patientId),
    check("treatment_plans_status_check", sql`${t.status} in ('draft', 'approved', 'rejected')`),
    check("treatment_plans_kind_check", sql`${t.kind} in ('plan', 'services')`),
    uniqueIndex("treatment_plans_services_key")
      .on(t.clinicId, t.patientId)
      .where(sql`kind = 'services'`),
  ],
)

/** Plan lines. Name and price are copied from the catalogue when added. */
export const treatmentPlanItems = app.table(
  "treatment_plan_items",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    planId: uuid("plan_id").notNull(),
    /** Source catalogue entry; kept for reporting, the snapshot is authoritative. */
    catalogId: uuid("catalog_id"),
    name: text("name").notNull(),
    tooth: smallint("tooth"),
    surfaces: text("surfaces")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    jaw: text("jaw"),
    /** Kuruş. */
    price: bigint("price", { mode: "number" }).notNull().default(0),
    /** Kuruş taken off the price (K-024); the patient owes price − discount. */
    discount: bigint("discount", { mode: "number" }).notNull().default(0),
    currency: text("currency").notNull().default("TRY"),
    status: text("status").$type<TreatmentItemStatus>().notNull().default("planned"),
    doneAt: tstz("done_at"),
    /** Membership that performed the treatment. */
    doneBy: uuid("done_by"),
    /** Copied from the catalogue when added. */
    effect: text("effect").$type<TreatmentEffect>(),
    /** Finding created when the item was marked done; removed again on undo. */
    appliedFindingId: uuid("applied_finding_id").references(() => toothFindings.id, {
      onDelete: "set null",
    }),
    notes: text("notes"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "treatment_plan_items_plan_fk",
      columns: [t.clinicId, t.planId],
      foreignColumns: [treatmentPlans.clinicId, treatmentPlans.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "treatment_plan_items_catalog_fk",
      columns: [t.clinicId, t.catalogId],
      foreignColumns: [treatmentCatalog.clinicId, treatmentCatalog.id],
    }),
    foreignKey({
      name: "treatment_plan_items_done_by_fk",
      columns: [t.clinicId, t.doneBy],
      foreignColumns: [memberships.clinicId, memberships.id],
    }),
    index("treatment_plan_items_plan_id_idx").on(t.planId),
    index("treatment_plan_items_catalog_id_idx").on(t.catalogId),
    index("treatment_plan_items_applied_finding_id_idx")
      .on(t.appliedFindingId)
      .where(sql`applied_finding_id is not null`),
    check("treatment_plan_items_tooth_check", sql`${t.tooth} is null or (${TOOTH_CHECK(t.tooth)})`),
    check("treatment_plan_items_effect_check", EFFECT_CHECK(t.effect)),
    check("treatment_plan_items_surfaces_check", SURFACES_CHECK(t.surfaces)),
    check(
      "treatment_plan_items_jaw_check",
      sql`${t.jaw} is null or ${t.jaw} in ('upper', 'lower')`,
    ),
    check("treatment_plan_items_price_check", sql`${t.price} >= 0`),
    check(
      "treatment_plan_items_discount_check",
      sql`${t.discount} >= 0 and ${t.discount} <= ${t.price}`,
    ),
    check(
      "treatment_plan_items_status_check",
      sql`${t.status} in ('planned', 'done', 'cancelled')`,
    ),
    check(
      "treatment_plan_items_done_check",
      sql`(${t.status} = 'done') = (${t.doneAt} is not null)`,
    ),
  ],
)
