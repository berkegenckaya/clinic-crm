import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addMember, adminPool, signupOwner, startApp } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

const DAY = 86_400_000
const istanbulDay = (offset: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(
    new Date(Date.now() + offset * DAY),
  )
/** 10:00 Istanbul (UTC+3) on a day relative to today. */
const tenAm = (offset: number) => new Date(`${istanbulDay(offset)}T07:00:00Z`).toISOString()

async function setup() {
  const owner = await signupOwner(app)
  const c = owner.client
  const branch = (await c.get("/branches")).body[0]
  const unit = (await c.post("/units", { branchId: branch.id, name: "Ünit 1" })).body
  const patient = async (firstName: string) =>
    (await c.post("/patients", { firstName, lastName: "Test" })).body
  const [debtor, missed, waiting, booked] = await Promise.all(
    ["Borçlu", "Gelmeyen", "Bekleyen", "Randevulu"].map(patient),
  )
  const book = async (p: { id: string }, offset: number) =>
    (
      await c.post("/appointments", {
        patientId: p.id,
        unitId: unit.id,
        startsAt: tenAm(offset),
        endsAt: new Date(Date.parse(tenAm(offset)) + 30 * 60_000).toISOString(),
      })
    ).body

  // Debtor: one overdue instalment, the next one weeks away.
  await c.post(`/patients/${debtor.id}/installment-plans`, {
    total: 20_000,
    count: 2,
    firstDueDate: istanbulDay(-10),
    intervalMonths: 1,
  })
  // Missed yesterday, nothing booked since.
  const appt = await book(missed, -1)
  await c.patch(`/appointments/${appt.id}`, { status: "no_show", version: appt.version })
  // Approved plan with planned work, approved 40 days ago.
  const plan = (await c.post(`/patients/${waiting.id}/treatment-plans`, { name: "Kron planı" }))
    .body
  await c.post(`/treatment-plans/${plan.id}/items`, { name: "Kron", price: 500_000 })
  await c.patch(`/treatment-plans/${plan.id}`, { status: "approved", version: plan.version })
  const pool = adminPool()
  await pool.query(
    "update app.treatment_plans set approved_at = now() - interval '40 days' where id = $1",
    [plan.id],
  )
  await pool.end()
  // Booked tomorrow.
  await book(booked, 1)
  return { ...owner, c, debtor, missed, waiting, plan }
}

describe("notifications", () => {
  it("computes what needs attention and remembers read / snooze per member", async () => {
    const s = await setup()
    const res = await s.c.get("/notifications")
    expect(res.status).toBe(200)
    const kinds = res.body.items.map((i: any) => i.kind).sort()
    expect(kinds).toEqual(
      [
        "appointment_no_show",
        "appointments_tomorrow",
        "installment_overdue",
        "treatment_waiting",
      ].sort(),
    )
    expect(res.body.unread).toBe(4)
    const overdue = res.body.items.find((i: any) => i.kind === "installment_overdue")
    expect(overdue).toMatchObject({ severity: "high", patient: { id: s.debtor.id } })
    expect(overdue.data.left).toBe(10_000)
    const waiting = res.body.items.find((i: any) => i.kind === "treatment_waiting")
    expect(waiting.data).toMatchObject({ planName: "Kron planı", count: 1, total: 500_000 })
    // Keys carry ids only.
    for (const i of res.body.items) expect(i.key).not.toMatch(/Test|Kron/)

    expect(
      (await s.c.post("/notifications/mark", { action: "read", keys: [overdue.key] })).status,
    ).toBe(204)
    await s.c.post("/notifications/mark", {
      action: "snooze",
      keys: [waiting.key],
      until: new Date(Date.now() + DAY).toISOString(),
    })
    const after = (await s.c.get("/notifications")).body
    expect(after.unread).toBe(2)
    expect(after.items.find((i: any) => i.key === overdue.key).state).toBe("read")
    expect(after.items.find((i: any) => i.key === waiting.key).state).toBe("snoozed")

    // Paying the overdue instalment makes it go away by itself.
    await s.c.post(`/patients/${s.debtor.id}/payments`, { method: "cash", amount: 10_000 })
    const paid = (await s.c.get("/notifications")).body.items
    expect(paid.some((i: any) => i.kind === "installment_overdue")).toBe(false)
  })

  it("only shows what the role may see; marks are per member and per clinic", async () => {
    const s = await setup()
    const accountant = await addMember(app, s.c, "accountant")
    const acc = (await accountant.client.get("/notifications")).body
    expect(acc.items.map((i: any) => i.kind)).toEqual(["installment_overdue"])
    await accountant.client.post("/notifications/mark", {
      action: "read",
      keys: [acc.items[0].key],
    })
    // The owner's copy is still new.
    expect((await s.c.get("/notifications")).body.unread).toBe(4)

    const assistant = await addMember(app, s.c, "assistant")
    const kinds = (await assistant.client.get("/notifications")).body.items.map((i: any) => i.kind)
    expect(kinds).toContain("installment_overdue")
    expect(kinds).toContain("treatment_waiting")

    const other = await signupOwner(app)
    expect((await other.client.get("/notifications")).body).toEqual({ unread: 0, items: [] })
  })
})
