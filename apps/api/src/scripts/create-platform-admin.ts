// Creates the first Super Admin. There is deliberately no HTTP endpoint for this.
// Usage: pnpm --filter @clinic/api platform-admin:create <email> "<full name>"
// The password is read from PLATFORM_ADMIN_PASSWORD so it never lands in shell history.
import "reflect-metadata"
import { NestFactory } from "@nestjs/core"
import { loadEnv } from "../config/env.js"
import { PlatformAuthService } from "../platform/platform-auth.service.js"
import { AppModule, PlatformModule } from "../modules.js"

const [email, fullName] = process.argv.slice(2)
const password = process.env.PLATFORM_ADMIN_PASSWORD
if (!email || !fullName || !password || password.length < 12) {
  console.error(
    'Usage: PLATFORM_ADMIN_PASSWORD=… create-platform-admin <email> "<full name>" (password ≥ 12 chars)',
  )
  process.exit(1)
}

const app = await NestFactory.createApplicationContext(AppModule.forRoot(loadEnv()), {
  logger: false,
})
const id = await app
  .select(PlatformModule)
  .get(PlatformAuthService)
  .createAdmin(email, fullName, password)
console.warn(`platform admin created: ${id} — log in and enable two-factor authentication`)
await app.close()
