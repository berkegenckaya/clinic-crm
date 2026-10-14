import { defineConfig } from "drizzle-kit"

// Migrations are generated from src/schema and then extended with hand-written
// SQL (RLS, grants, constraints drizzle cannot express). Never edit a migration
// that has been merged to main; add a new one (see CLAUDE.md).
export default defineConfig({
  dialect: "postgresql",
  // audit.ts is intentionally excluded: its table is created by hand-written SQL.
  schema: "./src/schema/index.ts",
  out: "./drizzle",
  schemaFilter: ["app"],
  dbCredentials: {
    url:
      process.env.DATABASE_MIGRATOR_URL ??
      "postgres://clinic_migrator:migrator@localhost:54320/clinic",
  },
})
