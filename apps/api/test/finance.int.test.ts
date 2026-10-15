import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addMember, adminPool, signupOwner, startApp } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

const day = 86_400_000
const range = () => ({
  from: new Date(Date.now() - 30 * day).toISOString(),
  to: new Date(Date.now() + day).toISOString(),
})
const q = (o: Record<string, string>) => `?${new URLSearchParams(o)}`

/** A patient with an approved plan: two lines done (1 000 ₺ + 500 ₺), one planned (2 000 ₺). */
async function setup() {
  const owner = await signupOwner(app)
  const c = owner.client
  const patient = (await c.post("/patients", { firstName: "Ayşe", lastName: "Yılmaz" })).body
  const plan = (await c.post(`/patients/${patient.id}/treatment-plans`, { name: "Plan" })).body
  const add = async (name: string, price: number, done: boolean) =>
    (await c.post(`/treatment-plans/${plan.id}/items`, { name, price, done })).body[0]
  const filling = await add("Dolgu", 100_000, true)
  const cleaning = await add("Temizlik", 50_000, true)
  const crown = await add("Kron", 200_000, false)
  const account = () => c.get(`/patients/${patient.id}/account`)
  return { ...owner, c, patient, plan, filling, cleaning, crown, account }
}

describe("patient account", () => {
  it("owes performed treatments, payments and refunds move the balance", async () => {
    const s = await setup()
    let a = (await s.account()).body
    expect(a.summary).toMatchObject({
      charged: 150_000,
      received: 0,
      balance: 150_000,
      planned: 200_000,
    })
    expect(a.charges).toHaveLength(2)

    const pay = await s.c.post(`/patients/${s.patient.id}/payments`, {
      method: "cash",
      amount: 120_000,
      planId: s.plan.id,
    })
    expect(pay.status).toBe(201)
    expect(pay.body).toMatchObject({ kind: "payment", receiptNo: 1, planName: "Plan" })
    const second = await s.c.post(`/patients/${s.patient.id}/payments`, {
      method: "card",
      amount: 80_000,
    })
    expect(second.body.receiptNo).toBe(2)
    await s.c.post(`/patients/${s.patient.id}/payments`, {
      kind: "refund",
      method: "cash",
      amount: 10_000,
    })

    a = (await s.account()).body
    // 150 000 − (200 000 − 10 000) = −40 000: money in advance.
    expect(a.summary).toMatchObject({ received: 200_000, refunded: 10_000, balance: -40_000 })

    // Cancelling takes the payment out of the balance; it stays listed.
    const cancel = await s.c.post(`/payments/${second.body.id}/cancel`, { reason: "Yanlış tutar" })
    expect(cancel.body.cancelledAt).toBeTruthy()
    expect(
      (await s.c.post(`/payments/${second.body.id}/cancel`, { reason: "Tekrar" })).body.code,
    ).toBe("PAYMENT_CANCELLED")
    a = (await s.account()).body
    expect(a.summary.balance).toBe(40_000)
    expect(a.payments).toHaveLength(3)

    expect(
      (await s.c.post(`/patients/${s.patient.id}/payments`, { method: "cash", amount: 0 })).status,
    ).toBe(400)
    const other = await setup()
    expect(
      (
        await s.c.post(`/patients/${s.patient.id}/payments`, {
          method: "cash",
          amount: 1,
          planId: other.plan.id,
        })
      ).body.code,
    ).toBe("INVALID_PLAN")
  })

  it("payments are immutable in the database", async () => {
    const s = await setup()
    const pay = (
      await s.c.post(`/patients/${s.patient.id}/payments`, { method: "cash", amount: 1 })
    ).body
    const pool = adminPool()
    try {
      // Even the superuser is stopped by the guard trigger.
      await expect(
        pool.query("update app.payments set amount = 2 where id = $1", [pay.id]),
      ).rejects.toThrow(/immutable/)
      await expect(pool.query("delete from app.payments where id = $1", [pay.id])).rejects.toThrow(
        /cancelled, not deleted/,
      )
    } finally {
      await pool.end()
    }
  })

  it("discounts: per line while planned, spread over a plan in proportion", async () => {
    const s = await setup()
    expect(
      (await s.c.patch(`/treatment-plan-items/${s.filling.id}`, { discount: 1 })).body.code,
    ).toBe("ITEM_NOT_PLANNED")
    expect(
      (await s.c.patch(`/treatment-plan-items/${s.crown.id}`, { discount: 300_000 })).body.code,
    ).toBe("DISCOUNT_TOO_HIGH")
    const d = await s.c.patch(`/treatment-plan-items/${s.crown.id}`, { discount: 20_000 })
    expect(d.body.discount).toBe(20_000)
    // A lower price caps the discount.
    const capped = await s.c.patch(`/treatment-plan-items/${s.crown.id}`, { price: 10_000 })
    expect(capped.body).toMatchObject({ price: 10_000, discount: 10_000 })
    await s.c.patch(`/treatment-plan-items/${s.crown.id}`, { price: 200_000, discount: 0 })

    const extra = (
      await s.c.post(`/treatment-plans/${s.plan.id}/items`, { name: "İmplant", price: 100_000 })
    ).body[0]
    const plan = await s.c.post(`/treatment-plans/${s.plan.id}/discount`, {
      type: "percent",
      value: 10,
    })
    const items = plan.body.items as { id: string; discount: number }[]
    expect(items.find((i) => i.id === s.crown.id)!.discount).toBe(20_000)
    expect(items.find((i) => i.id === extra.id)!.discount).toBe(10_000)
    expect(items.find((i) => i.id === s.filling.id)!.discount).toBe(0)

    // Uneven split still adds up to the exact amount.
    const odd = await s.c.post(`/treatment-plans/${s.plan.id}/discount`, {
      type: "amount",
      value: 1_001,
    })
    const sum = (odd.body.items as { discount: number }[]).reduce((t, i) => t + i.discount, 0)
    expect(sum).toBe(1_001)

    await s.c.patch(`/treatment-plan-items/${s.crown.id}`, { status: "done" })
    const a = (await s.account()).body
    const crownCharge = a.charges.find((c: any) => c.id === s.crown.id)
    expect(crownCharge.price - crownCharge.discount).toBe(200_000 - crownCharge.discount)
    expect(a.summary.discount).toBe(crownCharge.discount)
  })
})

describe("instalments", () => {
  it("splits evenly and applies payments in due order", async () => {
    const s = await setup()
    const past = new Date(Date.now() - 40 * day).toISOString().slice(0, 10)
    const created = await s.c.post(`/patients/${s.patient.id}/installment-plans`, {
      total: 100_000,
      count: 3,
      firstDueDate: past,
    })
    expect(created.status).toBe(201)
    expect(created.body.installments.map((i: any) => i.amount)).toEqual([33_333, 33_333, 33_334])
    expect(created.body.installments[0].status).toBe("overdue")
    expect(
      (
        await s.c.post(`/patients/${s.patient.id}/installment-plans`, {
          total: 1,
          count: 1,
          firstDueDate: past,
        })
      ).body.code,
    ).toBe("SCHEDULE_EXISTS")

    await s.c.post(`/patients/${s.patient.id}/payments`, { method: "cash", amount: 40_000 })
    const plan = (await s.account()).body.installmentPlan
    expect(plan.installments.map((i: any) => i.paid)).toEqual([33_333, 6_667, 0])
    expect(plan.installments[0].status).toBe("paid")

    const debtors = (await s.c.get("/finance/debtors")).body
    expect(debtors).toHaveLength(1)
    expect(debtors[0]).toMatchObject({ balance: 110_000, patient: { id: s.patient.id } })

    expect((await s.c.delete(`/installment-plans/${plan.id}`)).status).toBe(204)
    expect((await s.account()).body.installmentPlan).toBeNull()
  })
})

describe("clinic finance", () => {
  it("summary, payments list, debtors, expenses and doctor earnings", async () => {
    const s = await setup()
    await s.c.post(`/patients/${s.patient.id}/payments`, { method: "cash", amount: 30_000 })
    await s.c.post(`/patients/${s.patient.id}/payments`, { method: "card", amount: 20_000 })
    const today = new Date().toISOString().slice(0, 10)
    const exp = await s.c.post("/expenses", {
      category: "lab",
      amount: 15_000,
      method: "transfer",
      spentOn: today,
    })
    expect(exp.status).toBe(201)
    expect((await s.c.patch(`/expenses/${exp.body.id}`, { amount: 16_000 })).body.amount).toBe(
      16_000,
    )

    const sum = (await s.c.get(`/finance/summary${q(range())}`)).body
    expect(sum).toMatchObject({
      received: 50_000,
      net: 50_000,
      expenses: 16_000,
      charged: 150_000,
      receivable: 100_000,
      debtorCount: 1,
    })
    expect(sum.byMethod).toHaveLength(2)

    const list = (await s.c.get(`/payments${q({ ...range(), method: "card" })}`)).body
    expect(list).toHaveLength(1)
    expect(list[0].patient).toMatchObject({ id: s.patient.id, fileNo: 1 })

    const debtors = (await s.c.get("/finance/debtors")).body
    expect(debtors[0]).toMatchObject({ balance: 100_000, oldestDebtAt: expect.any(String) })

    const earnings = (await s.c.get(`/finance/earnings${q(range())}`)).body
    expect(earnings).toHaveLength(1)
    expect(earnings[0]).toMatchObject({ total: 150_000, count: 2, commission: null })
    const me = earnings[0].membershipId
    await s.c.patch(`/finance/commissions/${me}`, { rateBp: 2500 })
    expect((await s.c.get(`/finance/earnings${q(range())}`)).body[0].commission).toBe(37_500)

    expect((await s.c.delete(`/expenses/${exp.body.id}`)).status).toBe(204)
    expect((await s.c.get(`/expenses${q({ from: today, to: today })}`)).body).toHaveLength(0)
  })

  it("roles: assistant collects, accountant manages; clinics isolated", async () => {
    const s = await setup()
    const url = `/patients/${s.patient.id}`
    const assistant = await addMember(app, s.c, "assistant")
    expect((await assistant.client.get(`${url}/account`)).status).toBe(200)
    const pay = await assistant.client.post(`${url}/payments`, { method: "cash", amount: 1_000 })
    expect(pay.status).toBe(201)
    expect(
      (await assistant.client.post(`/payments/${pay.body.id}/cancel`, { reason: "hata" })).body
        .code,
    ).toBe("PERMISSION_DENIED")
    expect((await assistant.client.get("/finance/debtors")).body.code).toBe("PERMISSION_DENIED")
    expect(
      (await assistant.client.post(`${url}/exports`, { kind: "receipt", paymentId: pay.body.id }))
        .status,
    ).toBe(204)

    const accountant = await addMember(app, s.c, "accountant")
    expect(
      (await accountant.client.post(`/payments/${pay.body.id}/cancel`, { reason: "hata" })).status,
    ).toBe(201)
    expect((await accountant.client.get(`/finance/summary${q(range())}`)).status).toBe(200)

    const other = await setup()
    expect((await other.c.get(`${url}/account`)).status).toBe(404)
    expect((await other.c.post(`${url}/payments`, { method: "cash", amount: 1 })).status).toBe(404)
    expect((await other.c.post(`/payments/${pay.body.id}/cancel`, { reason: "hata" })).status).toBe(
      404,
    )
    expect((await other.c.get("/finance/debtors")).body).toHaveLength(1)
    expect((await other.c.get("/finance/debtors")).body[0].patient.id).toBe(other.patient.id)
  })
})

describe("instalment list", () => {
  it("lists unpaid instalments of the clinic, soonest first", async () => {
    const s = await setup()
    await s.c.post(`/patients/${s.patient.id}/installment-plans`, {
      total: 30_000,
      count: 3,
      firstDueDate: new Date(Date.now() - 10 * day).toISOString().slice(0, 10),
    })
    await s.c.post(`/patients/${s.patient.id}/payments`, { method: "cash", amount: 10_000 })
    const list = (await s.c.get("/finance/installments")).body
    expect(list.map((i: any) => i.seq)).toEqual([2, 3])
    expect(list[0]).toMatchObject({ status: "due", patient: { id: s.patient.id } })
  })
})
