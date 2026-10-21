import { randomBytes } from "node:crypto"
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { generate } from "otplib"
import pg from "pg"
import { inject } from "vitest"
import { createApp } from "../src/app.js"
import { loadEnv } from "../src/config/env.js"
import { MailService } from "../src/identity/mail.service.js"
import { PlatformAuthService } from "../src/platform/platform-auth.service.js"
import { PlatformModule } from "../src/modules.js"

const key = () => randomBytes(32).toString("base64")

export async function startApp(
  overrides: Partial<Record<string, string>> = {},
): Promise<NestFastifyApplication> {
  const env = loadEnv({
    NODE_ENV: "test",
    DATABASE_URL: inject("databaseUrl"),
    VALKEY_URL: inject("valkeyUrl"),
    JWT_SECRET: key(),
    DATA_ENCRYPTION_KEY: key(),
    LOOKUP_HMAC_KEY: key(),
    COOKIE_SECURE: "false",
    STORAGE_DIR: mkdtempSync(join(tmpdir(), "clinic-files-")),
    ...overrides,
  })
  const app = await createApp(env)
  await app.init()
  await app.getHttpAdapter().getInstance().ready()
  return app
}

/** Superuser connection for assertions the app itself must never be able to make. */
export const adminPool = () => new pg.Pool({ connectionString: inject("adminDatabaseUrl"), max: 2 })

type Res = { status: number; body: any }

let ipCounter = 0

/** Browser-like client: cookie jar, CSRF header, its own client IP (rate limits). */
export class Client {
  readonly cookies: Record<string, string> = {}
  readonly ip = `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter++ & 255}`

  constructor(
    private readonly app: NestFastifyApplication,
    private readonly realm: "user" | "platform" = "user",
  ) {}

  get = (url: string) => this.req("GET", url)
  post = (url: string, body?: unknown) => this.req("POST", url, body)
  patch = (url: string, body?: unknown) => this.req("PATCH", url, body)
  put = (url: string, body?: unknown) => this.req("PUT", url, body)
  delete = (url: string) => this.req("DELETE", url)

  async req(method: string, url: string, body?: unknown): Promise<Res> {
    const csrf = this.cookies[this.realm === "user" ? "csrf" : "pcsrf"]
    const res = await this.app.inject({
      method: method as "GET",
      url: `/api/v1${url}`,
      payload: body as object,
      headers: {
        "x-forwarded-for": this.ip,
        cookie: Object.entries(this.cookies)
          .map(([k, v]) => `${k}=${v}`)
          .join("; "),
        ...(csrf && method !== "GET" ? { "x-csrf-token": csrf } : {}),
      },
    })
    for (const c of res.cookies as { name: string; value: string; maxAge?: number }[]) {
      if (c.value === "" || c.maxAge === 0) delete this.cookies[c.name]
      else this.cookies[c.name] = c.value
    }
    return { status: res.statusCode, body: res.body ? safeJson(res.body) : undefined }
  }
}

const safeJson = (s: string) => {
  try {
    return JSON.parse(s)
  } catch {
    return s
  }
}

export const PASSWORD = "uzun-ve-guvenli-parola-42"
let seq = 0
export const uniqueEmail = (prefix: string) => `${prefix}.${Date.now()}.${seq++}@test.local`

export const totp = (secret: string) => generate({ secret })

/** Signs up a clinic and completes the mandatory owner 2FA. */
export async function signupOwner(
  app: NestFastifyApplication,
  clinicName = "Test Kliniği",
  vertical?: "dental" | "vet",
) {
  const client = new Client(app)
  const email = uniqueEmail("owner")
  const signup = await client.post("/auth/signup", {
    clinicName,
    fullName: "Dr. Sahip",
    email,
    password: PASSWORD,
    ...(vertical ? { vertical } : {}),
  })
  if (signup.status !== 201) throw new Error(`signup failed: ${JSON.stringify(signup.body)}`)
  const setup = await client.post("/auth/totp/setup")
  const enable = await client.post("/auth/totp/enable", { code: await totp(setup.body.secret) })
  if (enable.status !== 200) throw new Error(`totp enable failed: ${JSON.stringify(enable.body)}`)
  const me = await client.get("/auth/me")
  return {
    client,
    email,
    secret: setup.body.secret as string,
    clinicId: me.body.currentClinicId as string,
  }
}

/** Invites a member and logs them in (no 2FA, so only for roles that do not require it). */
export async function addMember(
  app: NestFastifyApplication,
  owner: Client,
  role: "admin" | "doctor" | "assistant" | "accountant",
) {
  const email = uniqueEmail(role)
  const inv = await owner.post("/invitations", { email, role })
  if (inv.status !== 201) throw new Error(`invite failed: ${JSON.stringify(inv.body)}`)
  // The raw token only travels by e-mail.
  const token = lastMailToken(app, email)
  const client = new Client(app)
  const accept = await client.post("/invitations/accept", {
    token,
    fullName: `Test ${role}`,
    password: PASSWORD,
  })
  if (accept.status !== 200) throw new Error(`accept failed: ${JSON.stringify(accept.body)}`)
  const login = await client.post("/auth/login", { email, password: PASSWORD })
  if (login.status !== 200) throw new Error(`login failed: ${JSON.stringify(login.body)}`)
  return { client, email }
}

/** Token from the latest e-mail sent to this address (invitation, reset, verify). */
export function lastMailToken(app: NestFastifyApplication, to: string): string {
  const mail = app.get(MailService).sent.findLast((m) => m.to === to)
  const token = mail && /token=([\w-]+)/.exec(mail.text)?.[1]
  if (!token) throw new Error(`no mail with a token for ${to}`)
  return token
}

export async function createPlatformAdmin(
  app: NestFastifyApplication,
  role: "owner" | "support" | "billing" = "owner",
) {
  const email = uniqueEmail("admin")
  await app
    .select(PlatformModule)
    .get(PlatformAuthService)
    .createAdmin(email, "Süper Admin", PASSWORD, role)
  return email
}

/** A platform admin with 2FA enrolled and a fully verified session. */
export async function platformLogin(
  app: NestFastifyApplication,
  role: "owner" | "support" | "billing" = "owner",
) {
  const email = await createPlatformAdmin(app, role)
  const client = new Client(app, "platform")
  await client.post("/platform/auth/login", { email, password: PASSWORD })
  const setup = await client.post("/platform/auth/totp/setup")
  await client.post("/platform/auth/totp/enable", { code: await totp(setup.body.secret) })
  return client
}
