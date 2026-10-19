import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addMember, signupOwner, startApp, totp } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

const at = (h: number) => new Date(Date.UTC(2030, 0, 8, h)).toISOString()
const names = (r: { body: { items: { firstName: string }[] } }) =>
  r.body.items.map((p) => p.firstName).sort()

async function setup() {
  const owner = await signupOwner(app)
  const c = owner.client
  const branch = (await c.get("/branches")).body[0]
  const unit = (await c.post("/units", { branchId: branch.id, name: "Ünit 1" })).body
  const mine = (await c.post("/patients", { firstName: "Benim", lastName: "Hasta" })).body
  const other = (await c.post("/patients", { firstName: "Başka", lastName: "Hasta" })).body
  const doctor = await addMember(app, c, "doctor")
  const setupTotp = await doctor.client.post("/auth/totp/setup")
  await doctor.client.post("/auth/totp/enable", { code: await totp(setupTotp.body.secret) })
  const members = (await c.get("/members")).body as { id: string; role: string }[]
  const doctorId = members.find((m) => m.role === "doctor")!.id
  await c.post("/appointments", {
    patientId: mine.id,
    unitId: unit.id,
    doctorId,
    startsAt: at(9),
    endsAt: at(10),
  })
  await c.post("/appointments", {
    patientId: other.id,
    unitId: unit.id,
    startsAt: at(11),
    endsAt: at(12),
  })
  return { c, d: doctor.client, unit, mine, other, doctorId }
}

describe("doctor patient scope (K-037)", () => {
  it("with 'own', a doctor sees only their care team's patients and their records", async () => {
    const s = await setup()
    // Default "all": everything is visible.
    expect(names(await s.d.get("/patients"))).toEqual(["Başka", "Benim"])

    expect((await s.c.patch("/clinic", { settings: { doctorPatientScope: "own" } })).status).toBe(
      200,
    )
    expect(names(await s.d.get("/patients"))).toEqual(["Benim"])
    expect((await s.d.get(`/patients/${s.other.id}`)).status).toBe(404)
    expect((await s.d.get(`/patients/${s.mine.id}`)).status).toBe(200)

    const day = await s.d.get(`/appointments?from=${at(0)}&to=${at(23)}`)
    expect(day.body.map((a: { patientId: string }) => a.patientId)).toEqual([s.mine.id])

    // Writing into another doctor's patient fails; own patient works.
    const foreign = await s.d.post(`/patients/${s.other.id}/findings`, {
      tooth: 11,
      kind: "caries",
    })
    expect(foreign.status).toBeGreaterThanOrEqual(400)
    const own = await s.d.post(`/patients/${s.mine.id}/findings`, { tooth: 11, kind: "caries" })
    expect(own.status).toBe(201)
    expect((await s.c.get(`/patients/${s.other.id}/findings`)).body).toHaveLength(0)

    // Other bookings still block the slot and show up as busy, without patient data.
    const clash = await s.d.post("/appointments", {
      patientId: s.mine.id,
      unitId: s.unit.id,
      startsAt: at(11),
      endsAt: at(12),
    })
    expect(clash.body.code).toBe("APPOINTMENT_OVERLAP")
    const busy = await s.d.get(`/appointments/busy?from=${at(0)}&to=${at(23)}`)
    expect(busy.body).toHaveLength(2)
    expect(busy.body[1]).not.toHaveProperty("patientId")

    // A patient the doctor registers is theirs.
    const created = await s.d.post("/patients", { firstName: "Yeni", lastName: "Hasta" })
    expect(created.status).toBe(201)
    expect(names(await s.d.get("/patients"))).toEqual(["Benim", "Yeni"])

    // Booking a patient for the doctor (by the front desk) adds them to the team.
    await s.c.post("/appointments", {
      patientId: s.other.id,
      unitId: s.unit.id,
      doctorId: s.doctorId,
      startsAt: at(14),
      endsAt: at(15),
    })
    expect(names(await s.d.get("/patients"))).toEqual(["Başka", "Benim", "Yeni"])

    // The owner is never limited.
    expect(names(await s.c.get("/patients"))).toEqual(["Başka", "Benim", "Yeni"])
  })

  it("switching back to 'all' lifts the limit immediately", async () => {
    const s = await setup()
    await s.c.patch("/clinic", { settings: { doctorPatientScope: "own" } })
    expect(names(await s.d.get("/patients"))).toEqual(["Benim"])
    await s.c.patch("/clinic", { settings: { doctorPatientScope: "all" } })
    expect(names(await s.d.get("/patients"))).toEqual(["Başka", "Benim"])
  })
})
