import { realpathSync } from "node:fs"
import { fileURLToPath, pathToFileURL } from "node:url"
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

// Entry point check on real paths: in the Docker image node_modules/@clinic/db
// is a pnpm symlink, so the raw argv path never equals import.meta.url and the
// migration silently did nothing (docs/HATALAR.md).
const entry = process.argv[1] ? pathToFileURL(realpathSync(process.argv[1])).href : ""
if (import.meta.url === entry) {
  const url = process.env.DATABASE_MIGRATOR_URL
  if (!url) {
    console.error("DATABASE_MIGRATOR_URL is not set")
    process.exit(1)
  }
  await runMigrations(url)
  console.warn("migrations applied")
}
