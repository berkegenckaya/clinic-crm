import { bigint, inet, jsonb, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core"
import { app } from "./_common.js"

/**
 * Query-only definition. The real table is created by hand-written SQL in
 * drizzle/0002_rls_audit.sql because drizzle-kit cannot express monthly range
 * partitioning or the append-only grants. Keep the two in sync.
 */
export const auditLog = app.table(
  "audit_log",
  {
    id: bigint("id", { mode: "number" }).generatedAlwaysAsIdentity(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
    clinicId: uuid("clinic_id"),
    actorType: text("actor_type").notNull(),
    actorId: uuid("actor_id"),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: uuid("entity_id"),
    patientId: uuid("patient_id"),
    ip: inet("ip"),
    /** Changed field names (and non-sensitive values). Never PHI. */
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [primaryKey({ name: "audit_log_pkey", columns: [t.id, t.occurredAt] })],
)
