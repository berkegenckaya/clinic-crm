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

describe("assistant", () => {
  it("is off until the clinic turns it on", async () => {
    const { client } = await signupOwner(app)
    expect((await client.get("/assistant/status")).body).toEqual({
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
        "createAppointment",
        "recordPayment",
        "patientAccount",
        "patientTreatments",
        "waitingTreatments",
      ].sort(),
    )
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
    const branch = (await client.get("/branches")).body[0]
    const unit = (await client.post("/units", { branchId: branch.id, name: "Ünit 1" })).body
    const patient = (await client.post("/patients", { firstName: "Ali", lastName: "Onay" })).body
    const input = {
      patientId: patient.id,
      unitId: unit.id,
      date: "2030-01-07",
      time: "10:00",
      durationMinutes: 30,
      title: "Kontrol",
    }
    const appointments = async () =>
      (
        await client.get(
          `/appointments?patientId=${patient.id}&from=2030-01-01T00:00:00Z&to=2030-02-01T00:00:00Z`,
        )
      ).body as unknown[]

    mockModel("createAppointment", input)
    const user = ask("Ali'ye 7 Ocak 2030 10:00'a kontrol randevusu ver").messages[0]!
    const first = await client.post("/assistant/chat", { messages: [user] })
    expect(String(first.body)).toContain('"type":"tool-approval-request"')
    expect(await appointments()).toHaveLength(0)

    const pending = await uiMessage(String(first.body))
    const respond = (approved: boolean, tamper?: (p: any) => void) => {
      const message = structuredClone(pending)
      const part = message.parts.find((p: any) => p.type === "tool-createAppointment") as any
      part.state = "approval-responded"
      part.approval = { ...part.approval, approved }
      tamper?.(part)
      return { messages: [user, message] }
    }

    // A crafted approval with a changed input is not executed.
    mockText("Tamam.")
    await client.post(
      "/assistant/chat",
      respond(true, (p) => (p.input = { ...p.input, time: "11:00" })),
    )
    expect(await appointments()).toHaveLength(0)

    mockText("Randevu oluşturuldu.")
    const second = await client.post("/assistant/chat", respond(true))
    expect(second.status).toBe(200)
    expect(String(second.body)).toContain('"type":"tool-output-available"')
    expect(await appointments()).toHaveLength(1)
  })

  it("tells the model which patient's card is open, by id only", async () => {
    const { client } = await signupOwner(app)
    await client.patch("/clinic", { settings: { aiAssistant: true } })
    const patient = (await client.post("/patients", { firstName: "Can", lastName: "Kart" })).body
    const model = mockText("Bakıyorum.")
    await client.post("/assistant/chat", {
      ...ask("Borcu var mı?"),
      context: { path: `/patients/${patient.id}`, patientId: patient.id },
    })
    const prompt = JSON.stringify(model.doStreamCalls[0]!.prompt)
    expect(prompt).toContain(patient.id)
    expect(prompt).toContain("hasta kartı")
    expect(prompt).not.toContain("Can")
  })
})
