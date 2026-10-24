#!/usr/bin/env node
// Captures the API responses the panel reads for the two showcase clinics
// into apps/web/lib/showcase/data/<vertical>.json (K-047). The showcase build
// answers every request from these files, so their shape is always the real one.
// Data is FAKE (seed.sh). Re-run after API response changes:
//   pnpm showcase:capture        (local API on :4000 with DEMO_MODE=true)
import { mkdirSync, writeFileSync } from "node:fs"
import path from "node:path"
import { login } from "./client.mjs"

const ACCOUNTS = {
  dental: ["vitrin-dis@klinik.test", "VitrinDis2026!x"],
  vet: ["vitrin-vet@klinik.test", "VitrinVet2026!x"],
}
const OUT = path.join(import.meta.dirname, "../../../apps/web/lib/showcase/data")
const DAY = 86_400_000

const iso = (t) => new Date(t).toISOString()
const isoDay = (t) => iso(t).slice(0, 10)

async function capture(vertical, [email, password]) {
  const api = await login(email, password)
  const now = Date.now()
  /** path → { status, body }: errors (a patient without anamnesis …) are part of the data. */
  const responses = {}
  const get = async (p, key = p) => {
    try {
      responses[key] = { status: 200, body: await api.get(p) }
    } catch (e) {
      const m = /→ (\d{3}) (.*)$/s.exec(e.message)
      if (!m) throw e
      responses[key] = { status: Number(m[1]), body: JSON.parse(m[2] || "null") }
    }
    return responses[key].body
  }

  // Audit first, before the capture itself adds "viewed" entries.
  const audit = (await api.get("/audit")).filter((a) => !a.action.endsWith(".view"))

  for (const p of [
    "/auth/me",
    "/clinic",
    "/branches",
    "/units",
    "/members",
    "/announcements",
    "/notifications",
    "/assistant/status",
    "/patients/stats",
    "/treatment-catalog",
    "/treatment-catalog?includeInactive=true",
    "/treatment-plans/unscheduled",
    "/finance/debtors",
    "/finance/installments",
    "/inventory/items",
    "/inventory/items?all=true",
    "/inventory/materials",
    "/messages/status",
    "/messages/templates",
    "/integrations/sms",
    "/support-grants",
  ])
    await get(p)
  for (const a of [
    "tomorrow",
    "debtors",
    "installments",
    "no_show",
    "recall",
    "birthdays",
    "vaccines",
  ])
    await get(`/messages/audience?audience=${a}`)
  if (vertical === "vet") {
    await get("/vaccine-types")
    await get("/vaccine-types?includeInactive=true")
    await get("/package-templates")
    await get("/visit-diagnoses")
    await get("/package-templates?includeInactive=true")
    await get("/lab-panels")
    await get("/lab-panels?includeInactive=true")
  }

  // Period endpoints: this month; the showcase answers every period with it.
  const month = new Date(now)
  const from = iso(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1) - 3 * 3_600_000)
  const to = iso(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1) - 3 * 3_600_000)
  const period = `from=${from}&to=${to}`
  await get(`/finance/summary?${period}`, "/finance/summary")
  await get(`/finance/earnings?${period}`, "/finance/earnings")
  for (const k of ["overview", "doctors", "treatments", "appointments", "patients", "me"])
    await get(`/reports/${k}?${period}`, `/reports/${k}`)

  // Collections, filtered by the showcase router per request.
  const lists = { audit }
  const byId = new Map()
  // Four weeks back, three ahead: enough for the calendar, small enough to ship.
  for (const [a, b] of [
    [-28, 7],
    [7, 21],
  ])
    for (const x of await api.get(
      `/appointments?from=${iso(now + a * DAY)}&to=${iso(now + b * DAY)}`,
    ))
      byId.set(x.id, x)
  lists.appointments = [...byId.values()]
  const wide = `from=${iso(now - 400 * DAY)}&to=${iso(now + DAY)}`
  lists.payments = await api.get(`/payments?${wide}&includeCancelled=true&limit=2000`)
  lists.expenses = await api.get(
    `/expenses?from=${isoDay(now - 400 * DAY)}&to=${isoDay(now + 30 * DAY)}`,
  )
  lists.messages = await api.get(`/messages?${wide}&limit=1000`)
  lists.movements = await api.get(`/inventory/movements?${wide}&limit=1000`)
  lists.planItems = [
    ...(await api.get("/treatment-plan-items?status=planned&limit=500")),
    ...(await api.get(`/treatment-plan-items?status=done&${wide}&limit=500`)),
  ]
  lists.patients = []
  for (let page = 1; ; page++) {
    const r = await api.get(`/patients?page=${page}&limit=100`)
    lists.patients.push(...r.items)
    if (lists.patients.length >= r.total) break
  }
  if (vertical === "vet") {
    lists.clients = (await api.get("/clients?page=1&limit=100")).items
    lists.dueVaccinations = (await api.get("/vaccinations/due?window=all&limit=100")).rows
  }

  // Patient cards, owner cards.
  for (const p of lists.patients) {
    const base = `/patients/${p.id}`
    for (const sub of [
      "",
      "/anamnesis",
      "/anamnesis/history",
      "/findings",
      "/treatment-plans",
      "/files",
      "/account",
    ])
      await get(base + sub)
    if (vertical === "vet") {
      await get(`${base}/animal`)
      await get(`${base}/vaccinations`)
      await get(`${base}/packages`)
      await get(`${base}/visits`)
      await get(`${base}/prescriptions`)
      await get(`${base}/lab-results`)
    }
  }
  for (const c of lists.clients ?? []) {
    await get(`/clients/${c.id}`)
    await get(`/clients/${c.id}/account`)
  }

  // A finished-looking account: verified, 2FA on, active subscription, assistant on.
  const me = responses["/auth/me"].body
  Object.assign(me.user, { emailVerified: true, totpEnabled: true })
  Object.assign(me, { mfaVerified: true, mfaRequired: false })
  Object.assign(responses["/clinic"].body, { status: "active", trialEndsAt: null })
  responses["/announcements"].body = [] // platform announcements of the local stack
  Object.assign(responses["/assistant/status"].body, { enabled: true, allowed: true })
  responses["/clinic"].body.settings = { ...responses["/clinic"].body.settings, aiAssistant: true }

  mkdirSync(OUT, { recursive: true })
  const file = path.join(OUT, `${vertical}.json`)
  // Test addresses → a plausible clinic domain (all names are fake anyway).
  const json = JSON.stringify({ capturedAt: iso(now), responses, lists })
    .replace(/vitrin-(dis|vet)@klinik\.test/g, "deniz.aksoy@ornekklinik.com")
    .replace(/vitrin-vet\./g, "")
    .replace(/@klinik\.test/g, "@ornekklinik.com")
    // "İyi akşamlar, Dr." → the greeting takes the first word of the name.
    .replace(/(Vet\. Hek\.|Dr\.) Deniz Aksoy/g, "Deniz Aksoy")
  writeFileSync(file, json)
  console.log(
    `${vertical}: ${Object.keys(responses).length} yanıt, ${lists.patients.length} hasta → ${file}`,
  )
}

for (const [vertical, account] of Object.entries(ACCOUNTS)) await capture(vertical, account)
