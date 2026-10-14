import { sql } from "drizzle-orm"
import { customType, pgSchema, timestamp, uuid } from "drizzle-orm/pg-core"

/** Every table lives in the `app` schema owned by clinic_migrator. */
export const app = pgSchema("app")

export const citext = customType<{ data: string }>({
  dataType: () => "citext",
})

export const bytea = customType<{ data: Buffer }>({
  dataType: () => "bytea",
})

/** UUIDv7 primary key: time ordered, index friendly, not guessable. */
export const id = () =>
  uuid("id")
    .primaryKey()
    .default(sql`uuidv7()`)

export const createdAt = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow()

export const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow()

export const tstz = (name: string) => timestamp(name, { withTimezone: true })
