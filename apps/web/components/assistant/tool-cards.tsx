"use client"

import { useQueryClient } from "@tanstack/react-query"
import {
  AlertCircle,
  ArrowRight,
  Bell,
  BarChart3,
  BookOpen,
  Package,
  Building2,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  CircleDashed,
  ClipboardList,
  CreditCard,
  HeartPulse,
  Hourglass,
  ExternalLink,
  Mail,
  Phone,
  PieChart,
  Printer,
  Receipt,
  Search,
  Stethoscope,
  UserRound,
  UserX,
  Wallet,
  XCircle,
} from "lucide-react"
import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import type { LucideIcon } from "lucide-react"
import type {
  AssistantAccount,
  AssistantAnamnesis,
  AssistantAppointments,
  AssistantCatalog,
  AssistantChart,
  AssistantFreeSlots,
  AssistantNotifications,
  AssistantPayments,
  AssistantDebtors,
  AssistantFinanceSummary,
  AssistantInstallments,
  AssistantPatientCard,
  AssistantPatients,
  AssistantTreatments,
  AssistantWaitingTreatments,
  AssistantReport,
  AssistantStock,
} from "@clinic/contracts"
import { ListPager, usePages } from "@/components/list-pager"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropdownMenuItem } from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import type { AssistantPart } from "@/lib/assistant"
import { toast } from "sonner"
import { errorMessage } from "@/lib/errors"
import { ALLERGY_LABELS, CONDITION_LABELS, HABIT_LABELS, type AnamnesisFlag } from "@/lib/anamnesis"
import { ActionPlanPart } from "./action-plan"
import { PatientButtons, RowActions, useChatActions } from "./chat-actions"
import { STATUS_LABELS, timeOf } from "@/lib/calendar"
import { FINDING_LABELS, formatMoney, ITEM_STATUS_LABELS, PLAN_STATUS_LABELS } from "@/lib/clinical"
import {
  daysSince,
  INSTALLMENT_LABELS,
  INSTALLMENT_STYLES,
  METHOD_LABELS,
  patientName,
} from "@/lib/finance"
import { formatDate, formatNumber, formatPhone, SOURCE_LABELS } from "@/lib/format"
import { bucketLabel, percent, percentText, REPORT_TABS, WEEKDAYS } from "@/lib/reports"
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
  clinicReport: { icon: BarChart3, loading: "Rapor hazırlanıyor" },
  listStock: { icon: Package, loading: "Stok getiriliyor" },
  waitingTreatments: { icon: ClipboardList, loading: "Bekleyen tedaviler getiriliyor" },
  findFreeSlots: { icon: CalendarClock, loading: "Boş saatler aranıyor" },
  patientAnamnesis: { icon: HeartPulse, loading: "Anamnez getiriliyor" },
  patientChart: { icon: Stethoscope, loading: "Diş şeması getiriliyor" },
  listPayments: { icon: Receipt, loading: "Tahsilatlar getiriliyor" },
  listNotifications: { icon: Bell, loading: "Bildirimler getiriliyor" },
  clinicResources: { icon: Building2, loading: "Klinik bilgileri getiriliyor" },
  searchCatalog: { icon: BookOpen, loading: "Katalogda aranıyor" },
  openPage: { icon: ExternalLink, loading: "Sayfa açılıyor" },
  runActions: { icon: CalendarCheck, loading: "İşlemler hazırlanıyor" },
}

/** Renders one tool call of an assistant message: loading, error or its result card. */
export function ToolPart({ part }: { part: AssistantPart }) {
  if (!part.type.startsWith("tool-") || !("state" in part)) return null
  const name = part.type.slice(5)
  const meta = TOOL_META[name]
  if (!meta) return null
  if (part.type === "tool-runActions") return <ActionPlanPart part={part} />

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
    case "tool-clinicReport":
      return <ReportCard data={part.output} />
    case "tool-listStock":
      return <StockCard data={part.output} />
    case "tool-waitingTreatments":
      return <WaitingCard data={part.output} />
    case "tool-findFreeSlots":
      return <FreeSlotsCard data={part.output} />
    case "tool-patientAnamnesis":
      return <AnamnesisCard data={part.output} />
    case "tool-patientChart":
      return <ChartCard data={part.output} />
    case "tool-listPayments":
      return <PaymentsCard data={part.output} />
    case "tool-listNotifications":
      return <NotificationsCard data={part.output} />
    case "tool-searchCatalog":
      return <CatalogCard data={part.output} />
    case "tool-openPage":
      return <OpenPageCard id={part.toolCallId} data={part.output} />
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
          : `/appointments?date=${data.from}${oneDay ? "&view=day" : ""}`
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
        {canWrite && (a.status === "scheduled" || a.status === "arrived") ? (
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

function StockCard({ data }: { data: AssistantStock }) {
  return (
    <Frame
      icon={Package}
      title={`Stok · ${data.total} malzeme${data.lowCount ? `, ${data.lowCount} kritik` : ""}`}
      href={data.lowCount ? "/inventory?filter=low" : "/inventory"}
      linkLabel="Stok"
    >
      <Rows
        items={data.items}
        empty="Malzeme bulunamadı."
        render={(i) => (
          <li key={i.id} className="flex items-center gap-2 py-1.5 text-sm">
            <span className="min-w-0 flex-1 truncate">{i.name}</span>
            <span className={cn("shrink-0 tabular-nums", i.low && "font-medium text-destructive")}>
              {i.stock.toLocaleString("tr-TR")} {i.unit}
            </span>
          </li>
        )}
      />
    </Frame>
  )
}

/** A compact view of one report; the full one is on /reports (K-030). */
function ReportCard({ data }: { data: AssistantReport }) {
  const range =
    data.from === data.to ? dayLabel(data.from) : `${dayLabel(data.from)} – ${dayLabel(data.to)}`
  const list = (rows: { label: string; value: string }[], empty = "Kayıt yok.") =>
    rows.length ? (
      <ul className="grid gap-1 text-sm">
        {rows.map((r, i) => (
          <li key={`${r.label}-${i}`} className="flex justify-between gap-2">
            <span className="min-w-0 truncate">{r.label}</span>
            <span className="shrink-0 tabular-nums">{r.value}</span>
          </li>
        ))}
      </ul>
    ) : (
      <p className="text-sm text-muted-foreground">{empty}</p>
    )
  const body = (() => {
    switch (data.kind) {
      case "overview": {
        const c = data.data.current
        return (
          <>
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Ciro" value={formatMoney(c.charged)} />
              <Stat label="Tahsilat" value={formatMoney(c.collected)} tone="good" />
              <Stat label="Gider" value={formatMoney(c.expenses)} />
              <Stat label="Yeni hasta" value={formatNumber(c.newPatients)} />
            </div>
            <p className="text-sm text-muted-foreground">
              {c.appointments} randevu · {c.noShow} gelmedi · teklif kabulü{" "}
              {percentText(percent(c.acceptedCount, c.proposedCount))}
            </p>
          </>
        )
      }
      case "doctors":
        return list(
          data.data.map((d) => ({
            label: `${d.fullName} · ${d.doneCount} tedavi`,
            value: formatMoney(d.charged),
          })),
        )
      case "treatments":
        return list(
          data.data.top.slice(0, 8).map((t) => ({
            label: `${t.name} × ${t.count}`,
            value: formatMoney(t.charged),
          })),
          "Bu dönemde yapılan tedavi yok.",
        )
      case "appointments":
        return list(
          [...data.data.heatmap]
            .sort((a, b) => b.count - a.count)
            .slice(0, 5)
            .map((h) => ({
              label: `${WEEKDAYS[h.weekday - 1]} ${String(h.hour).padStart(2, "0")}:00`,
              value: `${h.count} randevu`,
            })),
          "Bu dönemde randevu yok.",
        )
      case "patients":
        return list(
          data.data.bySource.map((s) => ({
            label: s.source ? (SOURCE_LABELS[s.source] ?? s.source) : "Belirtilmemiş",
            value: `${s.count} hasta`,
          })),
          "Bu dönemde yeni hasta yok.",
        )
    }
  })()
  return (
    <Frame
      icon={BarChart3}
      title={`${REPORT_TABS[data.kind]} raporu · ${range}`}
      href={`/reports?tab=${data.kind}`}
      linkLabel="Raporlar"
    >
      {body}
      {data.kind === "overview" && data.data.series.length > 1 ? (
        <p className="text-xs text-muted-foreground">
          En yüksek ciro:{" "}
          {bucketLabel(data.data.series.reduce((a, b) => (b.charged > a.charged ? b : a)).key)}
        </p>
      ) : null}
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
      href={`/appointments?view=day&date=${data.date}`}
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

function AnamnesisCard({ data }: { data: AssistantAnamnesis }) {
  const flags = (Object.keys(HABIT_LABELS) as AnamnesisFlag[]).filter((k) => data.flags[k])
  const tags = [
    ...data.conditions.map((c) => CONDITION_LABELS[c as keyof typeof CONDITION_LABELS] ?? c),
    ...flags.map((k) => HABIT_LABELS[k]),
  ]
  return (
    <Frame
      icon={HeartPulse}
      title={`${patientName(data.patient)} · anamnez`}
      href={`/patients/${data.patient.id}?tab=anamnesis`}
      linkLabel="Anamnez"
    >
      {!data.recordedAt ? (
        <p className="text-sm text-muted-foreground">Anamnez henüz doldurulmamış.</p>
      ) : (
        <div className="grid gap-1.5 text-sm">
          {data.allergies.length || data.otherAllergies ? (
            <p className="font-medium text-destructive">
              Alerji:{" "}
              {[
                ...data.allergies.map((a) => ALLERGY_LABELS[a as keyof typeof ALLERGY_LABELS] ?? a),
                data.otherAllergies,
              ]
                .filter(Boolean)
                .join(", ")}
            </p>
          ) : (
            <p className="text-muted-foreground">Bilinen alerji yok.</p>
          )}
          {tags.length ? (
            <div className="flex flex-wrap gap-1">
              {tags.map((t) => (
                <Badge key={t} variant="outline">
                  {t}
                </Badge>
              ))}
            </div>
          ) : null}
          {data.otherConditions ? <p>Diğer: {data.otherConditions}</p> : null}
          {data.medications ? <p>İlaçlar: {data.medications}</p> : null}
          <p className="text-xs text-muted-foreground">
            Son güncelleme: {formatDate(data.recordedAt)}
          </p>
        </div>
      )}
    </Frame>
  )
}

function ChartCard({ data }: { data: AssistantChart }) {
  return (
    <Frame
      icon={Stethoscope}
      title={`${patientName(data.patient)} · diş şeması (${data.findings.length})`}
      href={`/patients/${data.patient.id}?tab=treatment`}
      linkLabel="Tedavi"
    >
      <Rows
        items={data.findings}
        empty="Kayıtlı bulgu yok."
        render={(f) => (
          <li key={f.id} className="flex items-center gap-2 py-1.5 text-sm">
            <span className="w-8 shrink-0 font-medium tabular-nums">{f.tooth}</span>
            <span className="min-w-0 flex-1 truncate">
              {FINDING_LABELS[f.kind as keyof typeof FINDING_LABELS] ?? f.kind}
              {f.surfaces.length ? (
                <span className="text-muted-foreground"> · {f.surfaces.join("")}</span>
              ) : null}
            </span>
          </li>
        )}
      />
    </Frame>
  )
}

function PaymentsCard({ data }: { data: AssistantPayments }) {
  const total = data.payments.reduce((s, p) => s + (p.kind === "refund" ? -p.amount : p.amount), 0)
  const range =
    data.from === data.to ? dayLabel(data.from) : `${dayLabel(data.from)} – ${dayLabel(data.to)}`
  return (
    <Frame
      icon={Receipt}
      title={`Tahsilatlar · ${range} · ${formatMoney(total)}`}
      href="/finance?tab=payments"
      linkLabel="Tahsilatlar"
    >
      <Rows
        items={data.payments}
        empty="Bu dönemde tahsilat yok."
        render={(p) => (
          <li key={p.id} className="flex items-center gap-2 py-1.5 text-sm">
            <span className="w-14 shrink-0 text-xs text-muted-foreground tabular-nums">
              {dayLabel(p.paidAt.slice(0, 10))}
            </span>
            <PatientLink patient={p.patient} tab="finance" className="min-w-0 flex-1" />
            <span className="shrink-0 text-xs text-muted-foreground">
              {p.kind === "refund" ? "İade · " : ""}
              {METHOD_LABELS[p.method]}
            </span>
            <span className="shrink-0 font-medium tabular-nums">{formatMoney(p.amount)}</span>
          </li>
        )}
      />
    </Frame>
  )
}

const NOTIFICATION_TITLES: Record<string, string> = {
  installment_overdue: "Geciken taksit",
  installment_due: "Vadesi yaklaşan taksit",
  appointments_today: "Bugünkü randevular",
  appointments_tomorrow: "Yarınki randevular",
  appointment_no_show: "Gelmeyen hasta",
  treatment_waiting: "Bekleyen tedavi",
  stock_low: "Kritik stok",
}

function NotificationsCard({ data }: { data: AssistantNotifications }) {
  return (
    <Frame
      icon={Bell}
      title={`Bildirimler · ${data.unread} okunmamış`}
      href="/notifications"
      linkLabel="Bildirimler"
    >
      <Rows
        items={data.items}
        empty="Bildirim yok."
        render={(n) => (
          <li key={n.key} className="flex items-center gap-2 py-1.5 text-sm">
            <span
              className={cn(
                "size-2 shrink-0 rounded-full",
                n.state === "new" ? "bg-primary" : "bg-muted-foreground/30",
              )}
            />
            <span className="shrink-0">{NOTIFICATION_TITLES[n.kind] ?? n.kind}</span>
            {n.patient ? (
              <PatientLink patient={n.patient} className="min-w-0 text-muted-foreground" />
            ) : null}
            {n.state === "snoozed" ? (
              <Badge variant="outline" className="ml-auto">
                Ertelendi
              </Badge>
            ) : null}
          </li>
        )}
      />
    </Frame>
  )
}

function CatalogCard({ data }: { data: AssistantCatalog }) {
  return (
    <Frame icon={BookOpen} title={`Katalog: “${data.query}” (${data.items.length})`}>
      <Rows
        items={data.items}
        empty="Katalogda eşleşen tedavi yok."
        render={(c) => (
          <li key={c.id} className="flex items-center gap-2 py-1.5 text-sm">
            <span className="min-w-0 flex-1 truncate">{c.name}</span>
            <span className="shrink-0 text-xs text-muted-foreground">{c.category}</span>
            <span className="w-24 shrink-0 text-right tabular-nums">
              {c.price != null ? formatMoney(c.price) : "—"}
            </span>
          </li>
        )}
      />
    </Frame>
  )
}

const PRINT_TITLES: Record<string, string> = {
  plan: "Tedavi planı",
  history: "Tedavi geçmişi",
  file: "Hasta dosyası",
  statement: "Hesap ekstresi",
  receipt: "Makbuz",
}

/** Pages the assistant already opened in this tab (a re-render must not navigate again). */
const opened = new Set<string>()

/** openPage: goes to the page once; print documents get a button (pop-ups need a click). */
function OpenPageCard({
  id,
  data,
}: {
  id: string
  data: { href: string; print: boolean; doc: string | null }
}) {
  const router = useRouter()
  useEffect(() => {
    if (data.print || opened.has(id)) return
    opened.add(id)
    router.push(data.href)
  }, [id, data, router])
  if (data.print)
    return (
      <Button asChild size="sm" variant="outline" className="justify-self-start">
        <a href={data.href} target="_blank" rel="noopener">
          <Printer /> {PRINT_TITLES[data.doc ?? ""] ?? "Belge"} yazdır
        </a>
      </Button>
    )
  return (
    <p className="flex items-center gap-2 text-sm text-muted-foreground">
      <ExternalLink className="size-4" />
      <Link href={data.href} className="hover:underline">
        Sayfa açıldı
      </Link>
    </p>
  )
}
