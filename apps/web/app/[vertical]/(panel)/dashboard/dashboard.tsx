"use client"

import { useQuery } from "@tanstack/react-query"
import type { DueVaccinations, UnscheduledTreatmentPatient } from "@clinic/contracts"
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  ClipboardList,
  HandCoins,
  type LucideIcon,
  Syringe,
  TrendingDown,
  TrendingUp,
  UserPlus,
  Wallet,
} from "lucide-react"
import Link from "next/link"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { BriefingCard } from "@/components/assistant/briefing-card"
import { RemindersCard } from "@/components/notifications/reminders-card"
import { OpenAppointmentsCard } from "@/components/open-appointments-card"
import { PageHeader } from "@/components/page-header"
import { useVertical } from "@/components/vertical-provider"
import { DueVaccinesCard } from "@/components/vet/due-vaccines-card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { Skeleton } from "@/components/ui/skeleton"
import { useCan, useMe } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { addDays, instant, startOfDay, wallNow } from "@/lib/calendar"
import { formatMoney } from "@/lib/clinical"
import type { Debtor, Payment } from "@/lib/finance"
import {
  daysUntil,
  formatDate,
  formatMonth,
  formatNumber,
  formatPhone,
  initials,
} from "@/lib/format"
import type { Clinic, Member, Page, PatientListItem, PatientStats } from "@/lib/types"
import { cn } from "@/lib/utils"
import { patientLabel } from "@/lib/vet"

const chartConfig = {
  count: { label: "Yeni hasta", color: "var(--chart-1)" },
} satisfies ChartConfig

function greeting(): string {
  const h = new Date().getHours()
  if (h < 6) return "İyi geceler"
  if (h < 12) return "Günaydın"
  if (h < 18) return "İyi günler"
  return "İyi akşamlar"
}

function StatCard({
  title,
  value,
  icon: Icon,
  footer,
  href,
}: {
  title: string
  /** A number, or already formatted text (money). */
  value: number | string | undefined
  icon: LucideIcon
  footer?: React.ReactNode
  href?: string
}) {
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardDescription>{title}</CardDescription>
        <CardTitle className="text-xl font-semibold tabular-nums sm:text-3xl">
          {value === undefined ? (
            <Skeleton className="h-9 w-16" />
          ) : typeof value === "number" ? (
            formatNumber(value)
          ) : (
            value
          )}
        </CardTitle>
        <CardAction>
          <span className="hidden size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground sm:flex">
            <Icon className="size-4.5" />
          </span>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span>{footer}</span>
        {href ? (
          <Link
            href={href}
            className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
          >
            Görüntüle <ArrowRight className="size-3" />
          </Link>
        ) : null}
      </CardContent>
    </Card>
  )
}

function Trend({ current, previous }: { current: number; previous: number }) {
  if (previous === 0) return <>Son 30 gün: {formatNumber(current)} yeni</>
  const pct = Math.round(((current - previous) / previous) * 100)
  const up = pct >= 0
  const Icon = up ? TrendingUp : TrendingDown
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className={cn("size-3.5", up ? "text-chart-2" : "text-destructive")} />
      <span className={up ? "text-chart-2" : "text-destructive"}>
        %{Math.abs(pct)} {up ? "artış" : "düşüş"}
      </span>
      <span>önceki 30 güne göre</span>
    </span>
  )
}

export function Dashboard() {
  const { data: me } = useMe()
  const canPatients = useCan("patients.read")
  const canWritePatients = useCan("patients.write")

  const clinic = useQuery({ queryKey: ["clinic"], queryFn: () => api.get<Clinic>("/clinic") })
  const stats = useQuery({
    queryKey: ["patients", "stats"],
    queryFn: () => api.get<PatientStats>("/patients/stats"),
    enabled: canPatients,
  })
  const recent = useQuery({
    queryKey: ["patients", "list", "", 5],
    queryFn: () => api.get<Page<PatientListItem>>("/patients?limit=5"),
    enabled: canPatients,
  })
  const members = useQuery({ queryKey: ["members"], queryFn: () => api.get<Member[]>("/members") })
  const canAppointments = useCan("appointments.read")
  const canClinical = useCan("clinical.read")
  const canFinance = useCan("finance.read")
  const vet = useVertical() === "vet"
  const showVaccines = vet && canClinical

  // Daily work tiles (K-053): what needs doing today, by permission.
  const today = startOfDay(wallNow())
  const dayFrom = instant(today).toISOString()
  const dayTo = instant(addDays(today, 1)).toISOString()
  const payments = useQuery({
    queryKey: ["payments", "today", dayFrom],
    queryFn: () => api.get<Payment[]>(`/payments?from=${dayFrom}&to=${dayTo}`),
    enabled: canFinance,
  })
  const debtors = useQuery({
    queryKey: ["finance", "debtors"],
    queryFn: () => api.get<Debtor[]>("/finance/debtors"),
    enabled: canFinance,
  })
  // Same keys as the treatments page and the vaccine card: one request each.
  const unscheduled = useQuery({
    queryKey: ["appointments", "unscheduled-plans"],
    queryFn: () => api.get<UnscheduledTreatmentPatient[]>("/treatment-plans/unscheduled"),
    enabled: canClinical && !vet,
  })
  const due = useQuery({
    queryKey: ["vaccinations", "due", "dashboard"],
    queryFn: () => api.get<DueVaccinations>("/vaccinations/due?window=all&limit=50"),
    enabled: showVaccines,
  })

  const collected = payments.data?.reduce(
    (sum, p) => sum + (p.kind === "refund" ? -p.amount : p.amount),
    0,
  )
  const receivable = debtors.data?.reduce((sum, d) => sum + d.balance, 0)
  const overdueDebtors = debtors.data?.filter((d) => d.overdue).length ?? 0

  const activeMembers = members.data?.filter((m) => m.isActive)
  // "Dr. Ayşe Kaya" → "Ayşe": a title alone is no name to greet.
  const firstName =
    me?.user.fullName.replace(/^((dr|dt|dyt|prof|doç|uzm|vet|hek)\.?\s+)+/i, "").split(/\s+/)[0] ??
    ""

  const checklist = [
    { done: !!me?.user.totpEnabled, title: "İki adımlı doğrulamayı açın", href: "/security" },
    { done: !!me?.user.emailVerified, title: "E-posta adresinizi doğrulayın", href: "/security" },
    { done: (activeMembers?.length ?? 0) > 1, title: "Ekibinizi davet edin", href: "/team" },
    {
      done: (stats.data?.total ?? 0) > 0,
      title: "İlk hastanızı kaydedin",
      href: "/patients?new=1",
    },
  ]
  const doneCount = checklist.filter((c) => c.done).length
  const checklistReady = !!me && members.isSuccess && (!canPatients || stats.isSuccess)

  return (
    <>
      <PageHeader
        title={`${greeting()}${firstName ? `, ${firstName}` : ""}`}
        description={
          clinic.data ? `${clinic.data.name} · ${formatDate(new Date().toISOString())}` : undefined
        }
        actions={
          <>
            {clinic.data?.status === "trial" && clinic.data.trialEndsAt ? (
              <Badge variant="secondary">
                Deneme sürümü · {daysUntil(clinic.data.trialEndsAt)} gün kaldı
              </Badge>
            ) : null}
            {canWritePatients ? (
              <Button asChild>
                <Link href="/patients?new=1">
                  <UserPlus /> Yeni hasta
                </Link>
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {canFinance ? (
          <>
            <StatCard
              title="Bugünkü tahsilat"
              value={collected === undefined ? undefined : formatMoney(collected)}
              icon={Wallet}
              href="/finance?tab=payments"
              footer={payments.data ? `${formatNumber(payments.data.length)} işlem` : null}
            />
            <StatCard
              title="Alacak"
              value={receivable === undefined ? undefined : formatMoney(receivable)}
              icon={HandCoins}
              href="/finance?tab=debtors"
              footer={
                debtors.data
                  ? [
                      `${formatNumber(debtors.data.length)} borçlu`,
                      overdueDebtors
                        ? `${formatNumber(overdueDebtors)} hastada gecikmiş taksit`
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : null
              }
            />
          </>
        ) : null}
        {canClinical && !vet ? (
          <StatCard
            title="Randevusuz tedavi"
            value={unscheduled.data?.length}
            icon={ClipboardList}
            href="/treatments"
            footer={
              unscheduled.data
                ? `${formatMoney(unscheduled.data.reduce((sum, r) => sum + r.amount, 0))} onaylı plan`
                : null
            }
          />
        ) : null}
        {showVaccines ? (
          <StatCard
            title="Bu hafta aşı"
            value={due.data ? due.data.counts.week + due.data.counts.overdue : undefined}
            icon={Syringe}
            href={due.data?.counts.overdue ? "/vaccinations?pencere=overdue" : "/vaccinations"}
            footer={
              due.data
                ? due.data.counts.overdue
                  ? `${formatNumber(due.data.counts.overdue)} gecikmiş`
                  : "Gecikmiş aşı yok"
                : null
            }
          />
        ) : null}
        {canPatients ? (
          <StatCard
            title="Yeni hasta (30 gün)"
            value={stats.data?.last30Days}
            icon={UserPlus}
            href="/patients"
            footer={
              stats.data ? (
                <Trend current={stats.data.last30Days} previous={stats.data.previous30Days} />
              ) : null
            }
          />
        ) : null}
      </div>

      {canAppointments ? <BriefingCard /> : null}

      {canAppointments ? <OpenAppointmentsCard /> : null}

      {showVaccines ? <DueVaccinesCard /> : null}

      <RemindersCard />

      <div className="grid gap-4 lg:grid-cols-3">
        {canPatients ? (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Yeni hastalar</CardTitle>
              <CardDescription>Son 6 ay, aylık</CardDescription>
            </CardHeader>
            <CardContent>
              {stats.data ? (
                <ChartContainer config={chartConfig} className="aspect-auto h-64 w-full">
                  <AreaChart data={stats.data.monthly} margin={{ left: -20, right: 8, top: 8 }}>
                    <defs>
                      <linearGradient id="fillCount" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="var(--color-count)" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="var(--color-count)" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} />
                    <XAxis
                      dataKey="month"
                      tickLine={false}
                      axisLine={false}
                      tickMargin={8}
                      tickFormatter={formatMonth}
                    />
                    <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={48} />
                    <ChartTooltip
                      cursor={false}
                      content={
                        <ChartTooltipContent
                          labelFormatter={(v) => formatMonth(String(v))}
                          indicator="dot"
                        />
                      }
                    />
                    <Area
                      dataKey="count"
                      type="monotone"
                      fill="url(#fillCount)"
                      stroke="var(--color-count)"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ChartContainer>
              ) : (
                <Skeleton className="h-64" />
              )}
            </CardContent>
          </Card>
        ) : null}

        <Card className={cn(!canPatients && "lg:col-span-3")}>
          <CardHeader>
            <CardTitle>Kurulum</CardTitle>
            <CardDescription>
              {checklistReady ? `${doneCount}/${checklist.length} adım tamamlandı` : "Yükleniyor…"}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="h-1.5 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{
                  width: checklistReady ? `${(doneCount / checklist.length) * 100}%` : "0%",
                }}
              />
            </div>
            <ul className="grid gap-1">
              {checklist.map((c) => (
                <li key={c.title}>
                  <Link
                    href={c.href}
                    className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition hover:bg-accent/60"
                  >
                    {c.done ? (
                      <CheckCircle2 className="size-4 shrink-0 text-chart-2" />
                    ) : (
                      <Circle className="size-4 shrink-0 text-muted-foreground" />
                    )}
                    <span className={cn(c.done && "text-muted-foreground line-through")}>
                      {c.title}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {canPatients ? (
        <Card>
          <CardHeader>
            <CardTitle>Son eklenen hastalar</CardTitle>
            <CardAction>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/patients">
                  Tümü <ArrowRight />
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {recent.data?.items.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Henüz hasta kaydı yok.
              </p>
            ) : (
              <ul className="divide-y">
                {(recent.data?.items ?? Array.from({ length: 3 }, () => null)).map((p, i) =>
                  p ? (
                    <li key={p.id}>
                      <Link
                        href={`/patients/${p.id}`}
                        className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2.5 transition hover:bg-accent/50"
                      >
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-medium text-accent-foreground">
                          {initials(vet ? p.firstName : `${p.firstName} ${p.lastName}`)}
                        </span>
                        <span className="grid min-w-0 flex-1 gap-0.5">
                          <span className="truncate text-sm font-medium">
                            {patientLabel(p, vet)}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            Dosya #{p.fileNo} · {formatPhone(p.phoneE164)}
                          </span>
                        </span>
                        <span className="hidden text-xs text-muted-foreground sm:block">
                          {formatDate(p.createdAt)}
                        </span>
                      </Link>
                    </li>
                  ) : (
                    <li key={i} className="py-2.5">
                      <Skeleton className="h-9" />
                    </li>
                  ),
                )}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}
    </>
  )
}
