#!/usr/bin/env node
// Sent-message history for a showcase clinic (K-047): reminders for the
// coming appointments, payment and vaccine reminders. Dated in backdate.sql.
import { login, rng } from "./client.mjs"

const [email, password] = process.argv.slice(2)
const api = await login(email, password)
const r = rng(77)
if ((await api.get(`/messages?limit=1`)).length) {
  console.log("Mesaj geçmişi zaten var; atlandı.")
  process.exit(0)
}
const fill = (body, vars) => body.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "")
const templates = await api.get("/messages/templates")
const tpl = (purpose) => templates.find((t) => t.purpose === purpose && t.isActive)

async function send(purpose, rows) {
  const t = tpl(purpose)
  if (!t || !rows.length) return 0
  await api.post("/messages", {
    purpose,
    channel: "whatsapp",
    templateId: t.id,
    messages: rows.map((x) => ({
      patientId: x.patient.id,
      body: fill(t.body, x.vars ?? {}),
      ...(x.id ? { relatedId: x.id } : {}),
    })),
  })
  return rows.length
}

let total = 0
for (const audience of ["tomorrow", "debtors", "installments", "no_show", "recall", "vaccines"]) {
  let rows
  try {
    rows = await api.get(`/messages/audience?audience=${audience}`)
  } catch {
    continue // not offered for this kind of clinic
  }
  const list = (Array.isArray(rows) ? rows : (rows.rows ?? rows.items ?? [])).filter(
    (x) => x.patient,
  )
  const picked = list.filter(() => r.chance(audience === "tomorrow" ? 0.9 : 0.5)).slice(0, 25)
  total += await send(
    {
      tomorrow: "appointment_reminder",
      debtors: "payment_reminder",
      installments: "installment_reminder",
      no_show: "no_show",
      recall: "recall",
      vaccines: "vaccine_due",
    }[audience],
    picked,
  )
}
console.log(`${email}: ${total} mesaj.`)
