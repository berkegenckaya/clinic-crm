import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { DEFAULT_TREATMENT_CATALOG } from "@clinic/contracts"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { addMember, signupOwner, startApp } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp()))
afterAll(() => app?.close())

async function setup() {
  const owner = await signupOwner(app)
  const c = owner.client
  const patient = (await c.post("/patients", { firstName: "Ayşe", lastName: "Yılmaz" })).body
  const catalog = (await c.get("/treatment-catalog")).body as {
    id: string
    name: string
    scope: string
  }[]
  const byName = (n: string) => catalog.find((x) => x.name === n)!
  return { ...owner, c, patient, catalog, byName }
}

describe("treatment catalogue", () => {
  it("is seeded on signup without prices and can be managed", async () => {
    const s = await setup()
    expect(s.catalog).toHaveLength(DEFAULT_TREATMENT_CATALOG.length)
    expect(s.catalog.every((x: any) => x.price === null)).toBe(true)

    const crown = s.byName("Zirkonyum kron")
    const priced = await s.c.patch(`/treatment-catalog/${crown.id}`, { price: 1_250_000 })
    expect(priced.body).toMatchObject({ price: 1_250_000, currency: "TRY" })

    const custom = await s.c.post("/treatment-catalog", {
      category: "Estetik",
      name: "Gülüş tasarımı",
      scope: "mouth",
    })
    expect(custom.status).toBe(201)
    await s.c.patch(`/treatment-catalog/${custom.body.id}`, { isActive: false })
    expect((await s.c.get("/treatment-catalog")).body).toHaveLength(s.catalog.length)
    expect((await s.c.get("/treatment-catalog?includeInactive=true")).body).toHaveLength(
      s.catalog.length + 1,
    )
    expect((await s.c.delete(`/treatment-catalog/${custom.body.id}`)).status).toBe(204)

    expect((await s.c.post("/treatment-catalog/load-defaults")).body.code).toBe("CATALOG_NOT_EMPTY")
  })

  it("only settings managers change it; other clinics never see it", async () => {
    const s = await setup()
    const assistant = await addMember(app, s.c, "assistant")
    expect((await assistant.client.get("/treatment-catalog")).status).toBe(200)
    expect(
      (await assistant.client.patch(`/treatment-catalog/${s.catalog[0]!.id}`, { price: 1 })).body
        .code,
    ).toBe("PERMISSION_DENIED")
    const other = await setup()
    expect(
      (await other.c.patch(`/treatment-catalog/${s.catalog[0]!.id}`, { price: 1 })).status,
    ).toBe(404)
  })
})

describe("odontogram and treatment plans", () => {
  it("records findings per tooth and surface", async () => {
    const s = await setup()
    const url = `/patients/${s.patient.id}/findings`
    const f = await s.c.post(url, { tooth: 16, surfaces: ["O", "M"], kind: "caries" })
    expect(f.status).toBe(201)
    expect(f.body).toMatchObject({ tooth: 16, surfaces: ["O", "M"], kind: "caries" })
    await s.c.post(url, { tooth: 55, kind: "missing" })

    expect((await s.c.post(url, { tooth: 19, kind: "caries" })).status).toBe(400)
    expect((await s.c.post(url, { tooth: 56, kind: "caries" })).status).toBe(400)
    expect((await s.c.post(url, { tooth: 11, surfaces: ["X"], kind: "caries" })).status).toBe(400)

    const filled = await s.c.patch(`/findings/${f.body.id}`, { kind: "filling" })
    expect(filled.body.kind).toBe("filling")
    expect((await s.c.get(url)).body.map((x: any) => x.tooth)).toEqual([16, 55])
    expect((await s.c.delete(`/findings/${f.body.id}`)).status).toBe(204)
  })

  it("builds a plan from the catalogue: one line per tooth, prices copied", async () => {
    const s = await setup()
    const crown = s.byName("Zirkonyum kron")
    await s.c.patch(`/treatment-catalog/${crown.id}`, { price: 1_000_000 })
    const plan = await s.c.post(`/patients/${s.patient.id}/treatment-plans`, { name: "Plan A" })
    expect(plan.status).toBe(201)
    expect(plan.body).toMatchObject({ status: "draft", items: [] })

    const items = await s.c.post(`/treatment-plans/${plan.body.id}/items`, {
      catalogId: crown.id,
      teeth: [11, 21],
    })
    expect(items.status).toBe(201)
    expect(items.body).toHaveLength(2)
    expect(items.body[0]).toMatchObject({ name: "Zirkonyum kron", price: 1_000_000, surfaces: [] })

    // Catalogue price changes do not touch existing lines.
    await s.c.patch(`/treatment-catalog/${crown.id}`, { price: 2_000_000 })
    const filling = s.byName("Kompozit dolgu")
    const bad = await s.c.post(`/treatment-plans/${plan.body.id}/items`, {
      catalogId: filling.id,
      teeth: [36],
    })
    expect(bad.body.code).toBe("INVALID_LOCATION")
    await s.c.post(`/treatment-plans/${plan.body.id}/items`, {
      catalogId: filling.id,
      teeth: [36],
      surfaces: ["O", "D"],
      price: 300_000,
    })
    await s.c.post(`/treatment-plans/${plan.body.id}/items`, {
      catalogId: s.byName("Tam protez").id,
      jaw: "upper",
    })
    await s.c.post(`/treatment-plans/${plan.body.id}/items`, { name: "Özel işlem", price: 5 })

    const [listed] = (await s.c.get(`/patients/${s.patient.id}/treatment-plans`)).body
    expect(listed.items.map((i: any) => [i.name, i.tooth, i.jaw, i.price])).toEqual([
      ["Zirkonyum kron", 11, null, 1_000_000],
      ["Zirkonyum kron", 21, null, 1_000_000],
      ["Kompozit dolgu", 36, null, 300_000],
      ["Tam protez", null, "upper", 0],
      ["Özel işlem", null, null, 5],
    ])
  })

  it("enforces the approval workflow", async () => {
    const s = await setup()
    const plan = (await s.c.post(`/patients/${s.patient.id}/treatment-plans`, { name: "Plan" }))
      .body
    const [item] = (
      await s.c.post(`/treatment-plans/${plan.id}/items`, {
        catalogId: s.byName("Diş çekimi").id,
        teeth: [38],
      })
    ).body
    expect(
      (await s.c.patch(`/treatment-plan-items/${item.id}`, { status: "done" })).body.code,
    ).toBe("PLAN_NOT_APPROVED")

    const approved = await s.c.patch(`/treatment-plans/${plan.id}`, {
      status: "approved",
      version: plan.version,
    })
    expect(approved.body.status).toBe("approved")
    expect(approved.body.approvedAt).toBeTruthy()
    expect((await s.c.delete(`/treatment-plan-items/${item.id}`)).body.code).toBe("PLAN_LOCKED")

    const done = await s.c.patch(`/treatment-plan-items/${item.id}`, { status: "done" })
    expect(done.body.status).toBe("done")
    expect(done.body.doneAt).toBeTruthy()
    expect((await s.c.patch(`/treatment-plan-items/${item.id}`, { price: 1 })).body.code).toBe(
      "ITEM_NOT_PLANNED",
    )

    expect(
      (
        await s.c.patch(`/treatment-plans/${plan.id}`, {
          status: "draft",
          version: approved.body.version,
        })
      ).body.code,
    ).toBe("PLAN_HAS_DONE_ITEMS")
    expect((await s.c.delete(`/treatment-plans/${plan.id}`)).body.code).toBe("PLAN_HAS_DONE_ITEMS")
    expect(
      (await s.c.patch(`/treatment-plans/${plan.id}`, { name: "x", version: plan.version })).body
        .code,
    ).toBe("VERSION_CONFLICT")

    const undone = await s.c.patch(`/treatment-plan-items/${item.id}`, { status: "planned" })
    expect(undone.body).toMatchObject({ status: "planned", doneAt: null })

    const rejected = await s.c.patch(`/treatment-plans/${plan.id}`, {
      status: "rejected",
      version: approved.body.version,
    })
    expect(rejected.body).toMatchObject({ status: "rejected", approvedAt: null })
    expect(
      (
        await s.c.post(`/treatment-plans/${plan.id}/items`, {
          catalogId: s.byName("Muayene").id,
        })
      ).body.code,
    ).toBe("PLAN_LOCKED")
    expect((await s.c.delete(`/treatment-plans/${plan.id}`)).status).toBe(204)
  })

  it("is health data: other clinics and roles without clinical access see nothing", async () => {
    const s = await setup()
    const plan = (await s.c.post(`/patients/${s.patient.id}/treatment-plans`, { name: "Plan" }))
      .body
    const finding = (
      await s.c.post(`/patients/${s.patient.id}/findings`, { tooth: 11, kind: "crown" })
    ).body

    const other = await setup()
    expect((await other.c.get(`/patients/${s.patient.id}/treatment-plans`)).status).toBe(404)
    expect((await other.c.patch(`/findings/${finding.id}`, { kind: "missing" })).status).toBe(404)
    expect(
      (
        await other.c.post(`/treatment-plans/${plan.id}/items`, {
          catalogId: other.byName("Muayene").id,
        })
      ).status,
    ).toBe(404)

    const accountant = await addMember(app, s.c, "accountant")
    expect((await accountant.client.get(`/patients/${s.patient.id}/findings`)).body.code).toBe(
      "PERMISSION_DENIED",
    )
    const assistant = await addMember(app, s.c, "assistant")
    expect((await assistant.client.get(`/patients/${s.patient.id}/findings`)).status).toBe(200)
    expect(
      (
        await assistant.client.post(`/patients/${s.patient.id}/findings`, {
          tooth: 12,
          kind: "caries",
        })
      ).body.code,
    ).toBe("PERMISSION_DENIED")
  })

  it("lists the clinic's treatments across patients", async () => {
    const s = await setup()
    const other = await setup()
    const plan = (await s.c.post(`/patients/${s.patient.id}/treatment-plans`, { name: "Plan" }))
      .body
    await s.c.post(`/treatment-plans/${plan.id}/items`, {
      catalogId: s.byName("Diş çekimi").id,
      teeth: [18, 28],
    })
    const approved = await s.c.patch(`/treatment-plans/${plan.id}`, {
      status: "approved",
      version: plan.version,
    })
    await s.c.patch(`/treatment-plan-items/${approved.body.items[0].id}`, { status: "done" })

    const all = await s.c.get("/treatment-plan-items")
    expect(all.body).toHaveLength(2)
    expect(all.body[0]).toMatchObject({
      plan: { name: "Plan", status: "approved" },
      patient: { firstName: "Ayşe", lastName: "Yılmaz" },
    })
    const done = await s.c.get("/treatment-plan-items?status=done")
    expect(done.body.map((i: any) => i.tooth)).toEqual([18])
    expect((await other.c.get("/treatment-plan-items")).body).toHaveLength(0)
  })

  it("updates the chart when a treatment is done and reverts it on undo", async () => {
    const s = await setup()
    const findings = () =>
      s.c
        .get(`/patients/${s.patient.id}/findings`)
        .then((r) => r.body.map((f: any) => [f.tooth, f.kind, f.surfaces.join("")]))
    await s.c.post(`/patients/${s.patient.id}/findings`, {
      tooth: 16,
      kind: "caries",
      surfaces: ["O", "M"],
    })
    await s.c.post(`/patients/${s.patient.id}/findings`, { tooth: 38, kind: "caries" })
    const plan = (await s.c.post(`/patients/${s.patient.id}/treatment-plans`, { name: "Plan" }))
      .body

    // "Done today" approves the draft plan and applies the effect at once.
    const [filling] = (
      await s.c.post(`/treatment-plans/${plan.id}/items`, {
        catalogId: s.byName("Kompozit dolgu").id,
        teeth: [16],
        surfaces: ["O"],
        done: true,
      })
    ).body
    expect(filling).toMatchObject({ status: "done", effect: "filling" })
    expect(await findings()).toEqual([
      [16, "caries", "M"],
      [16, "filling", "O"],
      [38, "caries", ""],
    ])
    const [listed] = (await s.c.get(`/patients/${s.patient.id}/treatment-plans`)).body
    expect(listed.status).toBe("approved")
    expect(listed.items[0].doneByName).toBe("Dr. Sahip")

    const [extraction] = (
      await s.c.post(`/treatment-plans/${plan.id}/items`, {
        catalogId: s.byName("Diş çekimi").id,
        teeth: [38],
      })
    ).body
    await s.c.patch(`/treatment-plan-items/${extraction.id}`, { status: "done" })
    expect((await findings()).filter((f: any) => f[0] === 38)).toEqual([[38, "missing", ""]])

    // A second filling on an already filled surface adds no duplicate finding.
    await s.c.post(`/treatment-plans/${plan.id}/items`, {
      catalogId: s.byName("Kompozit dolgu").id,
      teeth: [16],
      surfaces: ["O"],
      done: true,
    })
    expect((await findings()).filter((f: any) => f[1] === "filling")).toHaveLength(1)

    await s.c.patch(`/treatment-plan-items/${filling.id}`, { status: "planned" })
    expect((await findings()).filter((f: any) => f[0] === 16)).toEqual([[16, "caries", "M"]])
  })
})

describe("anamnesis", () => {
  it("is append-only: each save is a new version and the latest is current", async () => {
    const s = await setup()
    const url = `/patients/${s.patient.id}/anamnesis`
    expect((await s.c.get(url)).body).toEqual({ current: null })

    const first = await s.c.post(url, { conditions: ["diabetes"], allergies: ["penicillin"] })
    expect(first.status).toBe(201)
    expect(first.body.data).toMatchObject({
      conditions: ["diabetes"],
      allergies: ["penicillin"],
      anticoagulant: false,
      pregnant: false,
    })
    expect(first.body.recordedByName).toBeTruthy()

    await s.c.post(url, { conditions: [], anticoagulant: true, notes: "Coumadin" })
    const current = (await s.c.get(url)).body.current
    expect(current.data).toMatchObject({ conditions: [], anticoagulant: true, notes: "Coumadin" })
    const history = (await s.c.get(`${url}/history`)).body
    expect(history).toHaveLength(2)
    expect(history[0].id).toBe(current.id)

    expect((await s.c.post(url, { conditions: ["flu"] })).status).toBe(400)
    expect((await s.c.post(url, { conditions: ["diabetes", "diabetes"] })).status).toBe(400)
  })

  it("assistants record it, accountants cannot read it, other clinics see nothing", async () => {
    const s = await setup()
    const url = `/patients/${s.patient.id}/anamnesis`
    const assistant = await addMember(app, s.c, "assistant")
    expect((await assistant.client.post(url, { smoker: true })).status).toBe(201)
    const accountant = await addMember(app, s.c, "accountant")
    expect((await accountant.client.get(url)).body.code).toBe("PERMISSION_DENIED")
    const other = await setup()
    expect((await other.c.get(url)).status).toBe(404)
    expect((await other.c.post(url, { smoker: true })).status).toBe(404)
  })
})

describe("exports", () => {
  it("records patient and list exports in the audit log, checking list permissions", async () => {
    const s = await setup()
    expect(
      (await s.c.post(`/patients/${s.patient.id}/exports`, { kind: "patient_file" })).status,
    ).toBe(204)
    expect((await s.c.post("/exports", { kind: "patients", count: 1 })).status).toBe(204)
    const audit = (await s.c.get(`/audit?patientId=${s.patient.id}`)).body
    const items = (audit.items ?? audit) as { action: string; meta: any }[]
    expect(items.some((e) => e.action === "patient.export" && e.meta.kind === "patient_file")).toBe(
      true,
    )

    const assistant = await addMember(app, s.c, "assistant")
    expect(
      (await assistant.client.post("/exports", { kind: "patients", count: 1 })).body.code,
    ).toBe("PERMISSION_DENIED")
    expect(
      (await assistant.client.post("/exports", { kind: "appointments", count: 3 })).status,
    ).toBe(204)
    const other = await setup()
    expect(
      (await other.c.post(`/patients/${s.patient.id}/exports`, { kind: "patient_file" })).status,
    ).toBe(404)
  })
})

describe("accepted plans without an appointment (K-039)", () => {
  it("lists patients until they get an upcoming appointment", async () => {
    const s = await setup()
    const plan = (await s.c.post(`/patients/${s.patient.id}/treatment-plans`, { name: "Plan A" }))
      .body
    await s.c.post(`/treatment-plans/${plan.id}/items`, {
      catalogId: s.byName("Fissür örtücü").id,
      teeth: [16, 26],
      price: 150_000,
    })
    // An offer (not yet accepted) is not on the list.
    expect((await s.c.get("/treatment-plans/unscheduled")).body).toHaveLength(0)

    const fresh = (await s.c.get(`/patients/${s.patient.id}/treatment-plans`)).body[0]
    await s.c.patch(`/treatment-plans/${plan.id}`, { status: "approved", version: fresh.version })
    const list = (await s.c.get("/treatment-plans/unscheduled")).body
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      patient: { id: s.patient.id, firstName: "Ayşe" },
      plans: 1,
      items: 2,
      amount: 300_000,
      lastVisit: null,
    })

    const branch = (await s.c.get("/branches")).body[0]
    const unit = (await s.c.post("/units", { branchId: branch.id, name: "Ünit 1" })).body
    const start = new Date(Date.now() + 86_400_000)
    await s.c.post("/appointments", {
      patientId: s.patient.id,
      unitId: unit.id,
      startsAt: start.toISOString(),
      endsAt: new Date(start.getTime() + 1_800_000).toISOString(),
    })
    expect((await s.c.get("/treatment-plans/unscheduled")).body).toHaveLength(0)
  })
})
