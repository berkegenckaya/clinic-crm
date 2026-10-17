import { readFileSync } from "node:fs"
import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import {
  addMember,
  Client,
  lastMailToken,
  PASSWORD,
  platformLogin,
  signupOwner,
  startApp,
} from "./helpers.js"

let app: NestFastifyApplication
let platform: Client

beforeAll(async () => {
  app = await startApp()
  platform = await platformLogin(app)
})
afterAll(() => app?.close())

const memberId = async (clinicId: string, role: string) => {
  const d = await platform.get(`/platform/clinics/${clinicId}`)
  return (d.body.members as { membershipId: string; role: string }[]).find((m) => m.role === role)!
    .membershipId
}

describe("modules and AI quota (K-034)", () => {
  it("a switched-off module is refused by the API and hidden from /auth/me", async () => {
    const owner = await signupOwner(app)
    expect((await owner.client.get("/inventory/items")).status).toBe(200)

    const res = await platform.patch(`/platform/clinics/${owner.clinicId}/account`, {
      disabledFeatures: ["inventory", "reports"],
    })
    expect(res.body.disabledFeatures).toEqual(["inventory", "reports"])

    expect((await owner.client.get("/inventory/items")).body.code).toBe("FEATURE_DISABLED")
    expect((await owner.client.get("/reports/overview")).body.code).toBe("FEATURE_DISABLED")
    expect((await owner.client.get("/patients")).status).toBe(200)
    const me = (await owner.client.get("/auth/me")).body
    expect(me.disabledFeatures).toEqual(["inventory", "reports"])
    expect(me.permissions).not.toContain("inventory.read")
    expect(me.permissions).toContain("patients.read")

    // Shown in the clinic's own audit log.
    const audit = (await owner.client.get("/audit")).body as { action: string }[]
    expect(audit.map((a) => a.action)).toContain("platform.account_update")

    await platform.patch(`/platform/clinics/${owner.clinicId}/account`, { disabledFeatures: [] })
    expect((await owner.client.get("/inventory/items")).status).toBe(200)
  })

  it("the assistant can be switched off by the platform", async () => {
    const owner = await signupOwner(app)
    await platform.patch(`/platform/clinics/${owner.clinicId}/account`, {
      disabledFeatures: ["assistant"],
    })
    expect((await owner.client.get("/assistant/status")).body.allowed).toBe(false)
  })

  it("own monthly limit and this month's bonus set the effective AI limit", async () => {
    const owner = await signupOwner(app)
    await platform.patch(`/platform/clinics/${owner.clinicId}/account`, {
      aiMonthlyTokens: 1000,
      aiBonusTokens: 500,
    })
    const d = (await platform.get(`/platform/clinics/${owner.clinicId}`)).body
    expect(d.ai).toMatchObject({ limit: 1500, monthlyTokens: 1000, bonusTokens: 500 })
    expect((await owner.client.get("/assistant/status")).body.usage.limit).toBe(1500)

    await platform.patch(`/platform/clinics/${owner.clinicId}/account`, { aiMonthlyTokens: null })
    const back = (await platform.get(`/platform/clinics/${owner.clinicId}`)).body.ai
    expect(back.limit).toBe(back.defaultTokens + 500)
  })

  it("support admins may tag but not change modules or quota", async () => {
    const owner = await signupOwner(app)
    const support = await platformLogin(app, "support")
    const tagged = await support.patch(`/platform/clinics/${owner.clinicId}/account`, {
      tags: ["Pilot", "pilot", "VIP"],
    })
    expect(tagged.body.tags).toEqual(["Pilot", "VIP"])
    expect(
      (
        await support.patch(`/platform/clinics/${owner.clinicId}/account`, {
          disabledFeatures: ["messaging"],
        })
      ).body.code,
    ).toBe("PLATFORM_ROLE")
    const row = (
      (await platform.get("/platform/clinics")).body as { id: string; tags: string[] }[]
    ).find((c) => c.id === owner.clinicId)!
    expect(row.tags).toEqual(["Pilot", "VIP"])
    expect((await platform.get("/platform/tags")).body).toEqual(
      expect.arrayContaining(["Pilot", "VIP"]),
    )
  })
})

describe("clinic notes", () => {
  it("are platform only: listed pinned first, deletable by the author", async () => {
    const owner = await signupOwner(app)
    const url = `/platform/clinics/${owner.clinicId}/notes`
    await platform.post(url, { body: "İlk görüşme yapıldı" })
    const pinned = (await platform.post(url, { body: "Mart'ta ödeme", pinned: true })).body
    const list = (await platform.get(url)).body as { id: string; pinned: boolean }[]
    expect(list.map((n) => n.pinned)).toEqual([true, false])
    expect(list[0]!.id).toBe(pinned.id)

    const other = await platformLogin(app, "support")
    expect((await other.delete(`${url}/${pinned.id}`)).body.code).toBe("PLATFORM_ROLE")
    expect((await platform.delete(`${url}/${pinned.id}`)).status).toBe(200)
    expect((await platform.get(url)).body).toHaveLength(1)

    // Not in the clinic's audit log.
    const audit = JSON.stringify((await owner.client.get("/audit")).body)
    expect(audit).not.toContain("note")
  })
})

describe("clinic user support", () => {
  it("sends a password reset link and unlocks the account", async () => {
    const owner = await signupOwner(app)
    const mid = await memberId(owner.clinicId, "owner")
    const res = await platform.post(
      `/platform/clinics/${owner.clinicId}/members/${mid}/password-reset`,
    )
    expect(res.status).toBe(200)
    expect(lastMailToken(app, owner.email)).toBeTruthy()

    for (let i = 0; i < 5; i++)
      await new Client(app).post("/auth/login", { email: owner.email, password: "yanlis-parola-1" })
    const locked = (await platform.get(`/platform/clinics/${owner.clinicId}`)).body.members[0]
    expect(locked.locked).toBe(true)
    await platform.post(`/platform/clinics/${owner.clinicId}/members/${mid}/unlock`)
    const login = await new Client(app).post("/auth/login", {
      email: owner.email,
      password: PASSWORD,
    })
    expect(login.body.mfaRequired).toBe(true)

    const audit = (await owner.client.get("/audit")).body as { action: string }[]
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(["platform.member_password_reset", "platform.member_unlock"]),
    )
  })

  it("resets 2FA and ends the user's sessions", async () => {
    const owner = await signupOwner(app)
    const mid = await memberId(owner.clinicId, "owner")
    await platform.post(`/platform/clinics/${owner.clinicId}/members/${mid}/reset-2fa`)
    expect((await owner.client.get("/patients")).status).toBe(401)
    const login = await new Client(app).post("/auth/login", {
      email: owner.email,
      password: PASSWORD,
    })
    expect(login.body.mfaRequired).toBe(false)
  })

  it("transfers ownership; billing admins may not", async () => {
    const owner = await signupOwner(app)
    await addMember(app, owner.client, "admin")
    const adminMid = await memberId(owner.clinicId, "admin")
    const billing = await platformLogin(app, "billing")
    expect(
      (await billing.post(`/platform/clinics/${owner.clinicId}/members/${adminMid}/make-owner`))
        .body.code,
    ).toBe("PLATFORM_ROLE")

    const res = await platform.post(
      `/platform/clinics/${owner.clinicId}/members/${adminMid}/make-owner`,
    )
    expect(res.status).toBe(200)
    const members = (await platform.get(`/platform/clinics/${owner.clinicId}`)).body.members as {
      membershipId: string
      role: string
    }[]
    expect(members.find((m) => m.membershipId === adminMid)!.role).toBe("owner")
    expect(members.filter((m) => m.role === "owner")).toHaveLength(1)
    expect(
      (await platform.post(`/platform/clinics/${owner.clinicId}/members/${adminMid}/nope`)).status,
    ).toBe(400)
  })
})

describe("announcements", () => {
  it("reach all clinics or only the chosen ones, and end on request", async () => {
    const a = await signupOwner(app)
    const b = await signupOwner(app)
    const all = (await platform.post("/platform/announcements", { title: "Bakım bu gece" })).body
    const onlyA = (
      await platform.post("/platform/announcements", {
        title: "Yalnız A için",
        level: "warning",
        clinicIds: [a.clinicId],
      })
    ).body
    await platform.post("/platform/announcements", {
      title: "Gelecek hafta",
      startsAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    })

    const seenA = ((await a.client.get("/announcements")).body as { id: string }[]).map((x) => x.id)
    const seenB = ((await b.client.get("/announcements")).body as { id: string }[]).map((x) => x.id)
    expect(seenA).toEqual(expect.arrayContaining([all.id, onlyA.id]))
    expect(seenB).toContain(all.id)
    expect(seenB).not.toContain(onlyA.id)
    expect(seenA.length).toBeLessThanOrEqual(5)

    const list = (await platform.get("/platform/announcements")).body as {
      id: string
      state: string
      clinicNames: string[]
    }[]
    expect(list.find((x) => x.id === onlyA.id)).toMatchObject({ state: "live" })
    expect(list.some((x) => x.state === "scheduled")).toBe(true)

    await platform.post(`/platform/announcements/${all.id}/end`)
    const after = ((await b.client.get("/announcements")).body as { id: string }[]).map((x) => x.id)
    expect(after).not.toContain(all.id)
  })
})

describe("overview funnel and system health", () => {
  it("counts onboarding steps from the audit log", async () => {
    const owner = await signupOwner(app)
    await owner.client.post("/patients", { firstName: "Huni", lastName: "Hasta" })
    const o = (await platform.get("/platform/overview")).body
    expect(o.onboarding.signedUp).toBeGreaterThanOrEqual(1)
    expect(o.onboarding.firstPatient).toBeGreaterThanOrEqual(1)
    expect(Array.isArray(o.stalled)).toBe(true)
    const d = (await platform.get(`/platform/clinics/${owner.clinicId}`)).body
    expect(d.onboarding.firstPatientAt).toEqual(expect.any(String))
    expect(d.onboarding.firstPaymentAt).toBeNull()
  })

  it("reports database, cache, migrations and errors", async () => {
    const s = (await platform.get("/platform/system")).body
    expect(s.database.ok).toBe(true)
    expect(s.valkey.ok).toBe(true)
    expect(s.migrations.applied).toBe(s.migrations.total)
    const journal = JSON.parse(
      readFileSync(
        new URL("../../../packages/db/drizzle/meta/_journal.json", import.meta.url),
        "utf8",
      ),
    ) as { entries: { tag: string }[] }
    expect(s.migrations.latest).toBe(journal.entries.at(-1)!.tag)
    expect(s.serverErrors).toHaveLength(24)
    expect(s.auditPartitionsAhead).toBeGreaterThanOrEqual(1)
  })
})
