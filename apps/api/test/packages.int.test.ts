import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addCalendarDays } from "@clinic/contracts"
import { signupOwner, startApp, type Client } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date())
const day = (n: number) => addCalendarDays(today, n)

type VaccineType = { id: string; name: string; kind: string; catalogId: string | null }
type Item = { id: string; stock: number; vaccineTypeId: string | null; lastLot: unknown }

async function setup() {
  const c = (await signupOwner(app, "Pati Veteriner", "vet")).client
  const list = (await c.get("/vaccine-types")).body as VaccineType[]
  const type = (name: string) => list.find((t) => t.name === name)!
  const res = await c.post("/animals", {
    name: "Tarçın",
    species: "cat",
    client: { firstName: "Ayşe", lastName: "Kaya", phone: "0532 444 55 66" },
  })
  expect(res.status).toBe(201)
  return { c, type, patientId: res.body.id as string }
}

const items = async (c: Client) => (await c.get("/inventory/items")).body as Item[]
const give = async (c: Client, patientId: string, body: Record<string, unknown>) => {
  const res = await c.post(`/patients/${patientId}/vaccinations`, body)
  if (res.status !== 201) throw new Error(`vaccination failed: ${JSON.stringify(res.body)}`)
  return res.body
}

describe("application types and stock products (K-050)", () => {
  it("defaults carry a kind; a product brings its type, lot and stock movement", async () => {
    const { c, type, patientId } = await setup()
    expect(type("Karma (kedi)").kind).toBe("vaccine")
    expect(type("İç parazit").kind).toBe("antiparasitic")
    expect(type("Ağrı kesici").kind).toBe("medication")

    const karma = type("Karma (kedi)")
    const created = await c.post("/inventory/items", {
      name: "Nobivac Tricat",
      category: "vaccine",
      unit: "doz",
      vaccineTypeId: karma.id,
    })
    expect(created.status).toBe(201)
    expect(created.body).toMatchObject({ category: "vaccine", vaccineTypeId: karma.id })
    const product = created.body as Item
    const buy = await c.post("/inventory/movements", {
      itemId: product.id,
      kind: "in",
      quantity: 10,
      lotNo: "A123",
      expiresOn: day(200),
    })
    expect(buy.status).toBe(201)
    expect(buy.body).toMatchObject({ stock: 10, lastLot: { lotNo: "A123", expiresOn: day(200) } })
    // Lot and expiry only on purchases.
    expect(
      (
        await c.post("/inventory/movements", {
          itemId: product.id,
          kind: "out",
          quantity: 1,
          lotNo: "X",
        })
      ).status,
    ).toBe(400)

    const shot = await give(c, patientId, {
      inventoryItemId: product.id,
      lotNo: "A123",
      expiresOn: day(200),
    })
    expect(shot).toMatchObject({
      vaccineTypeId: karma.id,
      kind: "vaccine",
      name: "Karma (kedi)",
      dose: 1,
      inventoryItemId: product.id,
      inventoryItemName: "Nobivac Tricat",
      expiresOn: day(200),
      package: null,
    })
    expect((await items(c)).find((i) => i.id === product.id)!.stock).toBe(9)
    const moves = (await c.get(`/inventory/movements?itemId=${product.id}`)).body
    expect(moves[0]).toMatchObject({
      kind: "use",
      quantity: -1,
      vaccinationId: shot.id,
      treatmentName: "Karma (kedi)",
    })

    // Out of stock is only a warning: the shot is saved and stock goes negative.
    await c.post("/inventory/movements", { itemId: product.id, kind: "count", quantity: 0 })
    const again = await give(c, patientId, { inventoryItemId: product.id, quantity: 2 })
    expect((await items(c)).find((i) => i.id === product.id)!.stock).toBe(-2)
    // Deleting the shot gives the stock back.
    expect((await c.delete(`/vaccinations/${again.id}`)).status).toBe(204)
    expect((await items(c)).find((i) => i.id === product.id)!.stock).toBe(0)

    // A product without a type is given under its own name, without a schedule.
    const parol = (await c.post("/inventory/items", { name: "Parol", category: "medicine" }))
      .body as Item
    const plain = await give(c, patientId, { inventoryItemId: parol.id })
    expect(plain).toMatchObject({ vaccineTypeId: null, name: "Parol", nextDueOn: null })

    // A type in use by a product cannot be deleted.
    expect((await c.delete(`/vaccine-types/${karma.id}`)).status).toBe(409)
    expect(
      (await c.post("/inventory/items", { name: "X", vaccineTypeId: crypto.randomUUID() })).status,
    ).toBe(400)
  })
})

describe("packages (K-050)", () => {
  async function withTemplate() {
    const s = await setup()
    const { c, type } = s
    const catalog = await c.post("/treatment-catalog", {
      category: "Paketler",
      name: "Yavru kedi paketi",
      scope: "general",
      price: 180_000,
    })
    expect(catalog.status).toBe(201)
    await c.patch(`/treatment-catalog/${type("Karma (kedi)").catalogId}`, { price: 50_000 })
    const karma = type("Karma (kedi)").id
    const kuduz = type("Kuduz").id
    const tpl = await c.post("/package-templates", {
      name: "Yavru kedi paketi",
      species: ["cat"],
      catalogId: catalog.body.id,
      items: [
        { vaccineTypeId: karma, offsetDays: 0, share: 60_000 },
        { vaccineTypeId: karma, offsetDays: 21, share: 60_000 },
        { vaccineTypeId: kuduz, offsetDays: 42, share: 60_000 },
      ],
    })
    expect(tpl.status).toBe(201)
    expect(tpl.body).toMatchObject({ price: 180_000, catalogName: "Yavru kedi paketi" })
    expect(tpl.body.items.map((i: { name: string }) => i.name)).toEqual([
      "Karma (kedi)",
      "Karma (kedi)",
      "Kuduz",
    ])
    return { ...s, karma, kuduz, templateId: tpl.body.id as string }
  }

  const account = async (c: Client, id: string) =>
    (await c.get(`/patients/${id}/account`)).body.summary as { charged: number }

  it("sells once, fills items free of charge, lists open items as due and completes", async () => {
    const { c, patientId, karma, kuduz, templateId } = await withTemplate()
    const sold = await c.post(`/patients/${patientId}/packages`, {
      templateId,
      startedOn: day(-21),
    })
    expect(sold.status).toBe(201)
    expect(sold.body).toMatchObject({ status: "active", price: 180_000, startedOn: day(-21) })
    expect(sold.body.items.map((i: { dueOn: string }) => i.dueOn)).toEqual([
      day(-21),
      today,
      day(21),
    ])
    expect((await account(c, patientId)).charged).toBe(180_000)

    // Due list: the first open item per type, from the package.
    let due = (await c.get("/vaccinations/due?window=all")).body
    expect(
      due.rows.map((r: { source: string; name: string; nextDueOn: string }) => [
        r.source,
        r.name,
        r.nextDueOn,
      ]),
    ).toEqual([
      ["package", "Karma (kedi)", day(-21)],
      ["package", "Kuduz", day(21)],
    ])
    expect(due.rows[0].packageName).toBe("Yavru kedi paketi")

    const first = await give(c, patientId, { vaccineTypeId: karma, givenOn: day(-21) })
    expect(first).toMatchObject({ planItemId: null, package: { name: "Yavru kedi paketi" } })
    // The shot's own next date stays out while the package owes that type.
    due = (await c.get("/vaccinations/due?window=all")).body
    expect(due.rows.map((r: { nextDueOn: string }) => r.nextDueOn)).toEqual([today, day(21)])
    expect(due.rows.every((r: { source: string }) => r.source === "package")).toBe(true)
    // Messaging audience reads the same rows.
    const audience = (await c.get("/messages/audience?audience=vaccines")).body
    expect(audience.rows.map((r: { relatedId: string }) => r.relatedId)).toContain(
      sold.body.items[1].id,
    )

    // Turning "Paketten düş" off charges normally and leaves the item open.
    const outside = await give(c, patientId, { vaccineTypeId: karma, fromPackage: false })
    expect(outside.package).toBeNull()
    expect(outside.planItemId).not.toBeNull()
    await c.delete(`/vaccinations/${outside.id}`)

    await give(c, patientId, { vaccineTypeId: karma })
    const last = await give(c, patientId, { vaccineTypeId: kuduz })
    expect((await account(c, patientId)).charged).toBe(180_000)
    let pkg = (await c.get(`/patients/${patientId}/packages`)).body[0]
    expect(pkg.status).toBe("completed")
    expect(pkg.items.every((i: { givenOn: string | null }) => i.givenOn)).toBe(true)
    // After the package, the shots remind by their own schedule: the template
    // had two Karma doses, the series has three.
    due = (await c.get("/vaccinations/due?window=all")).body
    expect(
      due.rows.map((r: { source: string; nextDueOn: string }) => [r.source, r.nextDueOn]),
    ).toEqual([["vaccination", day(21)]])

    // Deleting a filled shot reopens its item and the package.
    await c.delete(`/vaccinations/${last.id}`)
    pkg = (await c.get(`/patients/${patientId}/packages`)).body[0]
    expect(pkg.status).toBe("active")
    expect(pkg.items[2].vaccinationId).toBeNull()
  })

  it("cancelling keeps the given items' shares", async () => {
    const { c, patientId, karma, templateId } = await withTemplate()
    const sold = (await c.post(`/patients/${patientId}/packages`, { templateId })).body
    await give(c, patientId, { vaccineTypeId: karma })
    const cancelled = await c.post(`/patient-packages/${sold.id}/cancel`)
    expect(cancelled.status).toBe(200)
    expect(cancelled.body).toMatchObject({ status: "cancelled", kept: 60_000 })
    expect(cancelled.body.planItemId).not.toBe(sold.planItemId)
    expect((await account(c, patientId)).charged).toBe(60_000)
    const services = (await c.get(`/treatment-plan-items?patientId=${patientId}&status=done`)).body
    expect(services).toMatchObject([
      { name: "Yavru kedi paketi (iptal, yapılan kısım)", price: 60_000 },
    ])
    expect((await c.post(`/patient-packages/${sold.id}/cancel`)).status).toBe(409)
    // Cancelled packages no longer remind; the next shot is charged.
    const due = (await c.get("/vaccinations/due?window=all")).body
    expect(due.rows.every((r: { source: string }) => r.source === "vaccination")).toBe(true)
    const next = await give(c, patientId, { vaccineTypeId: karma })
    expect(next.package).toBeNull()

    // Nothing given: the whole sale is cancelled.
    const second = (await c.post(`/patients/${patientId}/packages`, { templateId })).body
    const none = (await c.post(`/patient-packages/${second.id}/cancel`)).body
    expect(none).toMatchObject({ kept: 0, planItemId: null })
  })

  it("templates are replaced as a whole, validated and closed to dental clinics", async () => {
    const { c, kuduz, templateId } = await withTemplate()
    const tpl = (await c.get("/package-templates")).body[0]
    const put = await c.put(`/package-templates/${templateId}`, {
      name: "Kuduz paketi",
      catalogId: tpl.catalogId,
      items: [{ vaccineTypeId: kuduz, offsetDays: 0 }],
    })
    expect(put.status).toBe(200)
    expect(put.body).toMatchObject({ name: "Kuduz paketi", items: [{ name: "Kuduz", share: 0 }] })
    expect(
      (
        await c.post("/package-templates", {
          name: "Boş",
          catalogId: tpl.catalogId,
          items: [],
        })
      ).status,
    ).toBe(400)
    expect(
      (
        await c.post("/package-templates", {
          name: "Yanlış",
          catalogId: crypto.randomUUID(),
          items: [{ vaccineTypeId: kuduz, offsetDays: 0 }],
        })
      ).status,
    ).toBe(400)
    expect((await c.delete(`/package-templates/${templateId}`)).status).toBe(204)

    const { client: dental } = await signupOwner(app)
    expect((await dental.get("/package-templates")).status).toBe(403)
  })
})
