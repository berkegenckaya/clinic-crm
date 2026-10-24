import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addMember, type Client, signupOwner, startApp } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

const at = (h: number, m = 0) => new Date(Date.UTC(2030, 0, 7, h, m)).toISOString()

async function setup() {
  const owner = await signupOwner(app)
  const c = owner.client
  const branch = (await c.get("/branches")).body[0]
  const unit1 = (await c.post("/units", { branchId: branch.id, name: "Ünit 1" })).body
  const unit2 = (await c.post("/units", { branchId: branch.id, name: "Ünit 2" })).body
  const patient = (await c.post("/patients", { firstName: "Ayşe", lastName: "Yılmaz" })).body
  const me = (await c.get("/members")).body[0]
  return { ...owner, c, branch, unit1, unit2, patient, doctorId: me.id as string }
}

const book = (c: Client, body: Record<string, unknown>) => c.post("/appointments", body)

describe("appointments", () => {
  it("creates, lists by range and returns patient + doctor names", async () => {
    const s = await setup()
    const r = await book(s.c, {
      patientId: s.patient.id,
      unitId: s.unit1.id,
      doctorId: s.doctorId,
      startsAt: at(9),
      endsAt: at(9, 30),
      title: "Kontrol",
    })
    expect(r.status).toBe(201)
    expect(r.body).toMatchObject({
      branchId: s.branch.id,
      status: "scheduled",
      doctorName: "Dr. Sahip",
      patient: { firstName: "Ayşe", lastName: "Yılmaz" },
    })

    const day = await s.c.get(`/appointments?from=${at(0)}&to=${at(23)}`)
    expect(day.body).toHaveLength(1)
    const other = await s.c.get(`/appointments?from=${at(10)}&to=${at(11)}`)
    expect(other.body).toHaveLength(0)
  })

  it("names the animal's species and owner in a vet clinic (K-053)", async () => {
    const { client: c } = await signupOwner(app, "Pati Veteriner", "vet")
    const unit = (await c.get("/units")).body[0]
    expect(unit.name).toBe("Muayene 1")
    const pet = await c.post("/animals", {
      name: "Benekli",
      species: "dog",
      client: { kind: "organization", firstName: "Patiler Derneği", phone: "0532 444 55 66" },
    })
    expect(pet.status).toBe(201)
    await book(c, { patientId: pet.body.id, unitId: unit.id, startsAt: at(9), endsAt: at(9, 30) })
    const [row] = (await c.get(`/appointments?from=${at(0)}&to=${at(23)}`)).body
    expect(row).toMatchObject({
      patient: { firstName: "Benekli" },
      animal: { species: "dog" },
      owner: { kind: "organization", firstName: "Patiler Derneği" },
    })
    // Dental rows carry neither.
    const s = await setup()
    await book(s.c, {
      patientId: s.patient.id,
      unitId: s.unit1.id,
      startsAt: at(9),
      endsAt: at(10),
    })
    const [dental] = (await s.c.get(`/appointments?from=${at(0)}&to=${at(23)}`)).body
    expect(dental).toMatchObject({ animal: null, owner: null })
  })

  it("warns about overlaps and saves them when forced (K-019)", async () => {
    const s = await setup()
    const base = { patientId: s.patient.id, startsAt: at(10), endsAt: at(11) }
    await book(s.c, { ...base, unitId: s.unit1.id, doctorId: s.doctorId })

    const sameUnit = await book(s.c, { ...base, unitId: s.unit1.id })
    expect(sameUnit.status).toBe(409)
    expect(sameUnit.body.code).toBe("APPOINTMENT_OVERLAP")
    expect(sameUnit.body.conflicts[0]).toMatchObject({ unit: true, doctor: false })

    const sameDoctor = await book(s.c, { ...base, unitId: s.unit2.id, doctorId: s.doctorId })
    expect(sameDoctor.body.conflicts[0]).toMatchObject({ unit: false, doctor: true })

    // Back to back is not an overlap.
    const next = await book(s.c, { ...base, unitId: s.unit1.id, startsAt: at(11), endsAt: at(12) })
    expect(next.status).toBe(201)

    const forced = await book(s.c, { ...base, unitId: s.unit1.id, force: true })
    expect(forced.status).toBe(201)
  })

  it("warns when the same patient is booked twice at once (K-053)", async () => {
    const s = await setup()
    const base = { patientId: s.patient.id, startsAt: at(10), endsAt: at(11) }
    await book(s.c, { ...base, unitId: s.unit1.id })
    const twice = await book(s.c, { ...base, unitId: s.unit2.id })
    expect(twice.status).toBe(409)
    expect(twice.body.conflicts[0]).toMatchObject({ unit: false, doctor: false, patient: true })
    const other = (await s.c.post("/patients", { firstName: "Ali", lastName: "Kaya" })).body
    expect((await book(s.c, { ...base, patientId: other.id, unitId: s.unit2.id })).status).toBe(201)
  })

  it("lists past appointments left open; arrived keeps the slot (K-053)", async () => {
    const s = await setup()
    const hour = 3_600_000
    // Two days back: today's open visits stay on the briefing, not on this list.
    const past = (h: number) => new Date(Date.now() - 48 * hour - h * hour).toISOString()
    const a = (
      await book(s.c, {
        patientId: s.patient.id,
        unitId: s.unit1.id,
        startsAt: past(5),
        endsAt: past(4),
      })
    ).body
    const b = (
      await book(s.c, {
        patientId: s.patient.id,
        unitId: s.unit1.id,
        startsAt: past(3),
        endsAt: past(2),
      })
    ).body
    const arrived = await s.c.patch(`/appointments/${b.id}`, { status: "arrived", version: 1 })
    expect(arrived.body.status).toBe("arrived")
    // Still occupies the unit.
    const clash = await book(s.c, {
      patientId: (await s.c.post("/patients", { firstName: "Ali", lastName: "Kaya" })).body.id,
      unitId: s.unit1.id,
      startsAt: past(3),
      endsAt: past(2),
    })
    expect(clash.status).toBe(409)

    const today = await book(s.c, {
      patientId: s.patient.id,
      unitId: s.unit2.id,
      startsAt: new Date(Date.now() - 60_000 * 2).toISOString(),
      endsAt: new Date(Date.now() - 60_000).toISOString(),
    })
    expect(today.status).toBe(201)
    const open = await s.c.get("/appointments/open")
    expect(open.status).toBe(200)
    expect(open.body.map((x: { id: string }) => x.id)).toEqual([b.id, a.id])

    await s.c.patch(`/appointments/${a.id}`, { status: "no_show", version: 1 })
    await s.c.patch(`/appointments/${b.id}`, { status: "completed", version: 2 })
    expect((await s.c.get("/appointments/open")).body).toHaveLength(0)
  })

  it("cancelled appointments free the slot; edits use optimistic locking", async () => {
    const s = await setup()
    const a = (
      await book(s.c, {
        patientId: s.patient.id,
        unitId: s.unit1.id,
        startsAt: at(14),
        endsAt: at(15),
      })
    ).body
    const cancelled = await s.c.patch(`/appointments/${a.id}`, {
      status: "cancelled",
      version: a.version,
    })
    expect(cancelled.body.status).toBe("cancelled")
    expect(
      (await s.c.patch(`/appointments/${a.id}`, { notes: "eski", version: a.version })).body.code,
    ).toBe("VERSION_CONFLICT")

    const b = await book(s.c, {
      patientId: s.patient.id,
      unitId: s.unit1.id,
      startsAt: at(14),
      endsAt: at(15),
    })
    expect(b.status).toBe(201)
    expect((await s.c.delete(`/appointments/${b.body.id}`)).status).toBe(204)
  })

  it("rejects bad references and times", async () => {
    const s = await setup()
    const other = await setup()
    const base = { patientId: s.patient.id, unitId: s.unit1.id, startsAt: at(9), endsAt: at(10) }
    expect((await book(s.c, { ...base, unitId: other.unit1.id })).body.code).toBe("INVALID_UNIT")
    expect((await book(s.c, { ...base, patientId: other.patient.id })).body.code).toBe(
      "INVALID_PATIENT",
    )
    expect((await book(s.c, { ...base, doctorId: other.doctorId })).body.code).toBe(
      "INVALID_DOCTOR",
    )
    expect((await book(s.c, { ...base, endsAt: at(8) })).status).toBe(400)
  })

  it("is invisible to other clinics and to roles without calendar access", async () => {
    const s = await setup()
    const a = (
      await book(s.c, {
        patientId: s.patient.id,
        unitId: s.unit1.id,
        startsAt: at(9),
        endsAt: at(10),
      })
    ).body
    const other = await setup()
    expect((await other.c.get(`/appointments/${a.id}`)).status).toBe(404)
    expect((await other.c.get(`/appointments?from=${at(0)}&to=${at(23)}`)).body).toHaveLength(0)

    const accountant = await addMember(app, s.c, "accountant")
    expect(
      (await accountant.client.get(`/appointments?from=${at(0)}&to=${at(23)}`)).body.code,
    ).toBe("PERMISSION_DENIED")
    const assistant = await addMember(app, s.c, "assistant")
    expect((await assistant.client.get(`/appointments/${a.id}`)).status).toBe(200)
  })
})

describe("realtime calendar (K-038)", () => {
  it("streams a change notice without patient data after a booking", async () => {
    const s = await setup()
    await app.listen({ port: 0, host: "127.0.0.1" })
    const address = app.getHttpServer().address() as { port: number }
    const abort = new AbortController()
    const res = await fetch(`http://127.0.0.1:${address.port}/api/v1/events`, {
      headers: {
        cookie: Object.entries(s.c.cookies)
          .map(([k, v]) => `${k}=${v}`)
          .join("; "),
      },
      signal: abort.signal,
    })
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toContain("text/event-stream")
    const reader = res.body!.getReader()
    const decoder = new TextDecoder()
    let text = ""
    const received = (async () => {
      while (!text.includes("data: ")) {
        const { value, done } = await reader.read()
        if (done) break
        text += decoder.decode(value)
      }
      return text
    })()
    // Give the subscriber a moment to attach before writing.
    await new Promise((r) => setTimeout(r, 200))
    await book(s.c, { patientId: s.patient.id, unitId: s.unit1.id, startsAt: at(8), endsAt: at(9) })
    const body = await received
    abort.abort()
    const event = JSON.parse(/data: (.*)\n/.exec(body)![1]!)
    expect(event).toEqual({ type: "appointments", branchId: s.branch.id })
    expect(body).not.toContain("Ayşe")
  })
})
