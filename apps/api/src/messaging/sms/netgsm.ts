/**
 * Netgsm REST v2 SMS (K-041): POST {base}/sms/rest/v2/send with HTTP Basic
 * auth; one request carries every message of a batch and returns one job id.
 * Field names follow Netgsm's official SDK (netgsm/netgsm-sms-python).
 */

export type SmsCredentials = { username: string; password: string; header: string }
export type SmsMessage = { to: string; body: string }
/** "commercial" sends with the İYS filter for individuals; "info" without İYS control. */
export type SmsContent = "info" | "commercial"

export type SmsResult =
  | { ok: true; ref: string }
  | {
      ok: false
      /** Provider code ("30" credentials, "40" header, "50"/"51" İYS, "80"/"85" limits) or ours. */
      code: string
      retryable: boolean
    }

const TURKISH = /[çğıöşüÇĞİÖŞÜ]/
const TIMEOUT_MS = 15_000

/** Netgsm takes Turkish numbers as 5XXXXXXXXX; other countries are not supported here. */
export function netgsmNumber(e164: string): string | null {
  const m = /^\+90(5\d{9})$/.exec(e164)
  return m ? m[1]! : null
}

export async function sendNetgsm(
  baseUrl: string,
  creds: SmsCredentials,
  messages: SmsMessage[],
  content: SmsContent,
  fetchImpl: typeof fetch = fetch,
): Promise<SmsResult> {
  const numbers = messages.map((m) => netgsmNumber(m.to))
  if (numbers.some((n) => !n)) return { ok: false, code: "UNSUPPORTED_NUMBER", retryable: false }
  const body = {
    msgheader: creds.header,
    messages: messages.map((m, i) => ({ msg: m.body, no: numbers[i] })),
    ...(messages.some((m) => TURKISH.test(m.body)) ? { encoding: "tr" } : {}),
    iysfilter: content === "commercial" ? "11" : "0",
    appname: "clinic-crm",
  }
  let res: Response
  try {
    res = await fetchImpl(`${baseUrl.replace(/\/$/, "")}/sms/rest/v2/send`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Basic ${Buffer.from(`${creds.username}:${creds.password}`).toString("base64")}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
  } catch {
    return { ok: false, code: "NETWORK", retryable: true }
  }
  let json: { code?: unknown; jobid?: unknown } = {}
  try {
    json = (await res.json()) as typeof json
  } catch {
    // Non-JSON answer: fall through with the HTTP status.
  }
  const code = json.code == null ? "" : String(json.code)
  if (res.ok && code === "00" && json.jobid != null) return { ok: true, ref: String(json.jobid) }
  if (code) return { ok: false, code, retryable: code === "100" || code === "101" }
  return { ok: false, code: `HTTP_${res.status}`, retryable: res.status >= 500 }
}
