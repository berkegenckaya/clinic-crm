import type { NestFastifyApplication } from "@nestjs/platform-fastify"
import {
  readUIMessageStream,
  simulateReadableStream,
  type UIMessage,
  type UIMessageChunk,
} from "ai"
import { MockLanguageModelV4 } from "ai/test"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { AssistantService } from "../src/assistant/assistant.service.js"
import { ENV } from "../src/config/env.js"
import { addMember, signupOwner, startApp } from "./helpers.js"

let app: NestFastifyApplication
beforeAll(async () => (app = await startApp({ OPENAI_API_KEY: "sk-test" })))
afterAll(() => app?.close())

const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
}
const finish = (unified: "stop" | "tool-calls") => ({
  type: "finish" as const,
  finishReason: { unified, raw: undefined },
  usage,
})

/** First step calls `toolName`, second step answers with a sentence. */
function mockModel(toolName: string, input: object = {}) {
  const model = new MockLanguageModelV4({
    doStream: [
      {
        stream: simulateReadableStream({
          chunks: [
            { type: "tool-call", toolCallId: "call-1", toolName, input: JSON.stringify(input) },
            finish("tool-calls"),
          ],
        }),
      },
      {
        stream: simulateReadableStream({
          chunks: [
            { type: "text-start", id: "t1" },
            { type: "text-delta", id: "t1", delta: "Bir borçlu var." },
            { type: "text-end", id: "t1" },
            finish("stop"),
          ],
        }),
      },
    ],
  })
  // Test seam: the service's model is built from OPENAI_API_KEY at start-up.
  Object.assign(app.get(AssistantService), { model })
  return model
}

/** Model that only answers with a sentence (after an approved tool ran). */
function mockText(text: string) {
  const model = new MockLanguageModelV4({
    doStream: {
      stream: simulateReadableStream({
        chunks: [
          { type: "text-start", id: "t1" },
          { type: "text-delta", id: "t1", delta: text },
          { type: "text-end", id: "t1" },
          finish("stop"),
        ],
      }),
    },
  })
  Object.assign(app.get(AssistantService), { model })
  return model
}

/** The assistant message the chat UI would build from an SSE response. */
async function uiMessage(sse: string): Promise<UIMessage> {
  const chunks = sse
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)) as UIMessageChunk)
  let last: UIMessage | undefined
  for await (const m of readUIMessageStream({
    stream: new ReadableStream({
      start(c) {
        chunks.forEach((x) => c.enqueue(x))
        c.close()
      },
    }),
  }))
    last = m
  return last!
}

const ask = (text: string) => ({
  messages: [{ id: "m1", role: "user", parts: [{ type: "text", text }] }],
})

async function addUnit(client: Awaited<ReturnType<typeof signupOwner>>["client"]) {
  const branch = (await client.get("/branches")).body[0]
  return (await client.post("/units", { branchId: branch.id, name: "Ünit 1" })).body
}

/** The chat request after the member answers the runActions approval card. */
function respond(user: unknown, pending: UIMessage, approved: boolean, tamper?: (p: any) => void) {
  const message = structuredClone(pending)
  const part = message.parts.find((p: any) => p.type === "tool-runActions") as any
  part.state = "approval-responded"
  part.approval = { ...part.approval, approved }
  tamper?.(part)
  return { messages: [user, message] }
}

/** runActions output from the chat response that ran it (continues the pending message). */
function outputOf(res: { body: unknown }) {
  const chunk = String(res.body)
    .split("\n")
    .filter((l) => l.startsWith("data: ") && l !== "data: [DONE]")
    .map((l) => JSON.parse(l.slice(6)))
    .find((c) => c.type === "tool-output-available")
  expect(chunk).toBeDefined()
  return chunk.output
}

/** Model proposes `steps`, the member approves, returns the result. */
async function approveRun(
  client: Awaited<ReturnType<typeof signupOwner>>["client"],
  steps: object[],
) {
  mockModel("runActions", { steps })
  const user = ask("Yap").messages[0]!
  const first = await client.post("/assistant/chat", { messages: [user] })
  expect(String(first.body)).toContain('"type":"tool-approval-request"')
  mockText("Tamam.")
  return outputOf(
    await client.post("/assistant/chat", respond(user, await uiMessage(String(first.body)), true)),
  )
}

describe("assistant", () => {
  it("is off until the clinic turns it on", async () => {
    const { client } = await signupOwner(app)
    expect((await client.get("/assistant/status")).body).toMatchObject({
      enabled: false,
      configured: true,
    })
    const res = await client.post("/assistant/chat", ask("Borçlu kim var?"))
    expect(res.status).toBe(403)
    expect(res.body.code).toBe("ASSISTANT_DISABLED")

    await client.patch("/clinic", { settings: { aiAssistant: true } })
    expect((await client.get("/assistant/status")).body.enabled).toBe(true)
  })

  it("renders full rows for the UI and sends the model only a summary", async () => {
    const { client } = await signupOwner(app)
    await client.patch("/clinic", { settings: { aiAssistant: true } })
    const patient = (await client.post("/patients", { firstName: "Zeynep", lastName: "Borçlu" }))
      .body
    // Debt comes from performed treatments ("done" approves the plan).
    const plan = (await client.post(`/patients/${patient.id}/treatment-plans`, { name: "Plan" }))
      .body
    await client.post(`/treatment-plans/${plan.id}/items`, {
      name: "Dolgu",
      price: 30_000,
      done: true,
    })

    const model = mockModel("listDebtors")
    const res = await client.post("/assistant/chat", ask("Borçlu kim var?"))
    expect(res.status).toBe(200)
    const sse = String(res.body)
    expect(sse).toContain('"type":"tool-output-available"')
    expect(sse).toContain("Zeynep")
    expect(sse).toContain("Bir borçlu var.")

    expect(model.doStreamCalls).toHaveLength(2)
    const offered = model.doStreamCalls[0]!.tools!.map((t) => t.name)
    expect(offered).toEqual(expect.arrayContaining(["listDebtors", "findPatients"]))
    const secondPrompt = JSON.stringify(model.doStreamCalls[1]!.prompt)
    expect(secondPrompt).toContain("debtorCount")
    expect(secondPrompt).toContain("300,00 TL")
    expect(secondPrompt).not.toContain("Zeynep")
    // The id (not the name) lets a follow-up question reuse the patient.
    expect(secondPrompt).toContain(patient.id)
  })

  it("answers report questions with aggregates only (K-030)", async () => {
    const { client } = await signupOwner(app)
    await client.patch("/clinic", { settings: { aiAssistant: true } })
    const patient = (await client.post("/patients", { firstName: "Zeynep", lastName: "Rapor" }))
      .body
    const plan = (await client.post(`/patients/${patient.id}/treatment-plans`, { name: "Plan" }))
      .body
    await client.post(`/treatment-plans/${plan.id}/items`, {
      name: "Dolgu",
      price: 45_000,
      done: true,
    })
    // The clinic's day, not UTC's: the two differ for three hours after 21:00 UTC.
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(
      new Date(),
    )
    const model = mockModel("clinicReport", { report: "treatments", from: today, to: today })
    const res = await client.post("/assistant/chat", ask("Bugün en çok ne yaptık?"))
    expect(res.status).toBe(200)
    expect(String(res.body)).toContain('"kind":"treatments"')
    const prompt = JSON.stringify(model.doStreamCalls[1]!.prompt)
    expect(prompt).toContain("Dolgu")
    expect(prompt).toContain("450,00 TL")
    expect(prompt).not.toContain("Zeynep")
    expect(prompt).not.toContain(patient.id)
  })

  it("offers only the tools the member's role may use", async () => {
    const owner = await signupOwner(app)
    await owner.client.patch("/clinic", { settings: { aiAssistant: true } })
    const { client } = await addMember(app, owner.client, "assistant")

    const model = mockModel("findPatients", { query: "Zeynep" })
    const res = await client.post("/assistant/chat", ask("Zeynep'i bul"))
    expect(res.status).toBe(200)
    const offered = model.doStreamCalls[0]!.tools!.map((t) => t.name).sort()
    expect(offered).toEqual(
      [
        "findPatients",
        "showPatient",
        "listAppointments",
        "findFreeSlots",
        "runActions",
        "patientAccount",
        "patientTreatments",
        "waitingTreatments",
        "patientAnamnesis",
        "patientChart",
        "listNotifications",
        "clinicResources",
        "searchCatalog",
        "openPage",
        "listStock",
      ].sort(),
    )
    // Write actions are filtered by the role too: no clinical or finance.write changes.
    const run = JSON.stringify(model.doStreamCalls[0]!.tools!.find((t) => t.name === "runActions"))
    expect(run).toContain("appointment.create")
    expect(run).toContain("payment.create")
    expect(run).not.toContain("finding.add")
    expect(run).not.toContain("payment.cancel")
  })

  it("rejects a malformed history", async () => {
    const { client } = await signupOwner(app)
    await client.patch("/clinic", { settings: { aiAssistant: true } })
    const res = await client.post("/assistant/chat", { messages: [{ role: "user" }] })
    expect(res.status).toBe(400)
  })

  it("creates an appointment only after the member approves the call", async () => {
    const { client } = await signupOwner(app)
    await client.patch("/clinic", { settings: { aiAssistant: true } })
    const unit = await addUnit(client)
    const patient = (await client.post("/patients", { firstName: "Ali", lastName: "Onay" })).body
    const steps = [
      {
        id: "s1",
        action: "appointment.create",
        input: {
          patientId: patient.id,
          unitId: unit.id,
          date: "2030-01-07",
          time: "10:00",
          durationMinutes: 30,
          title: "Kontrol",
        },
      },
    ]
    const appointments = async () =>
      (
        await client.get(
          `/appointments?patientId=${patient.id}&from=2030-01-01T00:00:00Z&to=2030-02-01T00:00:00Z`,
        )
      ).body as { startsAt: string }[]

    mockModel("runActions", { steps })
    const user = ask("Ali'ye 7 Ocak 2030 10:00'a kontrol randevusu ver").messages[0]!
    const first = await client.post("/assistant/chat", { messages: [user] })
    expect(String(first.body)).toContain('"type":"tool-approval-request"')
    expect(await appointments()).toHaveLength(0)

    const pending = await uiMessage(String(first.body))
    // A crafted approval with a changed input is not executed.
    mockText("Tamam.")
    await client.post(
      "/assistant/chat",
      respond(user, pending, true, (p) => (p.input.steps[0].input.time = "11:00")),
    )
    expect(await appointments()).toHaveLength(0)

    // "Vazgeç": nothing is saved.
    mockText("Peki.")
    await client.post("/assistant/chat", respond(user, pending, false))
    expect(await appointments()).toHaveLength(0)

    mockText("Randevu oluşturuldu.")
    const result = await outputOf(
      await client.post("/assistant/chat", respond(user, pending, true)),
    )
    expect(result.steps).toMatchObject([{ id: "s1", status: "done" }])
    expect(await appointments()).toHaveLength(1)
  })

  it("runs several steps on one approval, with references to earlier steps", async () => {
    const { client } = await signupOwner(app)
    await client.patch("/clinic", { settings: { aiAssistant: true } })
    const unit = await addUnit(client)
    const result = await approveRun(client, [
      { id: "s1", action: "patient.create", input: { firstName: "Yeni", lastName: "Hasta" } },
      {
        id: "s2",
        action: "appointment.create",
        input: {
          patientId: "@s1",
          unitId: unit.id,
          date: "2030-02-04",
          time: "09:30",
          durationMinutes: 45,
        },
      },
      // Performed today: the plan is created and approved, the patient owes 300 TL.
      {
        id: "s3",
        action: "item.add",
        input: { patientId: "@s1", name: "Dolgu", teeth: [36], price: 300, done: true },
      },
      {
        id: "s4",
        action: "payment.create",
        input: { patientId: "@s1", amount: 100, method: "cash" },
      },
    ])
    expect(result.steps.map((s: any) => s.status)).toEqual(["done", "done", "done", "done"])
    const patientId = result.steps[0].entityId
    expect(result.steps[3].detail.receiptNo).toBeGreaterThan(0)

    const account = (await client.get(`/patients/${patientId}/account`)).body
    expect(account.summary.balance).toBe(20_000)
    const appts = (
      await client.get(
        `/appointments?patientId=${patientId}&from=2030-02-01T00:00:00Z&to=2030-03-01T00:00:00Z`,
      )
    ).body
    expect(appts).toHaveLength(1)
    // 09:30 in Istanbul, 45 minutes.
    expect(appts[0].startsAt).toBe("2030-02-04T06:30:00.000Z")
    expect(appts[0].endsAt).toBe("2030-02-04T07:15:00.000Z")
  })

  it("stops at the first failed step and skips the rest", async () => {
    const { client } = await signupOwner(app)
    await client.patch("/clinic", { settings: { aiAssistant: true } })
    const result = await approveRun(client, [
      { id: "s1", action: "patient.create", input: { firstName: "Önce", lastName: "Kayıt" } },
      {
        id: "s2",
        action: "plan.update",
        input: { planId: "019a0000-0000-7000-8000-000000000000", status: "approved" },
      },
      { id: "s3", action: "patient.create", input: { firstName: "Sonra", lastName: "Kayıt" } },
    ])
    expect(result.steps.map((s: any) => s.status)).toEqual(["done", "failed", "skipped"])
    expect(result.steps[1].error).toBe("NOT_FOUND")
    const list = (await client.get("/patients?q=Kayıt")).body.items
    expect(list.map((p: any) => p.firstName)).toEqual(["Önce"])
  })

  it("reads the record's version after approval, so an edit in between is not lost", async () => {
    const { client } = await signupOwner(app)
    await client.patch("/clinic", { settings: { aiAssistant: true } })
    const unit = await addUnit(client)
    const patient = (await client.post("/patients", { firstName: "Sürüm", lastName: "Test" })).body
    const a = (
      await client.post("/appointments", {
        patientId: patient.id,
        unitId: unit.id,
        startsAt: "2030-03-04T07:00:00Z",
        endsAt: "2030-03-04T07:30:00Z",
      })
    ).body
    // Someone renames it while the card waits for approval.
    await client.patch(`/appointments/${a.id}`, { title: "Kontrol", version: a.version })

    const result = await approveRun(client, [
      { id: "s1", action: "appointment.update", input: { appointmentId: a.id, time: "14:00" } },
    ])
    expect(result.steps[0].status).toBe("done")
    const after = (await client.get(`/appointments/${a.id}`)).body
    expect(after.title).toBe("Kontrol")
    // 14:00 Istanbul, same 30 minutes.
    expect(after.startsAt).toBe("2030-03-04T11:00:00.000Z")
    expect(after.endsAt).toBe("2030-03-04T11:30:00.000Z")
  })

  it("tells the model which patient's card is open, by id only", async () => {
    const { client } = await signupOwner(app)
    await client.patch("/clinic", { settings: { aiAssistant: true } })
    const patient = (await client.post("/patients", { firstName: "Can", lastName: "Kart" })).body
    const model = mockText("Bakıyorum.")
    const message = ask("Borcu var mı?").messages[0]!
    await client.post("/assistant/chat", {
      messages: [
        {
          ...message,
          metadata: { context: { path: `/patients/${patient.id}`, patientId: patient.id } },
        },
      ],
    })
    const prompt = JSON.stringify(model.doStreamCalls[0]!.prompt)
    expect(prompt).toContain(patient.id)
    expect(prompt).toContain("hasta kartı")
    expect(prompt).not.toContain("Can")
  })

  it("briefs today's patients with warnings, debt and waiting treatments", async () => {
    const { client } = await signupOwner(app)
    const unit = await addUnit(client)
    const patient = (await client.post("/patients", { firstName: "Brif", lastName: "Hasta" })).body
    const quiet = (await client.post("/patients", { firstName: "Sakin", lastName: "Hasta" })).body
    const day = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(new Date())
    for (const [p, at] of [
      [patient, "07:00"],
      [quiet, "08:00"],
    ] as const)
      await client.post("/appointments", {
        patientId: p.id,
        unitId: unit.id,
        startsAt: `${day}T${at}:00Z`,
        endsAt: `${day}T${at.replace(":00", ":30")}:00Z`,
      })
    await client.post(`/patients/${patient.id}/anamnesis`, {
      allergies: ["penicillin"],
      anticoagulant: true,
    })
    const plan = (await client.post(`/patients/${patient.id}/treatment-plans`, { name: "Plan" }))
      .body
    await client.post(`/treatment-plans/${plan.id}/items`, {
      name: "Kanal",
      teeth: [36],
      price: 200_000,
      done: true,
    })
    await client.post(`/treatment-plans/${plan.id}/items`, { name: "Kron", teeth: [46] })

    // No AI needed: the briefing works with the assistant off.
    const res = await client.get("/assistant/briefing")
    expect(res.status).toBe(200)
    expect(res.body.day).toBe(day)
    expect(res.body.counts).toMatchObject({ total: 2, waiting: 2 })
    const [first, second] = res.body.appointments
    expect(first.patient.firstName).toBe("Brif")
    expect(first.anamnesis).toMatchObject({ allergies: ["penicillin"], anticoagulant: true })
    expect(first.balance).toBe(200_000)
    expect(first.waitingItems).toBe(1)
    expect(second).toMatchObject({ anamnesis: null, balance: 0, waitingItems: 0 })

    const accountant = await addMember(app, client, "accountant")
    expect((await accountant.client.get("/assistant/briefing")).status).toBe(403)
  })

  it("summarises a patient from visits, treatments and account only", async () => {
    const { client } = await signupOwner(app)
    const patient = (await client.post("/patients", { firstName: "Özet", lastName: "Kişi" })).body
    await client.post(`/patients/${patient.id}/anamnesis`, { allergies: ["penicillin"] })
    const plan = (await client.post(`/patients/${patient.id}/treatment-plans`, { name: "Plan" }))
      .body
    await client.post(`/treatment-plans/${plan.id}/items`, {
      name: "Kanal",
      teeth: [36],
      price: 150_000,
      done: true,
    })
    const url = `/assistant/patients/${patient.id}/summary`
    expect((await client.post(url)).body.code).toBe("ASSISTANT_DISABLED")

    await client.patch("/clinic", { settings: { aiAssistant: true } })
    const model = new MockLanguageModelV4({
      doGenerate: {
        content: [{ type: "text", text: " 36 kanal tedavisi yapıldı; 1.500 TL borç var. " }],
        finishReason: { unified: "stop", raw: undefined },
        usage,
        warnings: [],
      },
    })
    Object.assign(app.get(AssistantService), { lightModel: model })
    const res = await client.post(url)
    expect(res.status).toBe(201)
    expect(res.body.text).toBe("36 kanal tedavisi yapıldı; 1.500 TL borç var.")

    const prompt = JSON.stringify(model.doGenerateCalls[0]!.prompt)
    expect(prompt).toContain("Kanal")
    expect(prompt).toContain("36")
    expect(prompt).toContain("1.500,00 TL")
    // No name, no medical history.
    expect(prompt).not.toContain("Özet")
    expect(prompt).not.toContain("penicillin")

    expect((await client.post("/assistant/patients/not-a-uuid/summary")).status).toBe(400)
  })

  it("sends slim tool schemas and keeps per-request data out of the cached prefix", async () => {
    const { client } = await signupOwner(app)
    await client.patch("/clinic", { settings: { aiAssistant: true } })
    const model = mockText("Tamam.")
    await client.post("/assistant/chat", {
      messages: [
        {
          ...ask("Bugün ne var?").messages[0],
          metadata: { context: { path: "/appointments", date: "2030-01-02" } },
        },
      ],
    })
    const call = model.doStreamCalls[0]!
    const tools = JSON.stringify(call.tools)
    // No UUID / date regexes, no length limits: they were most of the prompt.
    expect(tools).not.toContain("[0-9a-fA-F]{8}")
    expect(tools).not.toContain("maxLength")
    expect(tools).not.toContain("$schema")
    // The page note rides on the user message, not the system prompt.
    const [system, user] = call.prompt
    expect(JSON.stringify(system)).not.toContain("2030-01-02")
    expect(JSON.stringify(user)).toContain("takvimde açık gün: 2030-01-02")
  })

  it("counts tokens per clinic and stops at the monthly limit", async () => {
    const { client } = await signupOwner(app)
    await client.patch("/clinic", { settings: { aiAssistant: true } })
    const before = (await client.get("/assistant/status")).body.usage
    expect(before).toMatchObject({ tokens: 0, requests: 0 })

    mockText("Tamam.")
    const res = await client.post("/assistant/chat", ask("Merhaba"))
    expect(res.status).toBe(200)
    // Mock usage: 1 input + 1 output token.
    await expect
      .poll(async () => (await client.get("/assistant/status")).body.usage)
      .toMatchObject({ tokens: 2, requests: 1 })

    const env = app.get(ENV)
    const limit = env.ASSISTANT_MONTHLY_TOKENS
    env.ASSISTANT_MONTHLY_TOKENS = 2
    try {
      const blocked = await client.post("/assistant/chat", ask("Merhaba"))
      expect(blocked.status).toBe(429)
      expect(blocked.body.code).toBe("ASSISTANT_QUOTA")
    } finally {
      env.ASSISTANT_MONTHLY_TOKENS = limit
    }
  })
})
