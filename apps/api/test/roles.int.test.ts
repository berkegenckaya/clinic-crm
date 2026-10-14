import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import {
  addMember,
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

describe("role permissions", () => {
  it("assistant: patients and calendar yes, settings / staff / delete no", async () => {
    const owner = await signupOwner(app)
    const { client } = await addMember(app, owner.client, "assistant")

    expect((await client.get("/auth/me")).body.role).toBe("assistant")
    expect((await client.post("/patients", { firstName: "Yeni", lastName: "Hasta" })).status).toBe(
      201,
    )
    expect((await client.get("/branches")).status).toBe(200)

    const denied = await Promise.all([
      client.patch("/clinic", { name: "Değişti" }),
      client.post("/invitations", { email: "x@test.local", role: "assistant" }),
      client.post("/support-grants", { hours: 1 }),
      client.get("/audit"),
    ])
    for (const r of denied) expect(r.body.code).toBe("PERMISSION_DENIED")

    const p = (await owner.client.post("/patients", { firstName: "Sil", lastName: "Me" })).body
    expect((await client.delete(`/patients/${p.id}`)).body.code).toBe("PERMISSION_DENIED")
  })

  it("doctor must enrol 2FA before touching patient data", async () => {
    const owner = await signupOwner(app)
    const { client } = await addMember(app, owner.client, "doctor")
    expect((await client.get("/patients")).body.code).toBe("MFA_REQUIRED")
  })

  it("admin cannot create owners, manage the subscription or grant support access", async () => {
    const owner = await signupOwner(app)
    const admin = await addMember(app, owner.client, "admin")
    // Admins require 2FA; enrol it for this client.
    const setup = await admin.client.post("/auth/totp/setup")
    await admin.client.post("/auth/totp/enable", { code: await totp(setup.body.secret) })

    expect(
      (await admin.client.post("/invitations", { email: "o@test.local", role: "owner" })).body.code,
    ).toBe("OWNER_ONLY")
    expect((await admin.client.post("/support-grants", { hours: 2 })).body.code).toBe(
      "PERMISSION_DENIED",
    )
    expect(
      (await admin.client.post("/invitations", { email: "d@test.local", role: "doctor" })).status,
    ).toBe(201)
  })

  it("a role change takes effect without logging in again", async () => {
    const owner = await signupOwner(app)
    const acc = await addMember(app, owner.client, "accountant")
    expect((await acc.client.post("/patients", { firstName: "A", lastName: "B" })).body.code).toBe(
      "PERMISSION_DENIED",
    )
    const members = (await owner.client.get("/members")).body as { id: string; role: string }[]
    const m = members.find((x) => x.role === "accountant")!
    expect((await owner.client.patch(`/members/${m.id}`, { role: "assistant" })).status).toBe(200)
    expect((await acc.client.post("/patients", { firstName: "A", lastName: "B" })).status).toBe(201)
  })

  it("a deactivated member loses access", async () => {
    const owner = await signupOwner(app)
    const asst = await addMember(app, owner.client, "assistant")
    const m = ((await owner.client.get("/members")).body as { id: string; role: string }[]).find(
      (x) => x.role === "assistant",
    )!
    await owner.client.patch(`/members/${m.id}`, { isActive: false })
    expect((await asst.client.get("/patients")).body.code).toBe("CLINIC_NOT_SELECTED")
  })

  it("the last owner cannot be demoted or deactivated", async () => {
    const owner = await signupOwner(app)
    const me = ((await owner.client.get("/members")).body as { id: string }[])[0]!
    expect((await owner.client.patch(`/members/${me.id}`, { role: "admin" })).body.code).toBe(
      "LAST_OWNER",
    )
    expect((await owner.client.patch(`/members/${me.id}`, { isActive: false })).body.code).toBe(
      "LAST_OWNER",
    )
  })

  it("an invitation can be used only once", async () => {
    const owner = await signupOwner(app)
    await addMember(app, owner.client, "assistant")
    const email = uniqueEmail("again")
    await owner.client.post("/invitations", { email, role: "assistant" })
    const token = lastMailToken(app, email)
    const body = { token, fullName: "Tekrar", password: PASSWORD }
    expect((await new Client(app).post("/invitations/accept", body)).status).toBe(200)
    expect((await new Client(app).post("/invitations/accept", body)).body.code).toBe(
      "INVITATION_INVALID",
    )
  })
})
