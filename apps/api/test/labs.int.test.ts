import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import { MockLanguageModelV4 } from "ai/test"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { AssistantService } from "../src/assistant/assistant.service.js"
import { addMember, signupOwner, startApp, totp, type Client } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp({ OPENAI_API_KEY: "sk-test" })))
afterAll(() => app?.close())

type CatalogItem = { id: string; name: string }
type PlanItem = { id: string; name: string; status: string; price: number }
type Panel = { id: string; name: string; catalogName: string | null; params: { code: string }[] }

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

const panels = async (c: Client) => (await c.get("/lab-panels")).body as Panel[]
const services = async (c: Client, patientId: string) =>
  (await c.get(`/treatment-plan-items?patientId=${patientId}&limit=500`)).body as PlanItem[]

const PDF = Buffer.from("%PDF-1.4\n% lab report\n")

/** Uploads a lab document the way the browser does (signed PUT, then complete). */
async function uploadLab(c: Client, patientId: string, body = PDF, mimeType = "application/pdf") {
  const res = await c.post(`/patients/${patientId}/files`, {
    fileName: "hemogram.pdf",
    mimeType,
    sizeBytes: body.length,
    kind: "lab",
  })
  expect(res.status).toBe(201)
  const put = await app.inject({
    method: "PUT",
    url: res.body.upload.url,
    payload: body,
    headers: { "content-type": mimeType },
  })
  expect(put.statusCode).toBe(200)
  expect((await c.post(`/patient-files/${res.body.file.id}/complete`)).status).toBe(200)
  return res.body.file.id as string
}

describe("lab results (V3b, K-052)", () => {
  it("copies the default panels and lets the clinic edit them", async () => {
    const { c } = await setup()
    const list = await panels(c)
    expect(list.map((p) => p.name)).toEqual([
      "Hemogram (köpek)",
      "Hemogram (kedi)",
      "Biyokimya (köpek)",
      "Biyokimya (kedi)",
      "İdrar tahlili",
    ])
    expect(list[1]).toMatchObject({ catalogName: "Hemogram", species: ["cat"] })

    const t4 = await c.post("/lab-panels", {
      name: "T4 paneli",
      species: ["cat"],
      params: [{ code: "T4", name: "Total T4", unit: "µg/dL", refLow: 0.8, refHigh: 4.7 }],
    })
    expect(t4.status).toBe(201)
    expect(t4.body).toMatchObject({ catalogId: null, isActive: true })
    expect((await c.post("/lab-panels", { name: "Boş", params: [] })).status).toBe(400)

    const edited = await c.put(`/lab-panels/${t4.body.id}`, { ...t4.body, isActive: false })
    expect(edited.body.isActive).toBe(false)
    expect((await panels(c)).some((p) => p.id === t4.body.id)).toBe(false)
    expect(
      ((await c.get("/lab-panels?includeInactive=true")).body as Panel[]).some(
        (p) => p.id === t4.body.id,
      ),
    ).toBe(true)
    expect((await c.delete(`/lab-panels/${t4.body.id}`)).status).toBe(204)
  })

  it("records values, charges the panel's service and keeps history when the panel changes", async () => {
    const { c, patientId } = await setup()
    const cbc = (await panels(c)).find((p) => p.name === "Hemogram (kedi)")!
    const catalog = (await c.get("/treatment-catalog")).body as CatalogItem[]
    await c.patch(`/treatment-catalog/${catalog.find((i) => i.name === "Hemogram")!.id}`, {
      price: 45_000,
    })
    const visit = (await c.post(`/patients/${patientId}/visits`, { charge: false })).body
    const fileId = await uploadLab(c, patientId)

    const res = await c.post(`/patients/${patientId}/lab-results`, {
      panelId: cbc.id,
      panelName: cbc.name,
      visitId: visit.id,
      fileId,
      lab: "Vetlab",
      values: [
        { code: "WBC", name: "Lökosit", unit: "10⁹/L", refLow: 2.87, refHigh: 17.02, value: 24.1 },
        { code: "HCT", name: "Hematokrit", unit: "%", refLow: 30.3, refHigh: 52.3, value: 25 },
      ],
    })
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({
      panelId: cbc.id,
      panelName: "Hemogram (kedi)",
      visitId: visit.id,
      lab: "Vetlab",
      file: { id: fileId, mimeType: "application/pdf" },
      fee: { name: "Hemogram", price: 45_000 },
      values: [{ code: "WBC", value: 24.1, text: null }, { code: "HCT" }],
    })
    expect((await services(c, patientId)).find((i) => i.name === "Hemogram")!.status).toBe("done")

    // Text results, no charge, no panel; a value is required; no future dates.
    const urine = await c.post(`/patients/${patientId}/lab-results`, {
      panelName: "İdrar",
      charge: false,
      values: [{ code: "PRO", name: "Protein", text: "Negatif" }],
    })
    expect(urine.body).toMatchObject({ fee: null, panelId: null, values: [{ value: null }] })
    const bad = { panelName: "X", values: [{ code: "A", name: "A" }] }
    expect((await c.post(`/patients/${patientId}/lab-results`, bad)).status).toBe(400)
    const future = { ...bad, takenOn: "2999-01-01", values: [{ code: "A", name: "A", value: 1 }] }
    expect((await c.post(`/patients/${patientId}/lab-results`, future)).status).toBe(400)

    // Editing the panel leaves the recorded values and limits alone.
    await c.put(`/lab-panels/${cbc.id}`, {
      ...cbc,
      params: [{ code: "WBC", name: "WBC", unit: null, refLow: 1, refHigh: 2 }],
    })
    const list = (await c.get(`/patients/${patientId}/lab-results`)).body
    expect(list.find((r: { id: string }) => r.id === res.body.id).values[0]).toMatchObject({
      refLow: 2.87,
      refHigh: 17.02,
    })

    const edited = await c.patch(`/lab-results/${res.body.id}`, {
      notes: "Tekrar 2 hafta",
      lab: null,
    })
    expect(edited.body).toMatchObject({ notes: "Tekrar 2 hafta", lab: null })

    // Deleting cancels the fee; the document stays in Files.
    expect((await c.delete(`/lab-results/${res.body.id}`)).status).toBe(204)
    expect((await services(c, patientId)).find((i) => i.name === "Hemogram")!.status).toBe(
      "cancelled",
    )
    expect((await c.get(`/patients/${patientId}/files`)).body).toHaveLength(1)
  })

  it("refuses another animal's visit or file", async () => {
    const { c, patientId } = await setup()
    const other = (
      await c.post("/animals", {
        name: "Duman",
        species: "dog",
        client: { firstName: "Ali", lastName: "Veli" },
      })
    ).body.id as string
    const visit = (await c.post(`/patients/${other}/visits`, { charge: false })).body
    const fileId = await uploadLab(c, other)
    const values = [{ code: "A", name: "A", value: 1 }]
    const post = (body: object) =>
      c.post(`/patients/${patientId}/lab-results`, { panelName: "X", values, ...body })
    expect((await post({ visitId: visit.id })).body.code).toBe("INVALID_VISIT")
    expect((await post({ fileId })).body.code).toBe("INVALID_FILE")
    expect((await c.post(`/patients/${patientId}/lab-results/extract`, { fileId })).body.code).toBe(
      "INVALID_FILE",
    )
  })

  it("reads a lab document with the AI into values; nothing is saved", async () => {
    const { c, patientId } = await setup()
    const cbc = (await panels(c)).find((p) => p.name === "Hemogram (kedi)")!
    const fileId = await uploadLab(c, patientId)
    const extract = () => c.post(`/patients/${patientId}/lab-results/extract`, { fileId })

    // The clinic has not switched the assistant on.
    expect((await extract()).body.code).toBe("ASSISTANT_DISABLED")
    await c.patch("/clinic", { settings: { aiAssistant: true } })

    const reading = {
      panelId: cbc.id,
      panelName: "Hemogram",
      takenOn: "2026-10-12",
      lab: "Vetlab Ankara",
      values: [
        // Known code, printed range wins.
        {
          code: "wbc",
          name: "Lökosit",
          unit: "K/µL",
          value: 24.1,
          text: null,
          refLow: 5.5,
          refHigh: 19.5,
        },
        // Known code, no printed range: the panel's.
        {
          code: "HCT",
          name: "Hct",
          unit: null,
          value: 25,
          text: null,
          refLow: null,
          refHigh: null,
        },
        // Unknown code stays; empty line and duplicate are dropped.
        {
          code: "RETIC",
          name: "Retikülosit",
          unit: "%",
          value: 0.4,
          text: null,
          refLow: null,
          refHigh: null,
        },
        {
          code: "PLT",
          name: "Trombosit",
          unit: null,
          value: null,
          text: null,
          refLow: null,
          refHigh: null,
        },
        {
          code: "WBC",
          name: "Lökosit",
          unit: null,
          value: 1,
          text: null,
          refLow: null,
          refHigh: null,
        },
      ],
    }
    const model = new MockLanguageModelV4({
      doGenerate: {
        content: [{ type: "text", text: JSON.stringify(reading) }],
        finishReason: { unified: "stop", raw: undefined },
        usage: {
          inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 1, text: 1, reasoning: undefined },
        },
        warnings: [],
      },
    })
    // Test seam: the service's model is built from OPENAI_API_KEY at start-up.
    Object.assign(app.get(AssistantService), { model })

    const res = await extract()
    expect(res.status).toBe(200)
    expect(res.body).toEqual({
      panelId: cbc.id,
      panelName: "Hemogram (kedi)",
      takenOn: "2026-10-12",
      lab: "Vetlab Ankara",
      values: [
        {
          code: "WBC",
          name: "Lökosit",
          unit: "K/µL",
          refLow: 5.5,
          refHigh: 19.5,
          value: 24.1,
          text: null,
        },
        {
          code: "HCT",
          name: "Hematokrit",
          unit: "%",
          refLow: 30.3,
          refHigh: 52.3,
          value: 25,
          text: null,
        },
        {
          code: "RETIC",
          name: "Retikülosit",
          unit: "%",
          refLow: null,
          refHigh: null,
          value: 0.4,
          text: null,
        },
      ],
    })
    // The document went to the model; the clinic's panels as names and codes only.
    const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt)
    expect(prompt).toContain("application/pdf")
    expect(prompt).toContain("Hemogram (kedi)")
    expect(prompt).not.toContain("Hemogram (köpek)")
    expect(prompt).not.toContain("17.02")
    expect((await c.get(`/patients/${patientId}/lab-results`)).body).toEqual([])

    // Only PDFs and photos are read.
    const txt = await uploadLab(c, patientId, Buffer.from("heic"), "image/heic")
    const unsupported = await c.post(`/patients/${patientId}/lab-results/extract`, { fileId: txt })
    expect(unsupported.body.code).toBe("LAB_FILE_UNSUPPORTED")
  })

  it("is closed to dental clinics", async () => {
    const { client: c } = await signupOwner(app)
    expect((await c.get("/lab-panels")).status).toBe(403)
  })

  it("a doctor limited to their own patients sees only their animals' results", async () => {
    const { c, patientId } = await setup()
    const doctor = await addMember(app, c, "doctor")
    const s = await doctor.client.post("/auth/totp/setup")
    await doctor.client.post("/auth/totp/enable", { code: await totp(s.body.secret) })
    const members = (await c.get("/members")).body as { id: string; role: string }[]
    const doctorId = members.find((m) => m.role === "doctor")!.id
    const mine = (
      await c.post("/animals", {
        name: "Benim",
        species: "dog",
        client: { firstName: "A", lastName: "B" },
      })
    ).body.id as string
    const values = [{ code: "A", name: "A", value: 1 }]
    // Recording the result puts the doctor on the animal's care team.
    await c.post(`/patients/${mine}/lab-results`, { panelName: "X", values, doctorId })
    const theirs = await c.post(`/patients/${patientId}/lab-results`, { panelName: "X", values })
    await c.patch("/clinic", { settings: { doctorPatientScope: "own" } })

    expect((await doctor.client.get(`/patients/${mine}/lab-results`)).body).toHaveLength(1)
    expect((await doctor.client.get(`/patients/${patientId}/lab-results`)).status).toBe(404)
    expect(
      (await doctor.client.patch(`/lab-results/${theirs.body.id}`, { notes: "x" })).status,
    ).toBe(404)
  })
})
