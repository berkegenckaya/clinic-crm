import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { Client, createPlatformAdmin, PASSWORD, signupOwner, startApp, totp } from "./helpers.js"

let app: NestFastifyApplication
let platform: Client

beforeAll(async () => {
  app = await startApp()
  const email = await createPlatformAdmin(app)
  platform = new Client(app, "platform")
  expect(
    (await platform.post("/platform/auth/login", { email, password: PASSWORD })).body.mfaRequired,
  ).toBe(false)
  // Without 2FA a platform session can only enrol 2FA.
  expect((await platform.get("/platform/clinics")).body.code).toBe("MFA_REQUIRED")
  const setup = await platform.post("/platform/auth/totp/setup")
  expect(
    (await platform.post("/platform/auth/totp/enable", { code: await totp(setup.body.secret) }))
      .status,
  ).toBe(200)
})
afterAll(() => app?.close())

describe("realm separation", () => {
  it("clinic cookies do not work on the platform API and vice versa", async () => {
    const owner = await signupOwner(app)
    const fakeAdmin = new Client(app, "platform")
    fakeAdmin.cookies.pat = owner.client.cookies.at!
    expect((await fakeAdmin.get("/platform/clinics")).status).toBe(401)

    const fakeClinic = new Client(app)
    fakeClinic.cookies.at = platform.cookies.pat!
    expect((await fakeClinic.get("/patients")).status).toBe(401)
  })
})

describe("clinic administration", () => {
  it("lists clinics with metadata only", async () => {
    const owner = await signupOwner(app, "Listelenen Klinik")
    await owner.client.post("/patients", { firstName: "Gizli", lastName: "Hasta" })
    const res = await platform.get("/platform/clinics")
    const row = (res.body as { id: string }[]).find((c) => c.id === owner.clinicId)
    expect(row).toMatchObject({ name: "Listelenen Klinik", status: "trial", memberCount: 1 })
    expect(JSON.stringify(res.body)).not.toContain("Gizli")
  })

  it("suspending a clinic blocks its users at once; unsuspending restores the trial", async () => {
    const owner = await signupOwner(app)
    expect((await owner.client.get("/patients")).status).toBe(200)
    await platform.post(`/platform/clinics/${owner.clinicId}/suspend`, { reason: "ödeme yok" })
    expect((await owner.client.get("/patients")).body.code).toBe("CLINIC_SUSPENDED")

    const back = await platform.post(`/platform/clinics/${owner.clinicId}/unsuspend`)
    expect(back.body.status).toBe("trial")
    expect((await owner.client.get("/patients")).status).toBe(200)

    const audit = (await owner.client.get("/audit")).body as { action: string; actorType: string }[]
    expect(audit).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ action: "platform.clinic_suspend", actorType: "platform" }),
      ]),
    )
  })
})

describe("support access", () => {
  it("needs a grant from the clinic, is audited in the clinic and ends on revoke", async () => {
    const owner = await signupOwner(app)
    const patient = (
      await owner.client.post("/patients", { firstName: "Destek", lastName: "Hastası" })
    ).body
    const url = `/platform/support/${owner.clinicId}/patients`

    expect((await platform.get(url)).body.code).toBe("NO_SUPPORT_GRANT")

    const grant = (
      await owner.client.post("/support-grants", { hours: 2, reason: "randevu sorunu" })
    ).body
    const list = await platform.get(url)
    expect(list.body.items).toEqual([expect.objectContaining({ id: patient.id })])
    expect((await platform.get(`${url}/${patient.id}`)).body.firstName).toBe("Destek")

    const audit = (await owner.client.get("/audit")).body as { action: string; actorType: string }[]
    const platformActions = audit.filter((e) => e.actorType === "platform").map((e) => e.action)
    expect(platformActions).toEqual(
      expect.arrayContaining(["support.patients_list", "patient.view"]),
    )

    await owner.client.delete(`/support-grants/${grant.id}`)
    expect((await platform.get(url)).body.code).toBe("NO_SUPPORT_GRANT")
  })

  it("a grant for one clinic does not open another", async () => {
    const a = await signupOwner(app)
    const b = await signupOwner(app)
    await a.client.post("/support-grants", { hours: 1 })
    expect((await platform.get(`/platform/support/${b.clinicId}/patients`)).body.code).toBe(
      "NO_SUPPORT_GRANT",
    )
  })
})
