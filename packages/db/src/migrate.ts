import { fileURLToPath } from "node:url"
import { drizzle } from "drizzle-orm/node-postgres"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import pg from "pg"

export const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url))

/** Applies all pending migrations as the schema owner (clinic_migrator). */
export async function runMigrations(migratorUrl: string): Promise<void> {
  const pool = new pg.Pool({ connectionString: migratorUrl, max: 1 })
  try {
    await migrate(drizzle(pool), { migrationsFolder, migrationsSchema: "drizzle" })
  } finally {
    await pool.end()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const url = process.env.DATABASE_MIGRATOR_URL
  if (!url) {
    console.error("DATABASE_MIGRATOR_URL is not set")
    process.exit(1)
  }
  await runMigrations(url)
  console.warn("migrations applied")
}
