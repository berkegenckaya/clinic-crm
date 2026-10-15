import { foreignKey, primaryKey, text, uuid } from "drizzle-orm/pg-core"
import { app, tstz, updatedAt } from "./_common.js"
import { memberships } from "./tenancy.js"

/**
 * Notifications are computed from the data (K-025); only what each member did
 * with one is stored. `key` is the notification's stable id ("inst.overdue:<id>")
 * and holds ids only, never names.
 */
export const notificationStates = app.table(
  "notification_states",
  {
    clinicId: uuid("clinic_id").notNull(),
    membershipId: uuid("membership_id").notNull(),
    key: text("key").notNull(),
    readAt: tstz("read_at"),
    snoozedUntil: tstz("snoozed_until"),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ name: "notification_states_pkey", columns: [t.membershipId, t.key] }),
    foreignKey({
      name: "notification_states_membership_fk",
      columns: [t.clinicId, t.membershipId],
      foreignColumns: [memberships.clinicId, memberships.id],
    }).onDelete("cascade"),
  ],
)
