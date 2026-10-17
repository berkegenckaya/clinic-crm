import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addMember, signupOwner, startApp } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

async function setup() {
  const owner = await signupOwner(app)
  const c = owner.client
  const item = (
    await c.post("/inventory/items", {
      name: "Kompozit A2",
      category: "restorative",
      unit: "şırınga",
      minStock: 2,
    })
  ).body
  return { ...owner, c, item }
}

const stockOf = async (s: Awaited<ReturnType<typeof setup>>) =>
  (await s.c.get("/inventory/items")).body.find((i: { id: string }) => i.id === s.item.id)

describe("inventory (K-031)", () => {
  it("keeps a ledger: purchase, waste, stock take", async () => {
    const s = await setup()
    expect(s.item).toMatchObject({ stock: 0, low: true, unit: "şırınga" })

    const buy = await s.c.post("/inventory/movements", {
      itemId: s.item.id,
      kind: "in",
      quantity: 10,
      unitCost: 25_000,
      recordExpense: true,
    })
    expect(buy.status).toBe(201)
    expect(buy.body).toMatchObject({ stock: 10, low: false, unitCost: 25_000 })
    const expenses = (await s.c.get(`/expenses?from=2000-01-01&to=2100-01-01`)).body
    expect(expenses).toEqual([expect.objectContaining({ category: "supplies", amount: 250_000 })])

    await s.c.post("/inventory/movements", { itemId: s.item.id, kind: "out", quantity: 1.5 })
    const count = await s.c.post("/inventory/movements", {
      itemId: s.item.id,
      kind: "count",
      quantity: 7,
    })
    expect(count.body.stock).toBe(7)
    // Counting the same stock again changes nothing.
    await s.c.post("/inventory/movements", { itemId: s.item.id, kind: "count", quantity: 7 })

    const moves = (await s.c.get(`/inventory/movements?itemId=${s.item.id}`)).body
    expect(moves.map((m: { kind: string; quantity: number }) => [m.kind, m.quantity])).toEqual([
      ["count", -1.5],
      ["out", -1.5],
      ["in", 10],
    ])
    expect(
      (await s.c.post("/inventory/movements", { itemId: s.item.id, kind: "in", quantity: 0 }))
        .status,
    ).toBe(400)
  })

  it("uses linked materials when a treatment is done and gives them back on undo", async () => {
    const s = await setup()
    await s.c.post("/inventory/movements", { itemId: s.item.id, kind: "in", quantity: 5 })
    const catalog = (
      await s.c.post("/treatment-catalog", {
        category: "Restoratif",
        name: "Dolgu",
        scope: "tooth",
      })
    ).body
    const link = await s.c.put(`/treatment-catalog/${catalog.id}/materials`, {
      materials: [{ itemId: s.item.id, quantity: 0.5 }],
    })
    expect(link.status).toBe(200)
    expect((await s.c.get("/inventory/materials")).body).toEqual([
      expect.objectContaining({ catalogId: catalog.id, itemId: s.item.id, quantity: 0.5 }),
    ])

    const patient = (await s.c.post("/patients", { firstName: "Ayşe", lastName: "Yılmaz" })).body
    const plan = (await s.c.post(`/patients/${patient.id}/treatment-plans`, { name: "Plan" })).body
    const items = (
      await s.c.post(`/treatment-plans/${plan.id}/items`, {
        catalogId: catalog.id,
        teeth: [16, 26],
        done: true,
      })
    ).body
    expect((await stockOf(s)).stock).toBe(4)
    const uses = (await s.c.get(`/inventory/movements?itemId=${s.item.id}`)).body.filter(
      (m: { kind: string }) => m.kind === "use",
    )
    expect(uses).toHaveLength(2)
    expect(uses[0]).toMatchObject({ treatmentName: "Dolgu", quantity: -0.5 })

    await s.c.patch(`/treatment-plan-items/${items[0].id}`, { status: "planned" })
    expect((await stockOf(s)).stock).toBe(4.5)
    await s.c.patch(`/treatment-plan-items/${items[0].id}`, { status: "done" })
    expect((await stockOf(s)).stock).toBe(4)
  })

  it("warns about low stock and hides costs from doctors' roles", async () => {
    const s = await setup()
    await s.c.post("/inventory/movements", {
      itemId: s.item.id,
      kind: "in",
      quantity: 1,
      unitCost: 30_000,
    })
    const n = (await s.c.get("/notifications")).body.items.filter(
      (i: { kind: string }) => i.kind === "stock_low",
    )
    expect(n).toEqual([
      expect.objectContaining({
        key: `stock.low:${s.item.id}:1`,
        data: expect.objectContaining({ name: "Kompozit A2", stock: 1 }),
      }),
    ])

    const assistant = await addMember(app, s.c, "assistant")
    const seen = (await assistant.client.get("/inventory/items")).body[0]
    expect(seen).toMatchObject({ stock: 1, unitCost: null })
    expect(
      (
        await assistant.client.post("/inventory/movements", {
          itemId: s.item.id,
          kind: "in",
          quantity: 1,
          unitCost: 1,
          recordExpense: true,
        })
      ).status,
    ).toBe(403)
    const accountant = await addMember(app, s.c, "accountant")
    expect((await accountant.client.get("/inventory/items")).status).toBe(200)
    expect((await accountant.client.post("/inventory/items", { name: "Eldiven" })).status).toBe(403)

    const other = await signupOwner(app)
    expect((await other.client.get("/inventory/items")).body).toEqual([])
    expect(
      (
        await other.client.post("/inventory/movements", {
          itemId: s.item.id,
          kind: "in",
          quantity: 1,
        })
      ).status,
    ).toBe(404)
  })
})
