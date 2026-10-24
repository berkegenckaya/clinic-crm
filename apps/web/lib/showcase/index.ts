import type { AssistantBriefing, AssistantPatientSummary } from "@clinic/contracts"
import { ApiError } from "../api"
import type { Appointment, Patient } from "../types"

/**
 * Showcase build (K-047, NEXT_PUBLIC_SHOWCASE=1): the panel runs without an
 * API. Reads are answered from responses captured from two FAKE clinics
 * (infra/scripts/showcase/capture.mjs); writes are refused with
 * SHOWCASE_READ_ONLY, which every form already shows as a toast.
 */

type Captured = {
  capturedAt: string
  responses: Record<string, { status: number; body: unknown }>
  lists: Record<string, Row[]>
}
// Rows of the captured lists; filters below read only plain fields.
type Row = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const DAY = 86_400_000

let loaded: Promise<Captured> | null = null

function load(): Promise<Captured> {
  const vet = document.documentElement.dataset.vertical === "vet"
  loaded ??= fetch(
    vet
      ? new URL("./data/vet.json", import.meta.url)
      : new URL("./data/dental.json", import.meta.url),
  )
    .then((r) => r.text())
    .then(revive)
  return loaded
}

/**
 * The data was captured on one day; it is moved by whole weeks to "now" so
 * today's calendar is full and weekdays (closed Sundays) stay right.
 */
function revive(text: string): Captured {
  const capturedAt = Date.parse((JSON.parse(text) as Captured).capturedAt)
  const shiftDays = 7 * Math.round((Date.now() - capturedAt) / (7 * DAY))
  const shift = shiftDays * DAY
  const months = Math.round(shiftDays / 30.44)
  const data = JSON.parse(text, (key, v: unknown) => {
    if (typeof v !== "string" || !shift || key === "capturedAt") return v
    if (DATETIME.test(v)) return new Date(Date.parse(v) + shift).toISOString()
    if (DATE.test(v))
      return new Date(Date.parse(`${v}T12:00:00Z`) + shift).toISOString().slice(0, 10)
    if (key === "month" && MONTH.test(v)) {
      const [y, m] = v.split("-").map(Number)
      const d = new Date(Date.UTC(y!, m! - 1 + months, 1))
      return d.toISOString().slice(0, 7)
    }
    return v
  }) as Captured
  // What was in the future on the capture day may be in the past now, and back.
  const now = Date.now()
  // Captures older than K-053 lack the animal and owner on appointment rows.
  const byId = new Map((data.lists.patients ?? []).map((p) => [p.id, p]))
  for (const a of data.lists.appointments ?? []) {
    a.animal ??= byId.get(a.patientId)?.animal ?? null
    a.owner ??= byId.get(a.patientId)?.owner ?? null
    if (a.status === "scheduled" && Date.parse(a.endsAt) < now)
      a.status = a.id.endsWith("7") ? "no_show" : "completed"
    else if ((a.status === "completed" || a.status === "no_show") && Date.parse(a.startsAt) > now)
      a.status = "scheduled"
  }
  return data
}

const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/
const DATE = /^\d{4}-\d{2}-\d{2}$/
const MONTH = /^\d{4}-\d{2}$/

// --- filters ------------------------------------------------------------------

const fold = (s: string) =>
  s.toLocaleLowerCase("tr").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i")

const matches = (q: string | null, ...fields: unknown[]) =>
  !q || fields.some((f) => f != null && fold(String(f)).includes(fold(q)))

/** Inclusive `from`, exclusive `to`, as the API does for timestamps. */
const within = (v: string | null | undefined, q: URLSearchParams) => {
  const from = q.get("from")
  const to = q.get("to")
  if (!from && !to) return true
  if (!v) return false
  const t = Date.parse(v)
  return (!from || t >= Date.parse(from)) && (!to || t < Date.parse(to))
}
const withinDays = (v: string, q: URLSearchParams) =>
  (!q.get("from") || v >= q.get("from")!) && (!q.get("to") || v <= q.get("to")!)
const eq = (v: unknown, want: string | null) => !want || v === want
const limit = <T>(rows: T[], q: URLSearchParams) =>
  q.get("limit") ? rows.slice(0, Number(q.get("limit"))) : rows

function paged<T>(rows: T[], q: URLSearchParams, key: "items" | "rows" = "items") {
  const size = Number(q.get("limit") ?? 25)
  const page = Number(q.get("page") ?? 1)
  return { [key]: rows.slice((page - 1) * size, page * size), nextCursor: null, total: rows.length }
}

/** YYYY-MM-DD in the clinic's time zone (Istanbul, UTC+3). */
const istanbulDay = (t: number) => new Date(t + 3 * 3_600_000).toISOString().slice(0, 10)

// --- routes -------------------------------------------------------------------

type Handler = (d: Captured, p: string[], q: URLSearchParams) => unknown

const ROUTES: [RegExp, Handler][] = [
  [
    /^\/patients$/,
    (d, _, q) => {
      const fileNo = /^#\d+$/.test(q.get("q") ?? "") ? Number(q.get("q")!.slice(1)) : null
      const rows = d.lists.patients!.filter((p) =>
        fileNo !== null
          ? p.fileNo === fileNo
          : matches(
              q.get("q"),
              `${p.firstName} ${p.lastName}`,
              p.fileNo,
              p.phoneE164,
              p.owner?.firstName,
            ),
      )
      return paged(rows, q)
    },
  ],
  [
    /^\/appointments$/,
    (d, _, q) =>
      d.lists.appointments!.filter(
        (a) =>
          within(a.startsAt, q) &&
          eq(a.branchId, q.get("branchId")) &&
          eq(a.patientId, q.get("patientId")),
      ),
  ],
  [/^\/appointments\/busy$/, () => []],
  [/^\/appointments\/([^/]+)$/, (d, [id]) => d.lists.appointments!.find((a) => a.id === id)],
  [
    /^\/payments$/,
    (d, _, q) =>
      limit(
        d.lists.payments!.filter(
          (p) =>
            within(p.paidAt, q) &&
            eq(p.method, q.get("method")) &&
            (q.get("includeCancelled") === "true" || !p.cancelledAt),
        ),
        q,
      ),
  ],
  [
    /^\/expenses$/,
    (d, _, q) =>
      d.lists.expenses!.filter(
        (e) => withinDays(e.spentOn, q) && eq(e.category, q.get("category")),
      ),
  ],
  [
    /^\/treatment-plan-items$/,
    (d, _, q) =>
      limit(
        d.lists.planItems!.filter(
          (i) =>
            eq(i.status, q.get("status")) &&
            eq(i.plan?.status, q.get("planStatus")) &&
            eq(i.doctorId, q.get("doctorId")) &&
            eq(i.patient?.id, q.get("patientId")) &&
            within(i.doneAt, q),
        ),
        q,
      ),
  ],
  [
    /^\/messages$/,
    (d, _, q) =>
      limit(
        d.lists.messages!.filter(
          (m) => within(m.createdAt, q) && eq(m.patientId, q.get("patientId")),
        ),
        q,
      ),
  ],
  [
    /^\/inventory\/movements$/,
    (d, _, q) =>
      limit(
        d.lists.movements!.filter((m) => within(m.createdAt, q) && eq(m.itemId, q.get("itemId"))),
        q,
      ),
  ],
  [/^\/audit$/, (d, _, q) => d.lists.audit!.filter((a) => eq(a.patientId, q.get("patientId")))],
  [
    /^\/clients$/,
    (d, _, q) =>
      paged(
        d.lists.clients!.filter((c) =>
          matches(q.get("q"), `${c.firstName} ${c.lastName ?? ""}`, c.fileNo),
        ),
        q,
      ),
  ],
  [/^\/vaccinations\/due$/, (d, _, q) => dueVaccinations(d, q)],
  [/^\/assistant\/briefing$/, (d) => briefing(d)],
]

function dueVaccinations(d: Captured, q: URLSearchParams) {
  const today = Date.parse(`${istanbulDay(Date.now())}T00:00:00Z`)
  const rows = d.lists.dueVaccinations!.map((v): Row => ({
    ...v,
    daysLeft: Math.round((Date.parse(`${v.nextDueOn}T00:00:00Z`) - today) / DAY),
  }))
  const windows = { overdue: [-365, -1], week: [0, 7], month: [0, 30], all: [-365, 30] } as const
  const inWindow = (w: keyof typeof windows) => (v: Row) =>
    v.daysLeft >= windows[w][0] && v.daysLeft <= windows[w][1]
  const w = (q.get("window") ?? "all") as keyof typeof windows
  const list = rows.filter(
    (v) =>
      inWindow(w)(v) &&
      eq(v.patient.species, q.get("species")) &&
      matches(q.get("q"), v.patient.name, v.owner?.name),
  )
  return {
    ...paged(list, q, "rows"),
    counts: {
      overdue: rows.filter(inWindow("overdue")).length,
      week: rows.filter(inWindow("week")).length,
      month: rows.filter(inWindow("month")).length,
    },
  }
}

/** The day briefing follows the moved calendar instead of the capture day. */
function briefing(d: Captured): AssistantBriefing {
  const day = istanbulDay(Date.now())
  const todays = (d.lists.appointments as Appointment[])
    .filter((a) => istanbulDay(Date.parse(a.startsAt)) === day && a.status !== "cancelled")
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  const body = <T>(path: string) => d.responses[path]?.body as T | undefined
  return {
    day,
    counts: {
      total: todays.length,
      done: todays.filter((a) => a.status === "completed").length,
      noShow: todays.filter((a) => a.status === "no_show").length,
      waiting: todays.filter((a) => a.status === "scheduled" || a.status === "arrived").length,
    },
    appointments: todays.map((a) => {
      const anamnesis = body<{ data: never } | null>(`/patients/${a.patientId}/anamnesis`)
      const account = body<{ summary: { balance: number } }>(`/patients/${a.patientId}/account`)
      return {
        id: a.id,
        version: a.version,
        startsAt: a.startsAt,
        endsAt: a.endsAt,
        status: a.status,
        title: a.title,
        doctorName: a.doctorName,
        patient: {
          id: a.patientId,
          ...a.patient,
          animal: a.animal ?? null,
          owner: a.owner ?? null,
        },
        anamnesis: anamnesis?.data ?? null,
        balance: Math.max(0, account?.summary.balance ?? 0),
        overdue: null,
        waitingItems: d.lists.planItems!.filter(
          (i) =>
            i.patient?.id === a.patientId &&
            i.status === "planned" &&
            i.plan?.status === "approved",
        ).length,
      }
    }),
  }
}

function patientSummary(d: Captured, id: string): AssistantPatientSummary {
  const p = d.responses[`/patients/${id}`]?.body as Patient | undefined
  const waiting = d.lists.planItems!.filter((i) => i.patient?.id === id && i.status === "planned")
  const done = d.lists.planItems!.filter((i) => i.patient?.id === id && i.status === "done")
  const next = (d.lists.appointments as Appointment[]).find(
    (a) => a.patientId === id && a.status === "scheduled",
  )
  const parts = [
    p ? `${p.firstName} ${p.lastName}, dosya no ${p.fileNo}.` : "",
    done.length ? `${done.length} işlem yapıldı.` : "Henüz yapılmış işlem yok.",
    waiting.length ? `${waiting.length} işlem bekliyor.` : "",
    next
      ? `Sıradaki randevu: ${new Date(next.startsAt).toLocaleString("tr-TR", { dateStyle: "long", timeStyle: "short", timeZone: "Europe/Istanbul" })}.`
      : "",
    "(Önizleme: bu özet örnek veriden üretildi.)",
  ]
  return { text: parts.filter(Boolean).join(" "), generatedAt: new Date().toISOString() }
}

// --- entry point ----------------------------------------------------------------

export async function showcaseRequest<T>(method: string, path: string): Promise<T> {
  const d = await load()
  const url = new URL(path, "http://showcase")
  const { pathname, searchParams: q } = url

  if (method !== "GET") {
    // Audit records of exports and the patient summary are reads in disguise.
    if (pathname === "/exports" || /^\/patients\/[^/]+\/exports$/.test(pathname))
      return undefined as T
    const summary = /^\/assistant\/patients\/([^/]+)\/summary$/.exec(pathname)
    if (summary) return patientSummary(d, summary[1]!) as T
    throw new ApiError(403, "SHOWCASE_READ_ONLY")
  }

  for (const [re, handler] of ROUTES) {
    const m = re.exec(pathname)
    if (m) {
      const out = handler(d, m.slice(1), q)
      if (out === undefined) throw new ApiError(404, "NOT_FOUND")
      return structuredClone(out) as T
    }
  }
  const hit = d.responses[pathname + url.search] ?? d.responses[pathname]
  if (!hit) {
    console.warn(`[showcase] no fixture: GET ${path}`)
    throw new ApiError(404, "SHOWCASE_NO_FIXTURE")
  }
  if (hit.status >= 400) throw new ApiError(hit.status, (hit.body as { code?: string })?.code ?? "")
  return structuredClone(hit.body) as T
}
