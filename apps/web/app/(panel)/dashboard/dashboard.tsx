"use client"

import { useQuery } from "@tanstack/react-query"
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Circle,
  type LucideIcon,
  TrendingDown,
  TrendingUp,
  UserPlus,
  UserRound,
  Users,
} from "lucide-react"
import Link from "next/link"
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { RemindersCard } from "@/components/notifications/reminders-card"
import { PageHeader } from "@/components/page-header"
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
import {
  daysUntil,
  formatDate,
  formatMonth,
  formatNumber,
  formatPhone,
  initials,
} from "@/lib/format"
import { addDays, startOfDay, STATUS_LABELS, timeOf } from "@/lib/calendar"
import type {
  Appointment,
  Branch,
  Clinic,
  Member,
  Page,
  PatientListItem,
  PatientStats,
  Unit,
} from "@/lib/types"
import { cn } from "@/lib/utils"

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
  value: number | undefined
  icon: LucideIcon
  footer?: React.ReactNode
  href?: string
}) {
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardDescription>{title}</CardDescription>
        <CardTitle className="text-3xl font-semibold tabular-nums">
          {value === undefined ? <Skeleton className="h-9 w-16" /> : formatNumber(value)}
        </CardTitle>
        <CardAction>
          <span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
            <Icon className="size-4.5" />
          </span>
        </CardAction>
      </CardHeader>
      <CardContent className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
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
  const branches = useQuery({
    queryKey: ["branches"],
    queryFn: () => api.get<Branch[]>("/branches"),
  })
  const units = useQuery({ queryKey: ["units"], queryFn: () => api.get<Unit[]>("/units") })
  const canAppointments = useCan("appointments.read")
  const dayStart = startOfDay(new Date())
  const todays = useQuery({
    queryKey: ["appointments", "today", dayStart.toISOString()],
    queryFn: () =>
      api.get<Appointment[]>(
        `/appointments?from=${encodeURIComponent(dayStart.toISOString())}&to=${encodeURIComponent(addDays(dayStart, 1).toISOString())}`,
      ),
    enabled: canAppointments,
  })
  const todaysActive = todays.data?.filter((a) => a.status !== "cancelled")

  const activeMembers = members.data?.filter((m) => m.isActive)
  const activeBranches = branches.data?.filter((b) => b.isActive)
  const firstName = me?.user.fullName.split(/\s+/)[0] ?? ""

  const checklist = [
    { done: !!me?.user.totpEnabled, title: "İki adımlı doğrulamayı açın", href: "/security" },
    { done: !!me?.user.emailVerified, title: "E-posta adresinizi doğrulayın", href: "/security" },
    {
      done: (units.data?.length ?? 0) > 0,
      title: "Şubenize ünit (koltuk) ekleyin",
      href: "/branches",
    },
    { done: (activeMembers?.length ?? 0) > 1, title: "Ekibinizi davet edin", href: "/team" },
    {
      done: (stats.data?.total ?? 0) > 0,
      title: "İlk hastanızı kaydedin",
      href: "/patients?new=1",
    },
  ]
  const doneCount = checklist.filter((c) => c.done).length
  const checklistReady =
    !!me && units.isSuccess && members.isSuccess && (!canPatients || stats.isSuccess)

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

      <RemindersCard />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {canPatients ? (
          <>
            <StatCard
              title="Toplam hasta"
              value={stats.data?.total}
              icon={UserRound}
              href="/patients"
              footer={
                stats.data
                  ? `${formatNumber(stats.data.last30Days)} hasta son 30 günde eklendi`
                  : null
              }
            />
            <StatCard
              title="Son 30 gün yeni hasta"
              value={stats.data?.last30Days}
              icon={UserPlus}
              footer={
                stats.data ? (
                  <Trend current={stats.data.last30Days} previous={stats.data.previous30Days} />
                ) : null
              }
            />
          </>
        ) : null}
        <StatCard
          title="Ekip"
          value={activeMembers?.length}
          icon={Users}
          href="/team"
          footer="Aktif kullanıcı"
        />
        <StatCard
          title="Şube"
          value={activeBranches?.length}
          icon={Building2}
          href="/branches"
          footer={
            units.data ? `${formatNumber(units.data.filter((u) => u.isActive).length)} ünit` : null
          }
        />
      </div>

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

      {canAppointments ? (
        <Card>
          <CardHeader>
            <CardTitle>Bugünkü randevular</CardTitle>
            <CardDescription>
              {todaysActive ? `${formatNumber(todaysActive.length)} randevu` : "Yükleniyor…"}
            </CardDescription>
            <CardAction>
              <Button variant="ghost" size="sm" asChild>
                <Link href="/appointments">
                  Takvim <ArrowRight />
                </Link>
              </Button>
            </CardAction>
          </CardHeader>
          <CardContent>
            {!todaysActive ? (
              <Skeleton className="h-24" />
            ) : todaysActive.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                Bugün için randevu yok.
              </p>
            ) : (
              <ul className="divide-y">
                {todaysActive.slice(0, 8).map((a) => (
                  <li key={a.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span className="w-24 shrink-0 font-medium tabular-nums">
                      {timeOf(a.startsAt)}–{timeOf(a.endsAt)}
                    </span>
                    <Link
                      href={`/patients/${a.patientId}`}
                      className="flex-1 truncate hover:underline"
                    >
                      {a.patient.firstName} {a.patient.lastName}
                      {a.title ? <span className="text-muted-foreground"> · {a.title}</span> : null}
                    </Link>
                    <Badge variant={a.status === "scheduled" ? "secondary" : "outline"}>
                      {STATUS_LABELS[a.status]}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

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
                          {initials(`${p.firstName} ${p.lastName}`)}
                        </span>
                        <span className="grid flex-1 gap-0.5">
                          <span className="text-sm font-medium">
                            {p.firstName} {p.lastName}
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
