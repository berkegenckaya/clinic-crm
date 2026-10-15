"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  AlertCircle,
  ArrowRight,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  CircleDashed,
  ClipboardList,
  CreditCard,
  Hourglass,
  Mail,
  Phone,
  PieChart,
  Search,
  UserRound,
  UserX,
  Wallet,
  XCircle,
} from "lucide-react"
import { useEffect, useState } from "react"
import Link from "next/link"
import type { LucideIcon } from "lucide-react"
import type {
  AssistantAccount,
  AssistantAppointments,
  AssistantCreateAppointmentInput,
  AssistantFreeSlots,
  AssistantRecordPaymentInput,
  AssistantDebtors,
  AssistantFinanceSummary,
  AssistantInstallments,
  AssistantPatientCard,
  AssistantPatients,
  AssistantTreatments,
  AssistantWaitingTreatments,
} from "@clinic/contracts"
import { ListPager, usePages } from "@/components/list-pager"
import { receiptUrl } from "@/components/finance/payment-dialogs"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { assistantError, type AssistantPart } from "@/lib/assistant"
import type { Member, Patient, Unit } from "@/lib/types"
import { toast } from "sonner"
import { errorMessage } from "@/lib/errors"
import { PatientButtons, RowActions, useChatActions } from "./chat-actions"
import { STATUS_LABELS, timeOf } from "@/lib/calendar"
import { formatMoney, ITEM_STATUS_LABELS, PLAN_STATUS_LABELS } from "@/lib/clinical"
import {
  daysSince,
  INSTALLMENT_LABELS,
  INSTALLMENT_STYLES,
  METHOD_LABELS,
  patientName,
} from "@/lib/finance"
import { formatDate, formatPhone } from "@/lib/format"
import { cn } from "@/lib/utils"

const PAGE = 5

const shortDay = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" })
const dayLabel = (day: string) => shortDay.format(new Date(`${day}T12:00:00`))

const TOOL_META: Record<string, { icon: LucideIcon; loading: string }> = {
  findPatients: { icon: Search, loading: "Hasta aranıyor" },
  showPatient: { icon: UserRound, loading: "Hasta kartı getiriliyor" },
  listAppointments: { icon: CalendarDays, loading: "Randevular getiriliyor" },
  listDebtors: { icon: Wallet, loading: "Borçlular getiriliyor" },
  patientTreatments: { icon: ClipboardList, loading: "Tedaviler getiriliyor" },
  patientAccount: { icon: CreditCard, loading: "Hesap getiriliyor" },
  listInstallments: { icon: Hourglass, loading: "Taksitler getiriliyor" },
  financeSummary: { icon: PieChart, loading: "Finans özeti hazırlanıyor" },
  waitingTreatments: { icon: ClipboardList, loading: "Bekleyen tedaviler getiriliyor" },
  findFreeSlots: { icon: CalendarClock, loading: "Boş saatler aranıyor" },
  createAppointment: { icon: CalendarCheck, loading: "Randevu hazırlanıyor" },
  recordPayment: { icon: Wallet, loading: "Tahsilat hazırlanıyor" },
}

/** Renders one tool call of an assistant message: loading, error or its result card. */
export function ToolPart({ part }: { part: AssistantPart }) {
  if (!part.type.startsWith("tool-") || !("state" in part)) return null
  const name = part.type.slice(5)
  const meta = TOOL_META[name]
  if (!meta) return null
  if (part.type === "tool-createAppointment" || part.type === "tool-recordPayment")
    return <WritePart part={part} />

  if (part.state === "output-error")
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <AlertCircle className="size-4" /> Veri alınamadı.
      </p>
    )
  if (part.state !== "output-available")
    return (
      <div className="grid gap-2 rounded-lg border p-3">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <meta.icon className="size-4 animate-pulse" /> {meta.loading}…
        </p>
        <Skeleton className="h-10" />
      </div>
    )

  switch (part.type) {
    case "tool-findPatients":
      return <PatientsCard data={part.output} />
    case "tool-showPatient":
      return <PatientCard data={part.output} />
    case "tool-listAppointments":
      return <AppointmentsCard data={part.output} />
    case "tool-listDebtors":
      return <DebtorsCard data={part.output} />
    case "tool-patientTreatments":
      return <TreatmentsCard data={part.output} />
    case "tool-patientAccount":
      return <AccountCard data={part.output} />
    case "tool-listInstallments":
      return <InstallmentsCard data={part.output} />
    case "tool-financeSummary":
      return <FinanceCard data={part.output} />
    case "tool-waitingTreatments":
      return <WaitingCard data={part.output} />
    case "tool-findFreeSlots":
      return <FreeSlotsCard data={part.output} />
    default:
      return null
  }
}

function Frame({
  icon: Icon,
  title,
  href,
  linkLabel,
  children,
}: {
  icon: LucideIcon
  title: React.ReactNode
  href?: string
  linkLabel?: string
  children: React.ReactNode
}) {
  return (
    <div className="grid gap-2 rounded-lg border bg-card p-3 text-card-foreground">
      <div className="flex items-center gap-2">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">{title}</span>
        {href ? (
          <Link
            href={href}
            className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            {linkLabel ?? "Aç"} <ArrowRight className="size-3" />
          </Link>
        ) : null}
      </div>
      {children}
    </div>
  )
}

function Rows<T>({
  items,
  empty,
  render,
}: {
  items: T[]
  empty: string
  render: (item: T) => React.ReactNode
}) {
  const pages = usePages(items, PAGE)
  if (!items.length) return <p className="text-sm text-muted-foreground">{empty}</p>
  return (
    <div>
      <ul className="divide-y">{pages.rows.map(render)}</ul>
      <ListPager {...pages} />
    </div>
  )
}

function PatientLink({
  patient,
  tab,
  className,
}: {
  patient: { id: string; firstName: string; lastName: string }
  tab?: string
  className?: string
}) {
  return (
    <Link
      href={`/patients/${patient.id}${tab ? `?tab=${tab}` : ""}`}
      className={cn("truncate font-medium hover:underline", className)}
    >
      {patientName(patient)}
    </Link>
  )
}

function PatientsCard({ data }: { data: AssistantPatients }) {
  return (
    <Frame icon={Search} title={`“${data.query}” için ${data.patients.length} hasta`}>
      <Rows
        items={data.patients}
        empty="Eşleşen hasta yok."
        render={(p) => (
          <li key={p.id} className="flex items-center gap-2 py-1.5 text-sm">
            <UserRound className="size-4 shrink-0 text-muted-foreground" />
            <PatientLink patient={p} />
            <span className="text-xs text-muted-foreground tabular-nums">#{p.fileNo}</span>
            <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">
              {formatPhone(p.phoneE164)}
            </span>
            <RowActions patient={p} phone={p.phoneE164} />
          </li>
        )}
      />
    </Frame>
  )
}

function PatientCard({ data: { patient: p } }: { data: AssistantPatientCard }) {
  return (
    <Frame
      icon={UserRound}
      title={`${patientName(p)} · #${p.fileNo}`}
      href={`/patients/${p.id}`}
      linkLabel="Hasta kartı"
    >
      <div className="grid gap-1.5 text-sm">
        <span className="flex items-center gap-2">
          <Phone className="size-4 text-muted-foreground" />
          {p.phoneE164 ? (
            <a href={`tel:${p.phoneE164}`} className="font-medium tabular-nums hover:underline">
              {formatPhone(p.phoneE164)}
            </a>
          ) : (
            <span className="text-muted-foreground">Telefon kayıtlı değil</span>
          )}
        </span>
        {p.email ? (
          <span className="flex items-center gap-2">
            <Mail className="size-4 text-muted-foreground" />
            <a href={`mailto:${p.email}`} className="truncate hover:underline">
              {p.email}
            </a>
          </span>
        ) : null}
        {p.birthDate ? (
          <span className="text-muted-foreground">Doğum tarihi: {formatDate(p.birthDate)}</span>
        ) : null}
      </div>
      <PatientButtons patient={p} />
    </Frame>
  )
}

function AppointmentsCard({ data }: { data: AssistantAppointments }) {
  const oneDay = data.from === data.to
  const range = oneDay ? dayLabel(data.from) : `${dayLabel(data.from)} – ${dayLabel(data.to)}`
  const title = data.patient
    ? `${patientName(data.patient)} · randevular`
    : `Randevular · ${range} (${data.appointments.length})`
  return (
    <Frame
      icon={CalendarDays}
      title={title}
      href={
        data.patient
          ? `/patients/${data.patient.id}?tab=appointments`
          : `/appointments?date=${data.from}${oneDay ? "" : "&view=week"}`
      }
      linkLabel={data.patient ? "Hasta kartı" : "Takvimde aç"}
    >
      <Rows
        items={data.appointments}
        empty="Bu aralıkta randevu yok."
        render={(a) => <AppointmentRow key={a.id} appointment={a} oneDay={oneDay} />}
      />
    </Frame>
  )
}

type AppointmentRowData = AssistantAppointments["appointments"][number]

/** One appointment; "Geldi / Gelmedi" updates it in place (same API as the calendar). */
function AppointmentRow({
  appointment,
  oneDay,
}: {
  appointment: AppointmentRowData
  oneDay: boolean
}) {
  const queryClient = useQueryClient()
  const canWrite = useCan("appointments.write")
  const [a, setA] = useState(appointment)
  const mark = async (status: "completed" | "no_show") => {
    try {
      const next = await api.patch<{ status: AppointmentRowData["status"]; version: number }>(
        `/appointments/${a.id}`,
        { status, version: a.version },
      )
      setA({ ...a, status: next.status, version: next.version })
      void queryClient.invalidateQueries({ queryKey: ["appointments"] })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }
  return (
    <li
      className={cn(
        "flex items-center gap-3 py-1.5 text-sm",
        a.status === "cancelled" && "text-muted-foreground line-through",
      )}
    >
      <span className="w-14 shrink-0 tabular-nums">
        {oneDay ? null : (
          <span className="block text-xs text-muted-foreground">
            {formatDate(a.startsAt).replace(/ \d{4}$/, "")}
          </span>
        )}
        {timeOf(a.startsAt)}
      </span>
      <span className="grid min-w-0 flex-1">
        <PatientLink patient={a.patient} />
        <span className="truncate text-xs text-muted-foreground">
          {[a.title, a.doctorName].filter(Boolean).join(" · ") || "—"}
        </span>
      </span>
      {a.status !== "scheduled" ? (
        <Badge variant="outline" className="shrink-0">
          {STATUS_LABELS[a.status]}
        </Badge>
      ) : null}
      <RowActions patient={a.patient} phone={a.patient.phoneE164}>
        {canWrite && a.status === "scheduled" ? (
          <>
            <DropdownMenuItem onSelect={() => void mark("completed")}>
              <Check /> Geldi
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void mark("no_show")}>
              <UserX /> Gelmedi
            </DropdownMenuItem>
          </>
        ) : null}
      </RowActions>
    </li>
  )
}

function DebtorsCard({ data }: { data: AssistantDebtors }) {
  return (
    <Frame
      icon={Wallet}
      title={`${data.debtors.length} borçlu · ${formatMoney(data.total)}`}
      href="/finance?tab=debtors"
      linkLabel="Borçlular"
    >
      <Rows
        items={data.debtors}
        empty="Borçlu hasta yok."
        render={(d) => (
          <li key={d.patient.id} className="flex items-center gap-2 py-1.5 text-sm">
            <span className="grid min-w-0 flex-1">
              <PatientLink patient={d.patient} tab="finance" />
              <span className="truncate text-xs text-muted-foreground">
                {d.lastPaymentAt
                  ? `Son ödeme ${daysSince(d.lastPaymentAt)} gün önce`
                  : "Hiç ödeme yok"}
              </span>
            </span>
            {d.overdue ? (
              <Badge variant="outline" className={INSTALLMENT_STYLES.overdue}>
                {d.overdue.count} taksit gecikti
              </Badge>
            ) : null}
            <span className="shrink-0 font-medium tabular-nums">{formatMoney(d.balance)}</span>
            <RowActions patient={d.patient} phone={d.patient.phoneE164} />
          </li>
        )}
      />
    </Frame>
  )
}

const ITEM_ICON = { planned: CircleDashed, done: CheckCircle2, cancelled: XCircle }

function TreatmentsCard({ data }: { data: AssistantTreatments }) {
  return (
    <Frame
      icon={ClipboardList}
      title={`${patientName(data.patient)} · tedaviler`}
      href={`/patients/${data.patient.id}?tab=treatment`}
      linkLabel="Tedavi sekmesi"
    >
      {data.plans.length ? (
        <div className="grid gap-3">
          {data.plans.map((plan) => (
            <div key={plan.id} className="grid gap-1">
              <div className="flex items-center gap-2 text-sm">
                <span className="truncate font-medium">{plan.name}</span>
                <Badge variant={plan.status === "approved" ? "default" : "outline"}>
                  {PLAN_STATUS_LABELS[plan.status]}
                </Badge>
                {plan.doctorName ? (
                  <span className="ml-auto truncate text-xs text-muted-foreground">
                    {plan.doctorName}
                  </span>
                ) : null}
              </div>
              <Rows
                items={plan.items}
                empty="Planda tedavi yok."
                render={(i) => {
                  const Icon = ITEM_ICON[i.status]
                  return (
                    <li
                      key={i.id}
                      className={cn(
                        "flex items-center gap-2 py-1 text-sm",
                        i.status === "cancelled" && "text-muted-foreground line-through",
                      )}
                    >
                      <Icon
                        className={cn(
                          "size-4 shrink-0",
                          i.status === "done" ? "text-chart-2" : "text-muted-foreground",
                        )}
                        aria-label={ITEM_STATUS_LABELS[i.status]}
                      />
                      <span className="min-w-0 flex-1 truncate">
                        {i.name}
                        {i.tooth ? (
                          <span className="text-muted-foreground">
                            {" "}
                            · {i.tooth}
                            {i.surfaces.join("")}
                          </span>
                        ) : null}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                        {i.status === "done" && i.doneAt
                          ? formatDate(i.doneAt)
                          : i.price
                            ? formatMoney(i.price - i.discount)
                            : ""}
                      </span>
                    </li>
                  )
                }}
              />
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Bu hastanın tedavi planı yok.</p>
      )}
    </Frame>
  )
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "bad" | "good" }) {
  return (
    <div className="grid gap-0.5 rounded-md bg-muted/50 px-2.5 py-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span
        className={cn(
          "font-medium tabular-nums",
          tone === "bad" && "text-destructive",
          tone === "good" && "text-chart-2",
        )}
      >
        {value}
      </span>
    </div>
  )
}

function AccountCard({ data }: { data: AssistantAccount }) {
  const owes = data.balance > 0
  return (
    <Frame
      icon={CreditCard}
      title={`${patientName(data.patient)} · hesap`}
      href={`/patients/${data.patient.id}?tab=finance`}
      linkLabel="Finans sekmesi"
    >
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Yapılan tedavi" value={formatMoney(data.charged)} />
        <Stat label="Ödenen" value={formatMoney(data.received - data.refunded)} />
        <Stat
          label={owes ? "Kalan borç" : data.balance < 0 ? "Avans" : "Bakiye"}
          value={formatMoney(Math.abs(data.balance))}
          tone={owes ? "bad" : data.balance < 0 ? "good" : undefined}
        />
        <Stat label="Planlanan (yapılmadı)" value={formatMoney(data.planned)} />
      </div>
      {data.nextInstallment ? (
        <p className="text-sm text-muted-foreground">
          Sıradaki taksit: {formatDate(data.nextInstallment.dueDate)} ·{" "}
          {formatMoney(data.nextInstallment.amount)}
        </p>
      ) : null}
    </Frame>
  )
}

const RANGE_TITLES: Record<AssistantInstallments["range"], string> = {
  overdue: "Geciken taksitler",
  today: "Bugün vadesi gelen taksitler",
  week: "7 gün içindeki taksitler",
  month: "30 gün içindeki taksitler",
  all: "Ödenmemiş taksitler",
}

function InstallmentsCard({ data }: { data: AssistantInstallments }) {
  return (
    <Frame
      icon={Hourglass}
      title={`${RANGE_TITLES[data.range]} (${data.installments.length})`}
      href="/finance?tab=installments"
      linkLabel="Taksitler"
    >
      <Rows
        items={data.installments}
        empty="Taksit yok."
        render={(i) => (
          <li key={i.id} className="flex items-center gap-2 py-1.5 text-sm">
            <span className="w-14 shrink-0 text-xs text-muted-foreground tabular-nums">
              {dayLabel(i.dueDate)}
            </span>
            <span className="grid min-w-0 flex-1">
              <PatientLink patient={i.patient} tab="finance" />
              <span className="text-xs text-muted-foreground">{i.seq}. taksit</span>
            </span>
            {i.status !== "due" ? (
              <Badge variant="outline" className={INSTALLMENT_STYLES[i.status]}>
                {INSTALLMENT_LABELS[i.status]}
              </Badge>
            ) : null}
            <span className="shrink-0 font-medium tabular-nums">
              {formatMoney(i.amount - i.paid)}
            </span>
            <RowActions patient={i.patient} phone={i.patient.phoneE164} />
          </li>
        )}
      />
    </Frame>
  )
}

function FinanceCard({ data }: { data: AssistantFinanceSummary }) {
  const range =
    data.from === data.to ? dayLabel(data.from) : `${dayLabel(data.from)} – ${dayLabel(data.to)}`
  return (
    <Frame icon={PieChart} title={`Finans özeti · ${range}`} href="/finance" linkLabel="Finans">
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Net tahsilat" value={formatMoney(data.net)} tone="good" />
        <Stat label="Gider" value={formatMoney(data.expenses)} />
        <Stat label={`Yapılan tedavi (${data.doneCount})`} value={formatMoney(data.charged)} />
        <Stat label="İade" value={formatMoney(data.refunded)} />
      </div>
      <p className="text-sm text-muted-foreground">
        Toplam alacak: {formatMoney(data.receivable)} · {data.debtorCount} borçlu hasta
      </p>
    </Frame>
  )
}

function WaitingCard({ data }: { data: AssistantWaitingTreatments }) {
  return (
    <Frame
      icon={ClipboardList}
      title={`Bekleyen tedaviler · ${data.patients.length} hasta, ${data.total} kalem`}
      href="/treatments"
      linkLabel="Tedaviler"
    >
      <Rows
        items={data.patients}
        empty="Bekleyen tedavi yok."
        render={(w) => (
          <li key={w.patient.id} className="flex items-center gap-2 py-1.5 text-sm">
            <span className="grid min-w-0 flex-1">
              <PatientLink patient={w.patient} tab="treatment" />
              <span className="text-xs text-muted-foreground">
                {w.count} tedavi · {daysSince(w.oldestAt)} gündür bekliyor
              </span>
            </span>
            <span className="shrink-0 font-medium tabular-nums">{formatMoney(w.total)}</span>
            <RowActions patient={w.patient} />
          </li>
        )}
      />
    </Frame>
  )
}

function FreeSlotsCard({ data }: { data: AssistantFreeSlots }) {
  const { ask, busy } = useChatActions()
  const [open, setOpen] = useState<string | null>(null)
  const title = `Boş saatler · ${dayLabel(data.date)} · ${data.durationMinutes} dk${data.doctor ? ` · ${data.doctor.name}` : ""}`
  return (
    <Frame
      icon={CalendarClock}
      title={title}
      href={`/appointments?date=${data.date}`}
      linkLabel="Takvimde aç"
    >
      {data.units.length ? (
        <div className="grid gap-3">
          {data.units.map((u) => {
            const all = open === u.unitId
            const shown = all ? u.slots : u.slots.slice(0, 12)
            return (
              <div key={u.unitId} className="grid gap-1.5">
                <span className="text-xs text-muted-foreground">
                  {u.unitName} · {u.branchName}
                </span>
                {u.slots.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {shown.map((t) => (
                      <Button
                        key={t}
                        size="sm"
                        variant="outline"
                        className="h-7 px-2 tabular-nums"
                        disabled={busy}
                        onClick={() => ask(`${u.unitName}, saat ${t} olsun.`)}
                      >
                        {t}
                      </Button>
                    ))}
                    {u.slots.length > shown.length ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2"
                        onClick={() => setOpen(u.unitId)}
                      >
                        +{u.slots.length - shown.length}
                      </Button>
                    ) : null}
                  </div>
                ) : (
                  <span className="text-sm text-muted-foreground">Boş saat yok.</span>
                )}
              </div>
            )
          })}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Aktif ünit yok.</p>
      )}
    </Frame>
  )
}

type WriteToolPart = Extract<
  AssistantPart,
  { type: "tool-createAppointment" } | { type: "tool-recordPayment" }
>

const longDayFmt = new Intl.DateTimeFormat("tr-TR", {
  day: "numeric",
  month: "long",
  weekday: "long",
})

/**
 * A write tool call: confirmation card while it waits for the member, then
 * the result. Nothing is saved until "Onayla" (K-026).
 */
function WritePart({ part }: { part: WriteToolPart }) {
  const { respond, busy } = useChatActions()
  const queryClient = useQueryClient()
  const isAppointment = part.type === "tool-createAppointment"
  const done = part.state === "output-available"

  useEffect(() => {
    if (!done) return
    void queryClient.invalidateQueries({ queryKey: [isAppointment ? "appointments" : "finance"] })
  }, [done, isAppointment, queryClient])

  if (part.state === "input-streaming" || !part.input)
    return (
      <div className="grid gap-2 rounded-lg border p-3">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner /> {isAppointment ? "Randevu hazırlanıyor" : "Tahsilat hazırlanıyor"}…
        </p>
      </div>
    )

  if (part.state === "output-denied")
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <XCircle className="size-4" /> {isAppointment ? "Randevu" : "Tahsilat"} kaydedilmedi
        (vazgeçildi).
      </p>
    )

  if (part.state === "output-error")
    return (
      <p className="flex items-center gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
        <AlertCircle className="size-4 shrink-0" /> {assistantError(new Error(part.errorText))}
      </p>
    )

  if (part.type === "tool-createAppointment" && part.state === "output-available") {
    const o = part.output
    return (
      <Frame
        icon={CalendarCheck}
        title={`Randevu oluşturuldu · ${patientName(o.patient)}`}
        href={`/appointments?date=${o.startsAt.slice(0, 10)}`}
        linkLabel="Takvimde aç"
      >
        <p className="text-sm">
          {longDayFmt.format(new Date(o.startsAt))}, {timeOf(o.startsAt)}–{timeOf(o.endsAt)}
          {o.title ? ` · ${o.title}` : ""}
          {o.doctorName ? ` · ${o.doctorName}` : ""}
        </p>
      </Frame>
    )
  }

  if (part.type === "tool-recordPayment" && part.state === "output-available") {
    const o = part.output
    return (
      <Frame
        icon={CheckCircle2}
        title={`Tahsilat kaydedildi · ${patientName(o.patient)}`}
        href={receiptUrl({ patientId: o.patient.id, id: o.id })}
        linkLabel="Makbuzu yazdır"
      >
        <p className="text-sm">
          {formatMoney(o.amount)} · {METHOD_LABELS[o.method]} · Makbuz #{o.receiptNo}
        </p>
      </Frame>
    )
  }

  // Waiting for the member (approval-requested) or saving (approval-responded).
  const waiting = part.state === "approval-requested"
  return (
    <div className="grid gap-3 rounded-lg border border-primary/40 bg-primary/5 p-3">
      <p className="flex items-center gap-2 text-sm font-medium">
        {isAppointment ? <CalendarCheck className="size-4" /> : <Wallet className="size-4" />}
        {isAppointment ? "Bu randevu oluşturulsun mu?" : "Bu tahsilat kaydedilsin mi?"}
      </p>
      {part.type === "tool-createAppointment" ? (
        <AppointmentSummary input={part.input as AssistantCreateAppointmentInput} />
      ) : (
        <PaymentSummary input={part.input as AssistantRecordPaymentInput} />
      )}
      {waiting && part.approval ? (
        <div className="flex gap-2">
          <Button size="sm" disabled={busy} onClick={() => respond(part.approval!.id, true)}>
            <Check /> Onayla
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
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner /> Kaydediliyor…
        </p>
      )}
    </div>
  )
}

function usePatientName(id: string) {
  const q = useQuery({
    queryKey: ["assistant-patient", id],
    queryFn: () => api.get<Patient>(`/patients/${id}`),
    staleTime: 5 * 60_000,
  })
  return q.data ? patientName(q.data) : "…"
}

function SummaryRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 text-sm">
      <span className="w-16 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 font-medium">{children}</span>
    </div>
  )
}

function AppointmentSummary({ input }: { input: AssistantCreateAppointmentInput }) {
  const name = usePatientName(input.patientId)
  const units = useQuery({ queryKey: ["units"], queryFn: () => api.get<Unit[]>("/units") })
  const members = useQuery({ queryKey: ["members"], queryFn: () => api.get<Member[]>("/members") })
  const [h, m] = input.time.split(":").map(Number) as [number, number]
  const end = h * 60 + m + input.durationMinutes
  const endTime = `${String(Math.floor(end / 60) % 24).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`
  return (
    <div className="grid gap-1">
      <SummaryRow label="Hasta">{name}</SummaryRow>
      <SummaryRow label="Zaman">
        {longDayFmt.format(new Date(`${input.date}T12:00:00`))}, {input.time}–{endTime}
      </SummaryRow>
      <SummaryRow label="Ünit">
        {units.data?.find((u) => u.id === input.unitId)?.name ?? "…"}
      </SummaryRow>
      {input.doctorId ? (
        <SummaryRow label="Hekim">
          {members.data?.find((d) => d.id === input.doctorId)?.fullName ?? "…"}
        </SummaryRow>
      ) : null}
      {input.title ? <SummaryRow label="İşlem">{input.title}</SummaryRow> : null}
    </div>
  )
}

function PaymentSummary({ input }: { input: AssistantRecordPaymentInput }) {
  const name = usePatientName(input.patientId)
  return (
    <div className="grid gap-1">
      <SummaryRow label="Hasta">{name}</SummaryRow>
      <SummaryRow label="Tutar">{formatMoney(Math.round(input.amount * 100))}</SummaryRow>
      <SummaryRow label="Yöntem">{METHOD_LABELS[input.method]}</SummaryRow>
      <SummaryRow label="Tarih">Bugün</SummaryRow>
      {input.notes ? <SummaryRow label="Not">{input.notes}</SummaryRow> : null}
    </div>
  )
}
