import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { loadEnv } from "../src/config/env.js"
import {
  Client,
  lastMailToken,
  PASSWORD,
  signupOwner,
  startApp,
  totp,
  uniqueEmail,
} from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

describe("demo server (K-043)", () => {
  it("lets clinic users in without 2FA when DEMO_MODE is on", async () => {
    const demo = await startApp({ DEMO_MODE: "true" })
    try {
      const c = new Client(demo)
      await c.post("/auth/signup", {
        clinicName: "Demo Diş",
        fullName: "Dr. Demo",
        email: uniqueEmail("demo"),
        password: PASSWORD,
      })
      expect((await c.get("/auth/me")).body.mfaRequired).toBe(false)
      expect((await c.get("/patients")).status).toBe(200)
    } finally {
      await demo.close()
    }
  })

  it("refuses DEMO_MODE in staging and production", () => {
    for (const NODE_ENV of ["staging", "production"])
      expect(() =>
        loadEnv({
          NODE_ENV,
          DEMO_MODE: "true",
          DATABASE_URL: "postgres://x@localhost/x",
          VALKEY_URL: "redis://localhost",
          JWT_SECRET: Buffer.alloc(32).toString("base64"),
          DATA_ENCRYPTION_KEY: Buffer.alloc(32).toString("base64"),
          LOOKUP_HMAC_KEY: Buffer.alloc(32).toString("base64"),
          S3_BUCKET: "b",
          MAIL_FROM: "a@b.c",
        }),
      ).toThrow("DEMO_MODE")
  })
})

describe("signup and owner 2FA", () => {
  it("creates clinic, main branch and owner, but blocks data until 2FA is enrolled", async () => {
    const c = new Client(app)
    const res = await c.post("/auth/signup", {
      clinicName: "Gülüş Diş",
      fullName: "Dr. Ayşe",
      email: uniqueEmail("signup"),
      password: PASSWORD,
    })
    expect(res.status).toBe(201)

    const me = await c.get("/auth/me")
    expect(me.body.role).toBe("owner")
    expect(me.body.mfaRequired).toBe(true)
    expect((await c.get("/patients")).body).toEqual({ code: "MFA_REQUIRED" })

    const setup = await c.post("/auth/totp/setup")
    expect(
      (await c.post("/auth/totp/enable", { code: await totp(setup.body.secret) })).status,
    ).toBe(200)
    expect((await c.get("/patients")).status).toBe(200)
    expect((await c.get("/branches")).body).toEqual([expect.objectContaining({ name: "Merkez" })])
    expect((await c.get("/units")).body).toEqual([expect.objectContaining({ name: "Ünit 1" })])
  })

  it("rejects a duplicate e-mail", async () => {
    const email = uniqueEmail("dup")
    const body = { clinicName: "A", fullName: "A", email, password: PASSWORD }
    expect((await new Client(app).post("/auth/signup", body)).status).toBe(201)
    expect((await new Client(app).post("/auth/signup", body)).body.code).toBe("EMAIL_TAKEN")
  })
})

describe("login", () => {
  it("requires the TOTP step once 2FA is enabled", async () => {
    const owner = await signupOwner(app)
    const c = new Client(app)
    const step1 = await c.post("/auth/login", { email: owner.email, password: PASSWORD })
    expect(step1.body.mfaRequired).toBe(true)
    expect(c.cookies.at).toBeUndefined()

    expect(
      (await c.post("/auth/login/totp", { mfaToken: step1.body.mfaToken, code: "000000" })).status,
    ).toBe(401)
    const step2 = await c.post("/auth/login/totp", {
      mfaToken: step1.body.mfaToken,
      code: await totp(owner.secret),
    })
    expect(step2.status).toBe(200)
    expect((await c.get("/patients")).status).toBe(200)
  })

  it("does not reveal whether an e-mail exists", async () => {
    const a = await new Client(app).post("/auth/login", {
      email: uniqueEmail("nobody"),
      password: PASSWORD,
    })
    const owner = await signupOwner(app)
    const b = await new Client(app).post("/auth/login", {
      email: owner.email,
      password: "yanlis-parola-123",
    })
    expect(a).toEqual(b)
  })

  it("locks the account after 5 wrong passwords", async () => {
    const owner = await signupOwner(app)
    for (let i = 0; i < 5; i++)
      await new Client(app).post("/auth/login", {
        email: owner.email,
        password: "yanlis-parola-123",
      })
    const res = await new Client(app).post("/auth/login", {
      email: owner.email,
      password: PASSWORD,
    })
    expect(res.body.code).toBe("ACCOUNT_LOCKED")
  })
})

describe("sessions", () => {
  it("rotates refresh tokens and revokes the whole login when an old token is reused", async () => {
    const { client } = await signupOwner(app)
    const stolen = client.cookies.rt!
    expect((await client.post("/auth/refresh")).status).toBe(200)
    expect(client.cookies.rt).not.toBe(stolen)

    // Outside the 10 s grace window an old token means theft.
    await new Promise((r) => setTimeout(r, 10_500))
    const attacker = new Client(app)
    attacker.cookies.rt = stolen
    expect((await attacker.post("/auth/refresh")).body.code).toBe("SESSION_REUSED")
    // The legitimate user's newer token is revoked as well.
    expect((await client.post("/auth/refresh")).status).toBe(401)
  }, 20_000)

  it("logout ends the session immediately", async () => {
    const { client } = await signupOwner(app)
    const copy = new Client(app)
    Object.assign(copy.cookies, client.cookies)
    expect((await client.post("/auth/logout")).status).toBe(200)
    expect((await copy.get("/auth/me")).status).toBe(401)
  })

  it("rejects state-changing requests without the CSRF header", async () => {
    const { client } = await signupOwner(app)
    const csrf = client.cookies.csrf!
    delete client.cookies.csrf
    expect((await client.post("/branches", { name: "Şube" })).body.code).toBe("CSRF_FAILED")
    client.cookies.csrf = csrf
    expect((await client.post("/branches", { name: "Şube" })).status).toBe(201)
  })
})

describe("password reset", () => {
  it("resets the password once and signs out every device", async () => {
    const owner = await signupOwner(app)
    await new Client(app).post("/auth/password/forgot", { email: owner.email })
    const token = lastMailToken(app, owner.email)
    const reset = { token, password: "yepyeni-guvenli-parola-1" }
    expect((await new Client(app).post("/auth/password/reset", reset)).status).toBe(200)
    expect((await new Client(app).post("/auth/password/reset", reset)).body.code).toBe(
      "TOKEN_INVALID",
    )
    expect((await owner.client.get("/auth/me")).status).toBe(401)
  })
})
