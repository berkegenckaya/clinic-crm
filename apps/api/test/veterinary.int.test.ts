import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addMember, signupOwner, startApp, totp, type Client } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

const owner = { firstName: "Ahmet", lastName: "Yılmaz", phone: "0532 111 22 33" }

async function vetClinic() {
  return (await signupOwner(app, "Pati Veteriner", "vet")).client
}

async function animal(c: Client, body: Record<string, unknown>) {
  const res = await c.post("/animals", { species: "cat", ...body })
  if (res.status !== 201) throw new Error(`animal failed: ${JSON.stringify(res.body)}`)
  return res.body as { id: string; lastName: string; phoneE164: string; version: number }
}

describe("veterinary owners and animals (K-045)", () => {
  it("an owner with two animals: copies, search, services, payment and the owner's balance", async () => {
    const c = await vetClinic()
    const pamuk = await animal(c, {
      name: "Pamuk",
      breed: "British Shorthair",
      gender: "female",
      neutered: true,
      alerts: ["Isırır"],
      client: owner,
    })
    // The animal carries the owner's surname and phone (reminders, search).
    expect(pamuk.lastName).toBe("Yılmaz")
    expect(pamuk.phoneE164).toBe("+905321112233")
    const { owner: o, profile } = (await c.get(`/patients/${pamuk.id}/animal`)).body
    expect(profile).toMatchObject({ species: "cat", neutered: true, alerts: ["Isırır"] })
    const karabas = await animal(c, { name: "Karabaş", species: "dog", clientId: o.id })

    // Found by the owner's first name, with species and owner in the row.
    const found = (await c.get("/patients?q=ahmet")).body.items
    expect(found.map((p: { firstName: string }) => p.firstName).sort()).toEqual([
      "Karabaş",
      "Pamuk",
    ])
    expect(found[0]).toMatchObject({ owner: { id: o.id, firstName: "Ahmet" } })
    expect((await c.get("/clients?q=karabas")).body.items).toMatchObject([
      { id: o.id, petCount: 2, balance: 0 },
    ])

    // Services are added as done; the services record is not a plan card.
    const exam = await c.post(`/patients/${pamuk.id}/services`, { name: "Muayene", price: 45_000 })
    expect(exam.status).toBe(201)
    expect(exam.body.status).toBe("done")
    await c.post(`/patients/${pamuk.id}/services`, { name: "Kuduz aşısı", price: 30_000 })
    await c.post(`/patients/${karabas.id}/services`, { name: "Karma aşı", price: 90_000 })
    expect((await c.get(`/patients/${pamuk.id}/treatment-plans`)).body).toEqual([])
    const done = await c.get(`/treatment-plan-items?patientId=${pamuk.id}&status=done`)
    expect(done.body).toHaveLength(2)
    expect(
      (await c.patch(`/treatment-plans/${exam.body.planId}`, { name: "X", version: 1 })).body.code,
    ).toBe("PLAN_LOCKED")

    // Money is taken per animal; the owner sees the total.
    await c.post(`/patients/${pamuk.id}/payments`, { method: "cash", amount: 30_000 })
    const detail = (await c.get(`/clients/${o.id}`)).body
    expect(detail.balance).toBe(135_000)
    expect(
      Object.fromEntries(
        detail.animals.map((a: { name: string; balance: number }) => [a.name, a.balance]),
      ),
    ).toEqual({ Pamuk: 45_000, Karabaş: 90_000 })
    const account = (await c.get(`/clients/${o.id}/account`)).body
    expect(account.summary).toMatchObject({ charged: 165_000, received: 30_000, balance: 135_000 })
    expect(account.charges).toHaveLength(3)
    expect(account.payments[0].patient).toMatchObject({ id: pamuk.id, firstName: "Pamuk" })

    // A new phone or surname reaches every animal.
    await c.patch(`/clients/${o.id}`, { lastName: "Kaya", phone: "0533 999 88 77", version: 1 })
    const k = (await c.get(`/patients/${karabas.id}`)).body
    expect(k).toMatchObject({ lastName: "Kaya", phoneE164: "+905339998877" })

    // An owner with animals cannot be deleted.
    expect((await c.delete(`/clients/${o.id}`)).body.code).toBe("CLIENT_HAS_PATIENTS")
  })

  it("owners: organisations need no surname, people do; chips are unique; animals can move", async () => {
    const c = await vetClinic()
    const shelter = await c.post("/clients", {
      kind: "organization",
      firstName: "Kadıköy Barınağı",
    })
    expect(shelter.status).toBe(201)
    expect((await c.post("/clients", { firstName: "Ayşe" })).status).toBe(400)
    const ayse = (await c.post("/clients", { firstName: "Ayşe", lastName: "Demir" })).body

    const stray = await animal(c, {
      name: "Sarı",
      species: "dog",
      microchipNo: "900123456789012",
      clientId: shelter.body.id,
    })
    expect(stray.lastName).toBe("Kadıköy Barınağı")
    const twin = await c.post("/animals", {
      name: "Sarı 2",
      species: "dog",
      microchipNo: "900123456789012",
      clientId: shelter.body.id,
    })
    expect(twin.body.code).toBe("MICROCHIP_EXISTS")

    // Adopted: the animal moves to its new owner.
    const moved = await c.patch(`/patients/${stray.id}/animal`, {
      clientId: ayse.id,
      neutered: true,
      version: stray.version,
    })
    expect(moved.status).toBe(200)
    expect(moved.body.lastName).toBe("Demir")
    expect((await c.get(`/patients/${stray.id}/animal`)).body).toMatchObject({
      owner: { id: ayse.id },
      profile: { neutered: true },
    })
    expect((await c.delete(`/clients/${shelter.body.id}`)).status).toBe(204)
    expect((await c.get(`/clients/${shelter.body.id}`)).status).toBe(404)
  })

  it("is closed to dental clinics", async () => {
    const { client: c } = await signupOwner(app)
    const p = (await c.post("/patients", { firstName: "Ali", lastName: "Veli" })).body
    expect((await c.get("/clients")).body.code).toBe("VERTICAL_MISMATCH")
    expect((await c.post(`/patients/${p.id}/services`, { name: "Muayene" })).body.code).toBe(
      "VERTICAL_MISMATCH",
    )
  })

  it("a doctor limited to their own patients sees only their animals' owners, without money", async () => {
    const c = await vetClinic()
    const mine = await animal(c, { name: "Benim", client: owner })
    await animal(c, { name: "Başka", client: { firstName: "Zeynep", lastName: "Ak" } })
    const doctor = await addMember(app, c, "doctor")
    const s = await doctor.client.post("/auth/totp/setup")
    await doctor.client.post("/auth/totp/enable", { code: await totp(s.body.secret) })
    const members = (await c.get("/members")).body as { id: string; role: string }[]
    const doctorId = members.find((m) => m.role === "doctor")!.id
    await c.post(`/patients/${mine.id}/services`, { name: "Muayene", doctorId })
    await c.post(`/patients/${mine.id}/treatment-plans`, { name: "Kontrol", doctorId })
    await c.patch("/clinic", { settings: { doctorPatientScope: "own" } })

    const list = (await doctor.client.get("/clients")).body.items
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ firstName: "Ahmet", balance: null })
    const other = (await c.get("/clients?q=zeynep")).body.items[0]
    expect((await doctor.client.get(`/clients/${other.id}`)).status).toBe(404)
    expect((await doctor.client.get(`/clients/${other.id}/account`)).status).toBe(403)
  })
})
