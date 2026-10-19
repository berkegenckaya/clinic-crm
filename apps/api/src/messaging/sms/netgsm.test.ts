import { describe, expect, it, vi } from "vitest"
import { netgsmNumber, sendNetgsm } from "./netgsm.js"

const creds = { username: "8503000000", password: "p@ss", header: "KLINIK" }
const reply = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

describe("netgsm (K-041)", () => {
  it("formats Turkish mobile numbers only", () => {
    expect(netgsmNumber("+905321112233")).toBe("5321112233")
    expect(netgsmNumber("+902121112233")).toBeNull()
    expect(netgsmNumber("+491701234567")).toBeNull()
  })

  it("sends one batch with basic auth, Turkish encoding and the İYS filter", async () => {
    const f = reply(200, { code: "00", jobid: "17377215342605050417149344", description: "queued" })
    const r = await sendNetgsm(
      "https://api.example.test/",
      creds,
      [
        { to: "+905321112233", body: "Yarın randevunuz var" },
        { to: "+905339998877", body: "Doğum gününüz kutlu olsun" },
      ],
      "commercial",
      f,
    )
    expect(r).toEqual({ ok: true, ref: "17377215342605050417149344" })
    const [url, init] = (f as unknown as { mock: { calls: [string, RequestInit][] } }).mock
      .calls[0]!
    expect(url).toBe("https://api.example.test/sms/rest/v2/send")
    expect(init.headers).toMatchObject({
      authorization: `Basic ${Buffer.from("8503000000:p@ss").toString("base64")}`,
    })
    expect(JSON.parse(init.body as string)).toEqual({
      msgheader: "KLINIK",
      messages: [
        { msg: "Yarın randevunuz var", no: "5321112233" },
        { msg: "Doğum gününüz kutlu olsun", no: "5339998877" },
      ],
      encoding: "tr",
      iysfilter: "11",
      appname: "clinic-crm",
    })
  })

  it("maps provider errors and network failures", async () => {
    const msg = [{ to: "+905321112233", body: "Test" }]
    expect(await sendNetgsm("https://x", creds, msg, "info", reply(406, { code: "40" }))).toEqual({
      ok: false,
      code: "40",
      retryable: false,
    })
    expect(await sendNetgsm("https://x", creds, msg, "info", reply(500, {}))).toEqual({
      ok: false,
      code: "HTTP_500",
      retryable: true,
    })
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed")
    }) as unknown as typeof fetch
    expect(await sendNetgsm("https://x", creds, msg, "info", down)).toMatchObject({
      code: "NETWORK",
      retryable: true,
    })
    expect(
      await sendNetgsm("https://x", creds, [{ to: "+4917012345678", body: "x" }], "info", down),
    ).toMatchObject({ code: "UNSUPPORTED_NUMBER" })
  })
})
