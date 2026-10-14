// Writes the OpenAPI document to packages/contracts/openapi.json without a
// database: the pg pool and Valkey client connect lazily and are never used.
// Usage: pnpm --filter @clinic/api openapi
import { randomBytes } from "node:crypto"
import { writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { createApp } from "../app.js"
import { buildOpenApi } from "../common/openapi.js"
import { loadEnv } from "../config/env.js"

const key = randomBytes(32).toString("base64")
const app = await createApp(
  loadEnv({
    NODE_ENV: "test",
    DATABASE_URL: "postgres://unused@localhost:1/unused",
    VALKEY_URL: "redis://localhost:1",
    JWT_SECRET: key,
    DATA_ENCRYPTION_KEY: key,
    LOOKUP_HMAC_KEY: key,
    SWAGGER_ENABLED: "false",
  }),
)
await app.init()
const out = fileURLToPath(new URL("../../../../packages/contracts/openapi.json", import.meta.url))
await writeFile(out, `${JSON.stringify(buildOpenApi(app), null, 2)}\n`)
await app.close()
console.warn(`openapi written to ${out}`)
