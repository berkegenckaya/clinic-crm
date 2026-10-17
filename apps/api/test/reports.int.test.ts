import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addMember, signupOwner, startApp } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

const day = 86_400_000
const range = () =>
  `?${new URLSearchParams({
    from: new Date(Date.now() - 20 * day).toISOString(),
    to: new Date(Date.now() + day).toISOString(),
  })}`

/**
 * Two patients, one approved plan (1 000 ₺ done with 100 ₺ off, 2 000 ₺
 * planned), one draft plan (500 ₺), 600 ₺ paid, 200 ₺ spent, one completed
 * and one missed visit yesterday.
 */
async function setup() {
  const owner = await signupOwner(app)
  const c = owner.client
  const me = (await c.get("/members")).body[0]
  const branch = (await c.get("/branches")).body[0]
  await c.patch(`/branches/${branch.id}`, {
    workingHours: { "1": [{ open: "09:00", close: "17:00" }] },
  })
  const unit = (await c.post("/units", { branchId: branch.id, name: "Ünit 1" })).body
  const ayse = (
    await c.post("/patients", {
      firstName: "Ayşe",
      lastName: "Yılmaz",
      source: "instagram",
      gender: "female",
      birthDate: "1990-05-01",
    })
  ).body
  const mehmet = (await c.post("/patients", { firstName: "Mehmet", lastName: "Kaya" })).body
  const plan = (
    await c.post(`/patients/${ayse.id}/treatment-plans`, { name: "Plan", doctorId: me.id })
  ).body
  const done = (
    await c.post(`/treatment-plans/${plan.id}/items`, { name: "Dolgu", price: 100_000 })
  ).body[0]
  await c.post(`/treatment-plans/${plan.id}/items`, { name: "Kron", price: 200_000 })
  await c.patch(`/treatment-plans/${plan.id}`, { status: "approved", version: plan.version })
  await c.patch(`/treatment-plan-items/${done.id}`, { discount: 10_000 })
  expect((await c.patch(`/treatment-plan-items/${done.id}`, { status: "done" })).status).toBe(200)
  const draft = (await c.post(`/patients/${mehmet.id}/treatment-plans`, { name: "Teklif" })).body
  await c.post(`/treatment-plans/${draft.id}/items`, { name: "Temizlik", price: 50_000 })
  await c.post(`/patients/${ayse.id}/payments`, { method: "cash", amount: 60_000, planId: plan.id })
  const today = new Date().toISOString().slice(0, 10)
  await c.post("/expenses", {
    category: "rent",
    amount: 20_000,
    method: "transfer",
    spentOn: today,
  })
  const y = new Date(Date.now() - day)
  y.setUTCHours(9, 0, 0, 0)
  const visit = async (patientId: string, status: string, h: number) => {
    const a = (
      await c.post("/appointments", {
        patientId,
        unitId: unit.id,
        doctorId: me.id,
        startsAt: new Date(y.getTime() + h * 3_600_000).toISOString(),
        endsAt: new Date(y.getTime() + h * 3_600_000 + 1_800_000).toISOString(),
      })
    ).body
    await c.patch(`/appointments/${a.id}`, { status, version: a.version })
  }
  await visit(ayse.id, "completed", 0)
  await visit(mehmet.id, "no_show", 1)
  return { ...owner, c, me, unit, plan }
}

describe("reports (K-030)", () => {
  it("adds up the period from treatments, payments, expenses and visits", async () => {
    const s = await setup()
    const o = await s.c.get(`/reports/overview${range()}`)
    expect(o.status).toBe(200)
    expect(o.body.bucket).toBe("day")
    expect(o.body.current).toMatchObject({
      charged: 90_000,
      doneCount: 1,
      treatedPatients: 1,
      collected: 60_000,
      expenses: 20_000,
      newPatients: 2,
      appointments: 2,
      completed: 1,
      noShow: 1,
      proposedCount: 2,
      // Approved plan 90 000 + 200 000, draft 50 000.
      proposedValue: 340_000,
      acceptedCount: 1,
      acceptedValue: 290_000,
    })
    expect(o.body.previous.charged).toBe(0)
    expect(o.body.series).toHaveLength(22)
    const sum = (k: string) => o.body.series.reduce((t: number, r: never) => t + r[k], 0)
    expect(sum("charged")).toBe(90_000)
    expect(sum("collected")).toBe(60_000)
    expect(sum("appointments")).toBe(2)

    const docs = (await s.c.get(`/reports/doctors${range()}`)).body
    expect(docs[0]).toMatchObject({
      membershipId: s.me.id,
      doneCount: 1,
      charged: 90_000,
      appointments: 2,
      noShow: 1,
      proposedCount: 1,
      acceptedCount: 1,
      collectedOnPlans: 60_000,
    })
    expect((await s.c.get(`/reports/me${range()}`)).body.membershipId).toBe(s.me.id)

    const t = (await s.c.get(`/reports/treatments${range()}`)).body
    expect(t.top).toEqual([
      expect.objectContaining({ name: "Dolgu", count: 1, charged: 90_000, discount: 10_000 }),
    ])
    expect(t.pending).toEqual({ count: 1, value: 200_000, patients: 1 })
    expect(t.plans).toEqual(
      expect.arrayContaining([
        { status: "approved", count: 1, value: 290_000 },
        { status: "draft", count: 1, value: 50_000 },
      ]),
    )

    const a = (await s.c.get(`/reports/appointments${range()}`)).body
    expect(a.byStatus).toEqual(
      expect.arrayContaining([
        { status: "completed", count: 1 },
        { status: "no_show", count: 1 },
      ]),
    )
    expect(a.heatmap.reduce((t: number, r: { count: number }) => t + r.count, 0)).toBe(2)
    const unit = a.units.find((u: { unitId: string }) => u.unitId === s.unit.id)
    expect(unit).toMatchObject({ count: 2, bookedMinutes: 60 })
    // 21 or 22 days include three Mondays of 8 hours.
    expect(unit.openMinutes).toBeGreaterThanOrEqual(3 * 480)

    const p = (await s.c.get(`/reports/patients${range()}`)).body
    expect(p).toMatchObject({ newPatients: 2, active: 1, activeNew: 1 }) // the no-show is not active
    expect(p.bySource).toEqual(
      expect.arrayContaining([
        { source: "instagram", count: 1 },
        { source: null, count: 1 },
      ]),
    )
    expect(p.byAge).toEqual(expect.arrayContaining([{ group: "30-44", count: 1 }]))
  })

  it("keeps clinics apart and checks permissions", async () => {
    const s = await setup()
    const other = await signupOwner(app)
    const o = (await other.client.get(`/reports/overview${range()}`)).body
    expect(o.current).toMatchObject({ charged: 0, collected: 0, newPatients: 0, appointments: 0 })

    const accountant = await addMember(app, s.c, "accountant")
    expect((await accountant.client.get(`/reports/overview${range()}`)).status).toBe(200)
    expect((await accountant.client.get(`/reports/me${range()}`)).status).toBe(403)
    const assistant = await addMember(app, s.c, "assistant")
    expect((await assistant.client.get(`/reports/treatments${range()}`)).status).toBe(403)
    expect((await s.c.get("/reports/overview?from=x&to=y")).status).toBe(400)
  })
})
