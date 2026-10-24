import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addMember, signupOwner, startApp, totp, type Client } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

type CatalogItem = { id: string; name: string; price: number | null }
type PlanItem = { id: string; name: string; status: string; price: number }

async function setup() {
  const c = (await signupOwner(app, "Pati Veteriner", "vet")).client
  const res = await c.post("/animals", {
    name: "Mırmır",
    species: "cat",
    client: { firstName: "Ayşe", lastName: "Kaya", phone: "0532 444 55 66" },
  })
  expect(res.status).toBe(201)
  return { c, patientId: res.body.id as string }
}

const catalog = async (c: Client) => (await c.get("/treatment-catalog")).body as CatalogItem[]
const services = async (c: Client, patientId: string) =>
  (await c.get(`/treatment-plan-items?patientId=${patientId}&limit=500`)).body as PlanItem[]

describe("examinations (V3a, K-051)", () => {
  it("records SOAP notes and vitals and charges the examination service", async () => {
    const { c, patientId } = await setup()
    const exam = (await catalog(c)).find((i) => i.name === "Muayene")!
    await c.patch(`/treatment-catalog/${exam.id}`, { price: 60_000 })

    const res = await c.post(`/patients/${patientId}/visits`, {
      weightKg: 4.25,
      temperatureC: 38.9,
      heartRate: 180,
      respiratoryRate: 30,
      bodyCondition: 5,
      complaint: "Kulağını kaşıyor",
      findings: "Sağ kulakta kızarıklık",
      diagnosis: "Otitis externa",
      plan: "Damla, 7 gün sonra kontrol",
    })
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({
      weightKg: 4.25,
      temperatureC: 38.9,
      bodyCondition: 5,
      diagnosis: "Otitis externa",
      doctorName: expect.any(String),
      fee: { name: "Muayene", price: 60_000 },
    })
    const visitId = res.body.id as string
    expect((await services(c, patientId)).find((i) => i.name === "Muayene")).toMatchObject({
      status: "done",
      price: 60_000,
    })

    // Without the charge, and with bad vitals.
    const free = await c.post(`/patients/${patientId}/visits`, { charge: false, weightKg: 4.4 })
    expect(free.body.fee).toBeNull()
    expect((await c.post(`/patients/${patientId}/visits`, { temperatureC: 50 })).status).toBe(400)
    expect((await c.post(`/patients/${patientId}/visits`, { weightKg: 1.234 })).status).toBe(400)
    const future = new Date(Date.now() + 86_400_000).toISOString()
    expect((await c.post(`/patients/${patientId}/visits`, { visitedAt: future })).status).toBe(400)

    // Newest first; fields can be cleared.
    const edited = await c.patch(`/visits/${visitId}`, { plan: null, heartRate: null })
    expect(edited.body).toMatchObject({ plan: null, heartRate: null, diagnosis: "Otitis externa" })
    const list = (await c.get(`/patients/${patientId}/visits`)).body as { id: string }[]
    expect(list.map((v) => v.id)).toEqual([free.body.id, visitId])
    expect((await c.get("/visit-diagnoses")).body).toEqual(["Otitis externa"])

    // Deleting the visit cancels its fee.
    expect((await c.delete(`/visits/${visitId}`)).status).toBe(204)
    expect((await services(c, patientId)).find((i) => i.name === "Muayene")!.status).toBe(
      "cancelled",
    )
  })

  it("follows the clinic's examination service setting", async () => {
    const { c, patientId } = await setup()
    const check = (await catalog(c)).find((i) => i.name === "Kontrol muayenesi")!
    await c.patch("/clinic", { settings: { examCatalogId: check.id } })
    const a = await c.post(`/patients/${patientId}/visits`, {})
    expect(a.body.fee).toMatchObject({ name: "Kontrol muayenesi" })
    await c.patch("/clinic", { settings: { examCatalogId: null } })
    const b = await c.post(`/patients/${patientId}/visits`, {})
    expect(b.body.fee).toBeNull()
  })

  it("links prescriptions and applications to the visit; they outlive it", async () => {
    const { c, patientId } = await setup()
    const visit = (await c.post(`/patients/${patientId}/visits`, { charge: false })).body
    const rx = await c.post(`/patients/${patientId}/prescriptions`, {
      visitId: visit.id,
      items: [
        { name: "Otomax damla", dose: "3 damla", frequency: "Günde 2", duration: "7 gün" },
        { name: "Meloksikam", instructions: "Tok karnına" },
      ],
      notes: "Kontrol 7 gün sonra",
    })
    expect(rx.status).toBe(201)
    expect(rx.body).toMatchObject({
      visitId: visit.id,
      items: [
        { name: "Otomax damla", dose: "3 damla", frequency: "Günde 2", inventoryItemId: null },
        { name: "Meloksikam", dose: null, instructions: "Tok karnına" },
      ],
    })
    expect((await c.post(`/patients/${patientId}/prescriptions`, { items: [] })).status).toBe(400)

    const types = (await c.get("/vaccine-types")).body as { id: string; name: string }[]
    const shot = await c.post(`/patients/${patientId}/vaccinations`, {
      vaccineTypeId: types.find((t) => t.name === "Ağrı kesici")!.id,
      visitId: visit.id,
      charge: false,
    })
    expect(shot.status).toBe(201)
    expect(shot.body.visitId).toBe(visit.id)

    // Another animal's visit cannot be linked.
    const other = await c.post("/animals", {
      name: "Duman",
      species: "dog",
      client: { firstName: "Ali", lastName: "Veli" },
    })
    expect(
      (
        await c.post(`/patients/${other.body.id}/prescriptions`, {
          visitId: visit.id,
          items: [{ name: "X" }],
        })
      ).status,
    ).toBe(400)

    const updated = await c.patch(`/prescriptions/${rx.body.id}`, {
      items: [{ name: "Otomax damla", dose: "4 damla" }],
      notes: null,
    })
    expect(updated.body).toMatchObject({ items: [{ dose: "4 damla" }], notes: null })

    await c.delete(`/visits/${visit.id}`)
    const left = (await c.get(`/patients/${patientId}/prescriptions`)).body
    expect(left).toMatchObject([{ id: rx.body.id, visitId: null }])
    const shots = (await c.get(`/patients/${patientId}/vaccinations`)).body
    expect(shots).toMatchObject([{ id: shot.body.id, visitId: null }])

    expect((await c.delete(`/prescriptions/${rx.body.id}`)).status).toBe(204)
    expect((await c.get(`/patients/${patientId}/prescriptions`)).body).toEqual([])
  })

  it("is closed to dental clinics", async () => {
    const { client: c } = await signupOwner(app)
    expect((await c.get("/visit-diagnoses")).status).toBe(403)
  })

  it("a doctor limited to their own patients sees only their animals' visits", async () => {
    const { c, patientId } = await setup()
    const doctor = await addMember(app, c, "doctor")
    const s = await doctor.client.post("/auth/totp/setup")
    await doctor.client.post("/auth/totp/enable", { code: await totp(s.body.secret) })
    const members = (await c.get("/members")).body as { id: string; role: string }[]
    const doctorId = members.find((m) => m.role === "doctor")!.id
    const mine = await c.post("/animals", {
      name: "Benim",
      species: "dog",
      client: { firstName: "A", lastName: "B" },
    })
    // Examining the animal puts the doctor on its care team.
    await c.post(`/patients/${mine.body.id}/visits`, { doctorId, charge: false })
    const theirs = await c.post(`/patients/${patientId}/visits`, { charge: false })
    await c.patch("/clinic", { settings: { doctorPatientScope: "own" } })

    expect((await doctor.client.get(`/patients/${mine.body.id}/visits`)).body).toHaveLength(1)
    expect((await doctor.client.get(`/patients/${patientId}/visits`)).status).toBe(404)
    expect((await doctor.client.patch(`/visits/${theirs.body.id}`, { plan: "x" })).status).toBe(404)
  })
})
