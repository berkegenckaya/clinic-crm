import { fileURLToPath } from "node:url"
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql"
import { GenericContainer, type StartedTestContainer } from "testcontainers"
import type { TestProject } from "vitest/node"
import { runMigrations } from "@clinic/db/migrate"

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string
    adminDatabaseUrl: string
    valkeyUrl: string
  }
}

const bootstrapSql = fileURLToPath(
  new URL("../../../packages/db/bootstrap/bootstrap.sql", import.meta.url),
)

let pg: StartedPostgreSqlContainer
let valkey: StartedTestContainer

/**
 * One fresh database for the whole integration run, prepared exactly like
 * production: bootstrap.sql as superuser, then migrations as clinic_migrator.
 */
export async function setup(project: TestProject): Promise<void> {
  ;[pg, valkey] = await Promise.all([
    new PostgreSqlContainer("postgres:18-alpine")
      .withDatabase("clinic")
      .withCopyFilesToContainer([{ source: bootstrapSql, target: "/bootstrap.sql" }])
      .start(),
    new GenericContainer("valkey/valkey:8-alpine").withExposedPorts(6379).start(),
  ])

  const res = await pg.exec([
    "psql",
    "-v",
    "ON_ERROR_STOP=1",
    "-U",
    pg.getUsername(),
    "-d",
    "clinic",
    "-v",
    "db_name=clinic",
    "-v",
    "migrator_pw=migrator",
    "-v",
    "app_pw=app",
    "-v",
    "readonly_pw=readonly",
    "-f",
    "/bootstrap.sql",
  ])
  if (res.exitCode !== 0) throw new Error(`bootstrap failed: ${res.output}`)

  const host = `${pg.getHost()}:${pg.getPort()}`
  await runMigrations(`postgres://clinic_migrator:migrator@${host}/clinic`)

  project.provide("databaseUrl", `postgres://clinic_app:app@${host}/clinic`)
  project.provide("adminDatabaseUrl", pg.getConnectionUri())
  project.provide("valkeyUrl", `redis://${valkey.getHost()}:${valkey.getMappedPort(6379)}`)
}

export async function teardown(): Promise<void> {
  await Promise.all([pg?.stop(), valkey?.stop()])
}
