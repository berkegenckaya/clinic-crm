import { sql } from "drizzle-orm"
import {
  bigint,
  check,
  date,
  foreignKey,
  index,
  integer,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core"
import { app, createdAt, id, tstz, updatedAt } from "./_common.js"
import { treatmentPlans } from "./clinical.js"
import { users } from "./identity.js"
import { patients } from "./patients.js"
import { branches, clinics, memberships } from "./tenancy.js"

export const PAYMENT_KINDS = ["payment", "refund"] as const
export type PaymentKind = (typeof PAYMENT_KINDS)[number]
export const PAYMENT_METHODS = ["cash", "card", "transfer", "other"] as const
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]
export const EXPENSE_CATEGORIES = [
  "rent",
  "salary",
  "lab",
  "supplies",
  "utilities",
  "tax",
  "marketing",
  "other",
] as const
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number]

const METHOD_CHECK = (col: unknown) => sql`${col} in ('cash', 'card', 'transfer', 'other')`

/**
 * Money received from (or refunded to) a patient (K-024). It goes to the
 * patient's balance; the plan is only a label. Never deleted: a mistake is
 * cancelled with a reason and then no longer counts.
 */
export const payments = app.table(
  "payments",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    branchId: uuid("branch_id"),
    planId: uuid("plan_id"),
    kind: text("kind").$type<PaymentKind>().notNull().default("payment"),
    method: text("method").$type<PaymentMethod>().notNull(),
    /** Kuruş, always positive; a refund is subtracted by its kind. */
    amount: bigint("amount", { mode: "number" }).notNull(),
    currency: text("currency").notNull().default("TRY"),
    paidAt: tstz("paid_at").notNull().defaultNow(),
    /** Per clinic, gapless (`next_counter(…, 'receipt_no')`). */
    receiptNo: bigint("receipt_no", { mode: "number" }).notNull(),
    notes: text("notes"),
    /** Membership that took the money. */
    collectedBy: uuid("collected_by"),
    cancelledAt: tstz("cancelled_at"),
    cancelledBy: uuid("cancelled_by"),
    cancelReason: text("cancel_reason"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "payments_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "payments_branch_fk",
      columns: [t.clinicId, t.branchId],
      foreignColumns: [branches.clinicId, branches.id],
    }),
    foreignKey({
      name: "payments_plan_fk",
      columns: [t.clinicId, t.planId],
      foreignColumns: [treatmentPlans.clinicId, treatmentPlans.id],
      // The migration narrows this to SET NULL (plan_id): clinic_id must stay.
    }).onDelete("set null"),
    foreignKey({
      name: "payments_collected_by_fk",
      columns: [t.clinicId, t.collectedBy],
      foreignColumns: [memberships.clinicId, memberships.id],
    }),
    foreignKey({
      name: "payments_cancelled_by_fk",
      columns: [t.clinicId, t.cancelledBy],
      foreignColumns: [memberships.clinicId, memberships.id],
    }),
    unique("payments_clinic_id_receipt_no_key").on(t.clinicId, t.receiptNo),
    index("payments_patient_id_idx").on(t.patientId),
    index("payments_clinic_id_paid_at_idx").on(t.clinicId, t.paidAt),
    check("payments_kind_check", sql`${t.kind} in ('payment', 'refund')`),
    check("payments_method_check", METHOD_CHECK(t.method)),
    check("payments_amount_check", sql`${t.amount} > 0`),
    check("payments_cancel_check", sql`(${t.cancelledAt} is null) = (${t.cancelReason} is null)`),
  ],
)

/** Payment schedule for a patient's debt (K-024). One active plan per patient. */
export const installmentPlans = app.table(
  "installment_plans",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    /** Kuruş; the sum of its installments. */
    total: bigint("total", { mode: "number" }).notNull(),
    currency: text("currency").notNull().default("TRY"),
    /** Payments from this moment on are applied to the installments. */
    startsAt: tstz("starts_at").notNull().defaultNow(),
    notes: text("notes"),
    cancelledAt: tstz("cancelled_at"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("installment_plans_clinic_id_id_key").on(t.clinicId, t.id),
    foreignKey({
      name: "installment_plans_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    index("installment_plans_patient_id_idx").on(t.patientId),
    check("installment_plans_total_check", sql`${t.total} > 0`),
  ],
)

export const installments = app.table(
  "installments",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    planId: uuid("plan_id").notNull(),
    seq: integer("seq").notNull(),
    dueDate: date("due_date").notNull(),
    /** Kuruş. */
    amount: bigint("amount", { mode: "number" }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "installments_plan_fk",
      columns: [t.clinicId, t.planId],
      foreignColumns: [installmentPlans.clinicId, installmentPlans.id],
    }).onDelete("cascade"),
    unique("installments_plan_id_seq_key").on(t.planId, t.seq),
    check("installments_amount_check", sql`${t.amount} > 0`),
  ],
)

/** Clinic running costs (K-024). Not patient data: tenant policy. */
export const expenses = app.table(
  "expenses",
  {
    id: id(),
    clinicId: uuid("clinic_id")
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    branchId: uuid("branch_id"),
    category: text("category").$type<ExpenseCategory>().notNull(),
    description: text("description"),
    /** Kuruş. */
    amount: bigint("amount", { mode: "number" }).notNull(),
    currency: text("currency").notNull().default("TRY"),
    method: text("method").$type<PaymentMethod>().notNull(),
    spentOn: date("spent_on").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "expenses_branch_fk",
      columns: [t.clinicId, t.branchId],
      foreignColumns: [branches.clinicId, branches.id],
    }),
    index("expenses_clinic_id_spent_on_idx").on(t.clinicId, t.spentOn),
    check(
      "expenses_category_check",
      sql`${t.category} in ('rent', 'salary', 'lab', 'supplies', 'utilities', 'tax', 'marketing', 'other')`,
    ),
    check("expenses_method_check", METHOD_CHECK(t.method)),
    check("expenses_amount_check", sql`${t.amount} > 0`),
  ],
)
