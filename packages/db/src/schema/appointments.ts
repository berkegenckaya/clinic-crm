import { sql } from "drizzle-orm"
import { check, foreignKey, index, integer, text, uuid } from "drizzle-orm/pg-core"
import { app, createdAt, id, tstz, updatedAt } from "./_common.js"
import { users } from "./identity.js"
import { patients } from "./patients.js"
import { branches, memberships, units } from "./tenancy.js"

export const APPOINTMENT_STATUSES = [
  "scheduled",
  "arrived",
  "completed",
  "cancelled",
  "no_show",
] as const
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number]

/**
 * Calendar entries. Overlaps are allowed (user decision K-019: warn, don't
 * block); the API reports them so the UI can ask for confirmation.
 */
export const appointments = app.table(
  "appointments",
  {
    id: id(),
    clinicId: uuid("clinic_id").notNull(),
    branchId: uuid("branch_id").notNull(),
    unitId: uuid("unit_id").notNull(),
    patientId: uuid("patient_id").notNull(),
    /** Membership of the treating doctor; null = no doctor assigned yet. */
    doctorId: uuid("doctor_id"),
    startsAt: tstz("starts_at").notNull(),
    endsAt: tstz("ends_at").notNull(),
    status: text("status").$type<AppointmentStatus>().notNull().default("scheduled"),
    /** Planned procedure in free text until the treatment catalogue exists. */
    title: text("title"),
    notes: text("notes"),
    version: integer("version").notNull().default(1),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "appointments_branch_fk",
      columns: [t.clinicId, t.branchId],
      foreignColumns: [branches.clinicId, branches.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "appointments_unit_fk",
      columns: [t.clinicId, t.branchId, t.unitId],
      foreignColumns: [units.clinicId, units.branchId, units.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "appointments_patient_fk",
      columns: [t.clinicId, t.patientId],
      foreignColumns: [patients.clinicId, patients.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "appointments_doctor_fk",
      columns: [t.clinicId, t.doctorId],
      foreignColumns: [memberships.clinicId, memberships.id],
    }),
    index("appointments_clinic_id_starts_at_idx").on(t.clinicId, t.startsAt),
    index("appointments_unit_id_starts_at_idx").on(t.unitId, t.startsAt),
    index("appointments_doctor_id_starts_at_idx").on(t.doctorId, t.startsAt),
    index("appointments_patient_id_starts_at_idx").on(t.patientId, t.startsAt),
    check("appointments_time_check", sql`${t.endsAt} > ${t.startsAt}`),
    check(
      "appointments_status_check",
      sql`${t.status} in ('scheduled', 'arrived', 'completed', 'cancelled', 'no_show')`,
    ),
  ],
)
