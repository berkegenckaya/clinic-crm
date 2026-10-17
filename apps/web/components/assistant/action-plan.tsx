"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AlertCircle,
  ArrowRight,
  BellRing,
  CalendarCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  CircleDashed,
  ClipboardList,
  HeartPulse,
  Hourglass,
  Percent,
  Receipt,
  Stethoscope,
  UserPlus,
  UserRound,
  Wallet,
  XCircle,
  Package,
} from "lucide-react"
import Link from "next/link"
import { createContext, useContext, useEffect, useMemo } from "react"
import type { LucideIcon } from "lucide-react"
import type {
  AssistantActionName,
  AssistantActionStep,
  AssistantStepResult,
} from "@clinic/contracts"
import { receiptUrl } from "@/components/finance/payment-dialogs"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { api } from "@/lib/api"
import { ALLERGY_LABELS, CONDITION_LABELS, HABIT_LABELS } from "@/lib/anamnesis"
import { assistantError, type AssistantMessage, type AssistantPart } from "@/lib/assistant"
import { STATUS_LABELS, timeOf } from "@/lib/calendar"
import {
  FINDING_LABELS,
  formatMoney,
  ITEM_STATUS_LABELS,
  PLAN_STATUS_LABELS,
  SURFACE_LABELS,
} from "@/lib/clinical"
import { CATEGORY_LABELS, METHOD_LABELS, patientName } from "@/lib/finance"
import { formatDate, formatPhone, GENDER_LABELS } from "@/lib/format"
import { NOTIFICATIONS_KEY } from "@/lib/notifications"
import type { Member, Patient, Unit } from "@/lib/types"
import { cn } from "@/lib/utils"
import { useChatActions } from "./chat-actions"

// --- names for ids ------------------------------------------------------------
// The model only passes ids. The card names them from what earlier tool cards
// of this chat already showed (patients, appointments, plan lines …), and
// fetches the rest.

const shortDay = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" })
const longDay = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", weekday: "long" })
const dayOf = (iso: string) => shortDay.format(new Date(iso))
const dayLabel = (day: string) => longDay.format(new Date(`${day}T12:00:00`))
/** Calendar day of an instant in the browser's (clinic's) time zone. */
const ymd = (iso: string) => new Intl.DateTimeFormat("en-CA").format(new Date(iso))
const lira = (tl: number) => formatMoney(Math.round(tl * 100))

const LabelsContext = createContext<Map<string, string>>(new Map())

/** id → display name for everything the chat's tool results showed. */
export function ChatLabels({
  messages,
  children,
}: {
  messages: AssistantMessage[]
  children: React.ReactNode
}) {
  const labels = useMemo(() => {
    const map = new Map<string, string>()
    const person = (p: { id: string; firstName: string; lastName: string } | null) =>
      p && map.set(p.id, patientName(p))
    for (const m of messages)
      for (const part of m.parts) {
        if (!("state" in part) || part.state !== "output-available") continue
        switch (part.type) {
          case "tool-findPatients":
            part.output.patients.forEach(person)
            break
          case "tool-showPatient":
            person(part.output.patient)
            break
          case "tool-listAppointments":
            for (const a of part.output.appointments) {
              person({ ...a.patient })
              map.set(
                a.id,
                `${patientName(a.patient)} · ${dayOf(a.startsAt)} ${timeOf(a.startsAt)}`,
              )
            }
            break
          case "tool-patientTreatments":
            person(part.output.patient)
            for (const p of part.output.plans) {
              map.set(p.id, p.name)
              for (const i of p.items) map.set(i.id, i.tooth ? `${i.name} · ${i.tooth}` : i.name)
            }
            break
          case "tool-patientChart":
            person(part.output.patient)
            for (const f of part.output.findings)
              map.set(f.id, `${f.tooth} · ${FINDING_LABELS[f.kind as keyof typeof FINDING_LABELS]}`)
            break
          case "tool-patientAccount":
            person(part.output.patient)
            for (const p of part.output.payments)
              map.set(p.id, `Makbuz #${p.receiptNo} · ${formatMoney(p.amount)}`)
            break
          case "tool-listPayments":
            for (const p of part.output.payments) {
              person(p.patient)
              map.set(
                p.id,
                `${patientName(p.patient)} · #${p.receiptNo} · ${formatMoney(p.amount)}`,
              )
            }
            break
          case "tool-findFreeSlots":
            part.output.units.forEach((u) => map.set(u.unitId, u.unitName))
            part.output.doctors.forEach((d) => map.set(d.id, d.name))
            break
          case "tool-clinicResources":
            part.output.units.forEach((u) => map.set(u.id, u.name))
            part.output.doctors.forEach((d) => map.set(d.id, d.name))
            break
          case "tool-searchCatalog":
            part.output.items.forEach((c) => map.set(c.id, c.name))
            break
          case "tool-listDebtors":
            part.output.debtors.forEach((d) => person(d.patient))
            break
          case "tool-listInstallments":
            part.output.installments.forEach((i) => person(i.patient))
            break
          case "tool-waitingTreatments":
            part.output.patients.forEach((p) => person(p.patient))
            break
          case "tool-patientAnamnesis":
            person(part.output.patient)
            break
          case "tool-listNotifications":
            part.output.items.forEach((i) => person(i.patient))
            break
        }
      }
    return map
  }, [messages])
  return <LabelsContext value={labels}>{children}</LabelsContext>
}

type Steps = AssistantActionStep[]

/** Name of a patient id, or of the patient an earlier step creates ("@s1"). */
function usePatient(id: string | undefined, steps: Steps) {
  const labels = useContext(LabelsContext)
  const ref = id?.startsWith("@") ? steps.find((s) => s.id === id.slice(1)) : undefined
  const known = !!id && !ref && labels.has(id)
  const q = useQuery({
    queryKey: ["assistant-patient", id],
    queryFn: () => api.get<Patient>(`/patients/${id}`),
    enabled: !!id && !ref && !known,
    staleTime: 5 * 60_000,
  })
  if (!id) return null
  if (ref?.action === "patient.create") return `${patientName(ref.input)} (yeni)`
  if (ref) return "önceki adımdaki kayıt"
  return labels.get(id) ?? (q.data ? patientName(q.data) : "…")
}

function useName(id: string | undefined | null, fallback = "…") {
  const labels = useContext(LabelsContext)
  const units = useQuery({ queryKey: ["units"], queryFn: () => api.get<Unit[]>("/units") })
  const members = useQuery({ queryKey: ["members"], queryFn: () => api.get<Member[]>("/members") })
  if (!id) return null
  if (id.startsWith("@")) return "önceki adımdaki kayıt"
  return (
    labels.get(id) ??
    units.data?.find((u) => u.id === id)?.name ??
    members.data?.find((m) => m.id === id)?.fullName ??
    fallback
  )
}

// --- the card ---------------------------------------------------------------

const META: Record<AssistantActionName, { icon: LucideIcon; title: string }> = {
  "patient.create": { icon: UserPlus, title: "Yeni hasta" },
  "patient.update": { icon: UserRound, title: "Hasta bilgisi" },
  "appointment.create": { icon: CalendarCheck, title: "Randevu" },
  "appointment.update": { icon: CalendarClock, title: "Randevu değişikliği" },
  "appointment.setStatus": { icon: CalendarCheck, title: "Randevu durumu" },
  "finding.add": { icon: Stethoscope, title: "Bulgu" },
  "finding.remove": { icon: Stethoscope, title: "Bulgu silme" },
  "plan.create": { icon: ClipboardList, title: "Tedavi planı" },
  "plan.update": { icon: ClipboardList, title: "Plan değişikliği" },
  "item.add": { icon: ClipboardList, title: "Tedavi" },
  "item.update": { icon: ClipboardList, title: "Tedavi satırı" },
  "plan.discount": { icon: Percent, title: "İndirim" },
  "anamnesis.update": { icon: HeartPulse, title: "Anamnez" },
  "payment.create": { icon: Wallet, title: "Tahsilat" },
  "payment.cancel": { icon: Receipt, title: "Tahsilat iptali" },
  "installmentPlan.create": { icon: Hourglass, title: "Taksit planı" },
  "installmentPlan.cancel": { icon: Hourglass, title: "Taksit planı iptali" },
  "expense.create": { icon: Receipt, title: "Gider" },
  "notification.mark": { icon: BellRing, title: "Bildirimler" },
  "stock.move": { icon: Package, title: "Stok" },
}

/** Data the panel shows that any step may have changed. */
const CHANGED = [
  ["patients"],
  ["appointments"],
  ["clinical"],
  ["treatment-items"],
  ["anamnesis"],
  ["anamnesis-history"],
  ["finance"],
  ["inventory"],
  ["reports"],
  NOTIFICATIONS_KEY,
]

type RunPart = Extract<AssistantPart, { type: "tool-runActions" }>

/**
 * The assistant's changes (K-027): every step on one card, saved only after
 * "Onayla". Afterwards each line shows whether it was done.
 */
export function ActionPlanPart({ part }: { part: RunPart }) {
  const { respond, busy } = useChatActions()
  const queryClient = useQueryClient()
  const done = part.state === "output-available"

  useEffect(() => {
    if (done) CHANGED.forEach((queryKey) => void queryClient.invalidateQueries({ queryKey }))
  }, [done, queryClient])

  const steps = (part.input?.steps ?? []).filter((s): s is AssistantActionStep => !!s?.action)
  if (part.state === "input-streaming" || !steps.length)
    return (
      <div className="grid gap-2 rounded-lg border p-3">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner /> İşlemler hazırlanıyor…
        </p>
      </div>
    )

  if (part.state === "output-error")
    return (
      <p className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
        <AlertCircle className="size-4 shrink-0" /> {assistantError(new Error(part.errorText))}
      </p>
    )

  const results = done ? part.output.steps : null
  const denied = part.state === "output-denied"
  const waiting = part.state === "approval-requested"
  const failed = results?.some((r) => r.status === "failed")
  const many = steps.length > 1

  return (
    <div
      className={cn(
        "grid gap-3 rounded-lg border p-3",
        !results && !denied && "border-primary/40 bg-primary/5",
      )}
    >
      <p className="flex items-center gap-2 text-sm font-medium">
        {denied ? (
          <>
            <XCircle className="size-4 text-muted-foreground" /> Vazgeçildi, hiçbir şey kaydedilmedi
          </>
        ) : results ? (
          failed ? (
            <>
              <AlertCircle className="size-4 text-destructive" /> İşlemlerin bir kısmı yapılamadı
            </>
          ) : (
            <>
              <CheckCircle2 className="size-4 text-primary" />{" "}
              {many ? "Hepsi kaydedildi" : "Kaydedildi"}
            </>
          )
        ) : (
          <>
            <Check className="size-4" />
            {many ? `Bu ${steps.length} işlem yapılsın mı?` : "Bu işlem yapılsın mı?"}
          </>
        )}
      </p>

      <ol className={cn("grid gap-2", denied && "opacity-60")}>
        {steps.map((step, i) => (
          <StepLine
            key={step.id}
            n={many ? i + 1 : null}
            step={step}
            steps={steps}
            result={results?.find((r) => r.id === step.id)}
          />
        ))}
      </ol>

      {waiting && part.approval ? (
        <div className="flex gap-2">
          <Button size="sm" disabled={busy} onClick={() => respond(part.approval!.id, true)}>
            <Check /> {many ? "Hepsini onayla" : "Onayla"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => respond(part.approval!.id, false)}
          >
            Vazgeç
          </Button>
        </div>
      ) : part.state === "approval-responded" ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner /> Kaydediliyor…
        </p>
      ) : null}
    </div>
  )
}

function StepLine({
  n,
  step,
  steps,
  result,
}: {
  n: number | null
  step: AssistantActionStep
  steps: Steps
  result?: AssistantStepResult
}) {
  const meta = META[step.action]
  const StatusIcon =
    result?.status === "done"
      ? CheckCircle2
      : result?.status === "failed"
        ? XCircle
        : result?.status === "skipped"
          ? CircleDashed
          : meta.icon
  const link = result?.status === "done" ? resultLink(step, result) : null
  return (
    <li className="flex gap-2.5 rounded-md border bg-card p-2.5 text-card-foreground">
      <StatusIcon
        className={cn(
          "mt-0.5 size-4 shrink-0",
          result?.status === "done"
            ? "text-primary"
            : result?.status === "failed"
              ? "text-destructive"
              : "text-muted-foreground",
        )}
      />
      <div className="grid min-w-0 flex-1 gap-1">
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-sm font-medium">
            {n ? `${n}. ` : ""}
            {step.action === "payment.create" && step.input.kind === "refund" ? "İade" : meta.title}
          </span>
          {link ? (
            <Link
              href={link.href}
              target={link.print ? "_blank" : undefined}
              className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
            >
              {link.label} <ArrowRight className="size-3" />
            </Link>
          ) : null}
        </div>
        <StepDetails step={step} steps={steps} />
        {result?.status === "failed" ? (
          <p className="text-xs text-destructive">
            {assistantError(new Error(result.error ?? "ASSISTANT_ERROR"))}
          </p>
        ) : result?.status === "skipped" ? (
          <p className="text-xs text-muted-foreground">Önceki adım yapılamadığı için yapılmadı.</p>
        ) : null}
      </div>
    </li>
  )
}

function resultLink(
  step: AssistantActionStep,
  r: AssistantStepResult,
): { href: string; label: string; print?: boolean } | null {
  const p = r.patientId
  const startsAt = typeof r.detail?.startsAt === "string" ? r.detail.startsAt : null
  switch (step.action) {
    case "patient.create":
    case "patient.update":
      return p ? { href: `/patients/${p}`, label: "Hasta kartı" } : null
    case "appointment.create":
    case "appointment.update":
    case "appointment.setStatus":
      return startsAt
        ? { href: `/appointments?view=day&date=${ymd(startsAt)}`, label: "Takvimde aç" }
        : null
    case "finding.add":
    case "plan.create":
    case "plan.update":
    case "item.add":
    case "plan.discount":
      return p ? { href: `/patients/${p}?tab=treatment`, label: "Tedavi" } : null
    case "anamnesis.update":
      return p ? { href: `/patients/${p}?tab=anamnesis`, label: "Anamnez" } : null
    case "payment.create":
      return p && r.entityId
        ? { href: receiptUrl({ patientId: p, id: r.entityId }), label: "Makbuz", print: true }
        : null
    case "installmentPlan.create":
      return p ? { href: `/patients/${p}?tab=finance`, label: "Finans" } : null
    case "expense.create":
      return { href: "/finance?tab=expenses", label: "Giderler" }
    case "stock.move":
      return { href: "/inventory", label: "Stok" }
    default:
      return null
  }
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 text-sm">
      <span className="w-20 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 break-words">{children}</span>
    </div>
  )
}

const endOf = (time: string, minutes: number) => {
  const [h, m] = time.split(":").map(Number) as [number, number]
  const end = h * 60 + m + minutes
  return `${String(Math.floor(end / 60) % 24).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`
}

const PATIENT_FIELDS: Record<string, string> = {
  firstName: "Ad",
  lastName: "Soyad",
  phone: "Telefon",
  email: "E-posta",
  birthDate: "Doğum tarihi",
  gender: "Cinsiyet",
  address: "Adres",
  notes: "Not",
}

function StepDetails({ step, steps }: { step: AssistantActionStep; steps: Steps }) {
  const input = step.input as Record<string, unknown>
  const patient = usePatient(
    typeof input.patientId === "string" ? input.patientId : undefined,
    steps,
  )
  const unit = useName(typeof input.unitId === "string" ? input.unitId : null)
  const doctor = useName(typeof input.doctorId === "string" ? input.doctorId : null)
  const labels = useContext(LabelsContext)
  const label = (id: string, fallback: string) =>
    id.startsWith("@") ? "önceki adımdaki kayıt" : (labels.get(id) ?? fallback)

  const who = patient ? <Row label="Hasta">{patient}</Row> : null

  switch (step.action) {
    case "patient.create": {
      const i = step.input
      return (
        <>
          <Row label="Ad soyad">{patientName(i)}</Row>
          {i.phone ? <Row label="Telefon">{formatPhone(i.phone) ?? i.phone}</Row> : null}
          {i.email ? <Row label="E-posta">{i.email}</Row> : null}
          {i.birthDate ? <Row label="Doğum">{formatDate(i.birthDate)}</Row> : null}
          {i.gender ? <Row label="Cinsiyet">{GENDER_LABELS[i.gender]}</Row> : null}
          {i.notes ? <Row label="Not">{i.notes}</Row> : null}
        </>
      )
    }
    case "patient.update":
      return (
        <>
          {who}
          {Object.entries(step.input)
            .filter(([k, v]) => k !== "patientId" && v !== undefined)
            .map(([k, v]) => (
              <Row key={k} label={PATIENT_FIELDS[k] ?? k}>
                {v === null
                  ? "silinecek"
                  : k === "gender"
                    ? GENDER_LABELS[v as keyof typeof GENDER_LABELS]
                    : String(v)}
              </Row>
            ))}
        </>
      )
    case "appointment.create": {
      const i = step.input
      return (
        <>
          {who}
          <Row label="Zaman">
            {dayLabel(i.date)}, {i.time}–{endOf(i.time, i.durationMinutes)}
          </Row>
          <Row label="Ünit">{unit}</Row>
          {doctor ? <Row label="Hekim">{doctor}</Row> : null}
          {i.title ? <Row label="İşlem">{i.title}</Row> : null}
        </>
      )
    }
    case "appointment.update":
      return <AppointmentChange step={step} unit={unit} doctor={doctor} />
    case "appointment.setStatus":
      return (
        <>
          <Row label="Randevu">{label(step.input.appointmentId, "Randevu")}</Row>
          <Row label="Yeni durum">{STATUS_LABELS[step.input.status]}</Row>
        </>
      )
    case "finding.add": {
      const i = step.input
      return (
        <>
          {who}
          <Row label="Diş">
            {i.tooth}
            {i.surfaces.length ? ` · ${i.surfaces.map((s) => SURFACE_LABELS[s]).join(", ")}` : ""}
          </Row>
          <Row label="Bulgu">{FINDING_LABELS[i.kind]}</Row>
          {i.notes ? <Row label="Not">{i.notes}</Row> : null}
        </>
      )
    }
    case "finding.remove":
      return <Row label="Bulgu">{label(step.input.findingId, "Bulgu")}</Row>
    case "plan.create":
      return (
        <>
          {who}
          <Row label="Plan adı">{step.input.name}</Row>
          {doctor ? <Row label="Hekim">{doctor}</Row> : null}
        </>
      )
    case "plan.update": {
      const i = step.input
      return (
        <>
          <Row label="Plan">{label(i.planId, "Tedavi planı")}</Row>
          {i.name ? <Row label="Yeni ad">{i.name}</Row> : null}
          {i.status ? <Row label="Durum">{PLAN_STATUS_LABELS[i.status]}</Row> : null}
          {i.doctorId !== undefined ? <Row label="Hekim">{doctor ?? "yok"}</Row> : null}
        </>
      )
    }
    case "item.add": {
      const i = step.input
      return (
        <>
          {who}
          {i.planId ? <Row label="Plan">{label(i.planId, "Tedavi planı")}</Row> : null}
          <Row label="Tedavi">
            {i.catalogId ? label(i.catalogId, i.name ?? "Katalogdan") : i.name}
          </Row>
          {i.teeth?.length ? (
            <Row label="Diş">
              {i.teeth.join(", ")}
              {i.surfaces?.length
                ? ` · ${i.surfaces.map((s) => SURFACE_LABELS[s]).join(", ")}`
                : ""}
            </Row>
          ) : i.jaw ? (
            <Row label="Çene">{i.jaw === "upper" ? "Üst" : "Alt"}</Row>
          ) : null}
          <Row label="Fiyat">{i.price !== undefined ? lira(i.price) : "Katalog fiyatı"}</Row>
          {i.done ? <Row label="Durum">Bugün yapıldı</Row> : null}
        </>
      )
    }
    case "item.update": {
      const i = step.input
      return (
        <>
          <Row label="Satır">{label(i.itemId, "Tedavi")}</Row>
          {i.status ? <Row label="Durum">{ITEM_STATUS_LABELS[i.status]}</Row> : null}
          {i.price !== undefined ? <Row label="Fiyat">{lira(i.price)}</Row> : null}
          {i.discount !== undefined ? <Row label="İndirim">{lira(i.discount)}</Row> : null}
        </>
      )
    }
    case "plan.discount": {
      const i = step.input
      return (
        <>
          <Row label="Plan">{label(i.planId, "Tedavi planı")}</Row>
          <Row label="İndirim">{i.type === "percent" ? `%${i.value}` : lira(i.value)}</Row>
        </>
      )
    }
    case "anamnesis.update": {
      const i = step.input
      const flags = (Object.keys(HABIT_LABELS) as (keyof typeof HABIT_LABELS)[]).filter(
        (k) => i[k] !== undefined,
      )
      return (
        <>
          {who}
          {i.addConditions?.length ? (
            <Row label="Ekle">{i.addConditions.map((c) => CONDITION_LABELS[c]).join(", ")}</Row>
          ) : null}
          {i.removeConditions?.length ? (
            <Row label="Çıkar">{i.removeConditions.map((c) => CONDITION_LABELS[c]).join(", ")}</Row>
          ) : null}
          {i.addAllergies?.length ? (
            <Row label="Alerji ekle">{i.addAllergies.map((c) => ALLERGY_LABELS[c]).join(", ")}</Row>
          ) : null}
          {i.removeAllergies?.length ? (
            <Row label="Alerji çıkar">
              {i.removeAllergies.map((c) => ALLERGY_LABELS[c]).join(", ")}
            </Row>
          ) : null}
          {flags.map((k) => (
            <Row key={k} label={i[k] ? "Evet" : "Hayır"}>
              {HABIT_LABELS[k]}
            </Row>
          ))}
          {i.medications ? <Row label="İlaçlar">{i.medications}</Row> : null}
          {i.otherConditions ? <Row label="Diğer">{i.otherConditions}</Row> : null}
          {i.otherAllergies ? <Row label="Diğer alerji">{i.otherAllergies}</Row> : null}
          {i.surgeries ? <Row label="Ameliyat">{i.surgeries}</Row> : null}
          {i.notes ? <Row label="Not">{i.notes}</Row> : null}
        </>
      )
    }
    case "payment.create": {
      const i = step.input
      return (
        <>
          {who}
          <Row label="Tutar">{lira(i.amount)}</Row>
          <Row label="Yöntem">{METHOD_LABELS[i.method]}</Row>
          <Row label="Tarih">Bugün</Row>
          {i.notes ? <Row label="Not">{i.notes}</Row> : null}
        </>
      )
    }
    case "payment.cancel":
      return (
        <>
          <Row label="Tahsilat">{label(step.input.paymentId, "Tahsilat")}</Row>
          <Row label="Neden">{step.input.reason}</Row>
        </>
      )
    case "installmentPlan.create": {
      const i = step.input
      return (
        <>
          {who}
          <Row label="Toplam">{lira(i.total)}</Row>
          <Row label="Taksit">
            {i.count} × {lira(i.total / i.count)},{" "}
            {i.intervalMonths === 1 ? "her ay" : `${i.intervalMonths} ayda bir`}
          </Row>
          <Row label="İlk vade">{formatDate(i.firstDueDate)}</Row>
        </>
      )
    }
    case "installmentPlan.cancel":
      return <Row label="Plan">Hastanın aktif taksit planı</Row>
    case "expense.create": {
      const i = step.input
      return (
        <>
          <Row label="Kategori">{CATEGORY_LABELS[i.category]}</Row>
          <Row label="Tutar">{lira(i.amount)}</Row>
          <Row label="Yöntem">{METHOD_LABELS[i.method]}</Row>
          <Row label="Tarih">{formatDate(i.spentOn)}</Row>
          {i.description ? <Row label="Açıklama">{i.description}</Row> : null}
        </>
      )
    }
    case "stock.move": {
      const i = step.input
      return (
        <>
          <Row label="Malzeme">{i.itemName}</Row>
          <Row label={i.kind === "count" ? "Sayılan" : i.kind === "in" ? "Giriş" : "Çıkış"}>
            {i.quantity.toLocaleString("tr-TR")}
          </Row>
          {i.unitCost ? <Row label="Birim fiyat">{lira(i.unitCost)}</Row> : null}
          {i.note ? <Row label="Not">{i.note}</Row> : null}
        </>
      )
    }
    case "notification.mark": {
      const i = step.input
      return (
        <Row label={`${i.keys.length} bildirim`}>
          {i.action === "read"
            ? "Okundu"
            : i.action === "unread"
              ? "Okunmadı"
              : `Ertele: ${i.until ? dayLabel(i.until) : "?"}`}
        </Row>
      )
    }
  }
}

type AppointmentUpdate = Extract<AssistantActionStep, { action: "appointment.update" }>
type AppointmentView = {
  id: string
  startsAt: string
  endsAt: string
  unitId: string
  doctorName: string | null
  title: string | null
  patient: { firstName: string; lastName: string }
}

/** Before → after of a moved appointment (the "before" is fetched once, when the card shows). */
function AppointmentChange({
  step,
  unit,
  doctor,
}: {
  step: AppointmentUpdate
  unit: string | null
  doctor: string | null
}) {
  const i = step.input
  const q = useQuery({
    queryKey: ["assistant-appointment", step.input.appointmentId],
    queryFn: () => api.get<AppointmentView>(`/appointments/${i.appointmentId}`),
    staleTime: Infinity,
  })
  const a = q.data
  const minutes = a ? (Date.parse(a.endsAt) - Date.parse(a.startsAt)) / 60_000 : 0
  const day = i.date ?? (a ? ymd(a.startsAt) : undefined)
  const time = i.time ?? (a ? timeOf(a.startsAt) : undefined)
  const moved = i.date || i.time || i.durationMinutes
  return (
    <>
      <Row label="Hasta">{a ? patientName(a.patient) : "…"}</Row>
      <Row label="Önce">
        {a ? `${dayLabel(ymd(a.startsAt))}, ${timeOf(a.startsAt)}–${timeOf(a.endsAt)}` : "…"}
      </Row>
      {moved && day && time ? (
        <Row label="Sonra">
          <span className="font-medium">
            {dayLabel(day)}, {time}–{endOf(time, i.durationMinutes ?? minutes)}
          </span>
        </Row>
      ) : null}
      {i.unitId ? <Row label="Ünit">{unit}</Row> : null}
      {i.doctorId !== undefined ? <Row label="Hekim">{doctor ?? "yok"}</Row> : null}
      {i.title !== undefined ? <Row label="İşlem">{i.title ?? "silinecek"}</Row> : null}
    </>
  )
}
