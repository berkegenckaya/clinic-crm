import { sql } from "drizzle-orm"
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  numeric,
  primaryKey,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core"
import { app, createdAt, id, updatedAt } from "./_common.js"
import { treatmentCatalog } from "./clinical.js"
import { expenses } from "./finance.js"
import { users } from "./identity.js"
import { branches, clinics, memberships } from "./tenancy.js"

export const INVENTORY_CATEGORIES = [
  "consumable",
  "restorative",
  "endodontic",
  "implant",
  "prosthetic",
  "medicine",
  "hygiene",
  "equipment",
  "vaccine",
  "other",
] as const
export type InventoryCategory = (typeof INVENTORY_CATEGORIES)[number]
/** in: purchase/return, out: waste/transfer, count: stock take, use: a performed treatment. */
export const INVENTORY_MOVEMENT_KINDS = ["in", "out", "count", "use"] as const
export type InventoryMovementKind = (typeof INVENTORY_MOVEMENT_KINDS)[number]

/** Quantities allow two decimals (ml, gr). */
const qty = (name: string) => numeric(name, { precision: 12, scale: 2, mode: "number" })

/** Clinic materials (K-031). Not patient data: tenant policy. */
export const inventoryItems = app.table(
  "inventory_items",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    category: text("category").$type<InventoryCategory>().notNull().default("consumable"),
    /** adet, kutu, ml … — free text the clinic counts in. */
    unit: text("unit").notNull().default("adet"),
    /** Warn when the total stock is at or below this; 0 = never. */
    minStock: qty("min_stock").notNull().default(0),
    /** Kuruş per unit, last purchase price. */
    unitCost: bigint("unit_cost", { mode: "number" }),
    supplier: text("supplier"),
    code: text("code"),
    notes: text("notes"),
    /**
     * Veterinary: the application type the product is given as (V5, K-050),
     * e.g. Nobivac Tricat → "Karma (kedi)". FK `inventory_items_vaccine_type_fk`
     * is hand-written in 0020 (vaccine_types lives in veterinary.ts).
     */
    vaccineTypeId: uuid("vaccine_type_id"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("inventory_items_clinic_id_id_key").on(t.clinicId, t.id),
    index("inventory_items_clinic_id_name_idx").on(t.clinicId, t.name),
    check(
      "inventory_items_category_check",
      sql`${t.category} in ('consumable', 'restorative', 'endodontic', 'implant', 'prosthetic', 'medicine', 'hygiene', 'equipment', 'vaccine', 'other')`,
    ),
    check("inventory_items_min_stock_check", sql`${t.minStock} >= 0`),
    check("inventory_items_unit_cost_check", sql`${t.unitCost} is null or ${t.unitCost} >= 0`),
  ],
)

/**
 * Stock ledger (K-031): the stock of an item in a branch is the sum of its
 * signed quantities. Rows are never edited; a treatment's "use" rows are
 * removed again when the treatment is undone.
 */
export const inventoryMovements = app.table(
  "inventory_movements",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    itemId: uuid("item_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    kind: text("kind").$type<InventoryMovementKind>().notNull(),
    /** Signed: in > 0, out/use < 0, count = counted − expected. */
    quantity: qty("quantity").notNull(),
    /** Kuruş per unit on a purchase. */
    unitCost: bigint("unit_cost", { mode: "number" }),
    /** The performed treatment line that used it. */
    planItemId: uuid("plan_item_id"),
    expenseId: uuid("expense_id"),
    /** Purchases: batch and expiry date (V5, K-050). */
    lotNo: text("lot_no"),
    expiresOn: date("expires_on"),
    /**
     * The vaccination / application that used it (K-050); the row goes with
     * it. FK `inventory_movements_vaccination_fk` is hand-written in 0020.
     */
    vaccinationId: uuid("vaccination_id"),
    note: text("note"),
    memberId: uuid("member_id"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [
    foreignKey({
      name: "inventory_movements_item_fk",
      columns: [t.clinicId, t.itemId],
      foreignColumns: [inventoryItems.clinicId, inventoryItems.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "inventory_movements_branch_fk",
      columns: [t.clinicId, t.branchId],
      foreignColumns: [branches.clinicId, branches.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "inventory_movements_member_fk",
      columns: [t.clinicId, t.memberId],
      foreignColumns: [memberships.clinicId, memberships.id],
    }),
    foreignKey({
      name: "inventory_movements_expense_fk",
      columns: [t.expenseId],
      foreignColumns: [expenses.id],
    }).onDelete("set null"),
    index("inventory_movements_item_id_idx").on(t.itemId, t.createdAt),
    index("inventory_movements_clinic_id_created_at_idx").on(t.clinicId, t.createdAt),
    index("inventory_movements_vaccination_id_idx")
      .on(t.vaccinationId)
      .where(sql`vaccination_id is not null`),
    index("inventory_movements_plan_item_id_idx")
      .on(t.planItemId)
      .where(sql`plan_item_id is not null`),
    check("inventory_movements_kind_check", sql`${t.kind} in ('in', 'out', 'count', 'use')`),
    check("inventory_movements_quantity_check", sql`${t.quantity} <> 0`),
  ],
)

/** Materials a catalogue treatment uses each time it is performed (K-031). */
export const treatmentMaterials = app.table(
  "treatment_materials",
  {
    clinicId: uuid("clinic_id").notNull(),
    catalogId: uuid("catalog_id").notNull(),
    itemId: uuid("item_id").notNull(),
    quantity: qty("quantity").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ name: "treatment_materials_pkey", columns: [t.catalogId, t.itemId] }),
    foreignKey({
      name: "treatment_materials_catalog_fk",
      columns: [t.clinicId, t.catalogId],
      foreignColumns: [treatmentCatalog.clinicId, treatmentCatalog.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "treatment_materials_item_fk",
      columns: [t.clinicId, t.itemId],
      foreignColumns: [inventoryItems.clinicId, inventoryItems.id],
    }).onDelete("cascade"),
    check("treatment_materials_quantity_check", sql`${t.quantity} > 0`),
  ],
)
