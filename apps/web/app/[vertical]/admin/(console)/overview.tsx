"use client"

import { useQuery } from "@tanstack/react-query"
import { ChevronRight } from "lucide-react"
import Link from "next/link"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import type { OnboardingFunnel, PlatformOverview } from "@clinic/contracts"
import { ClinicStatusBadge } from "@/components/admin/clinic-status"
import { PageHeader } from "@/components/page-header"
import { PageSkeleton } from "@/components/panel/panel-shell"
import { Kpi } from "@/components/kpi"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { platformApi } from "@/lib/api"
import { monthName, relativeDays } from "@/lib/platform"
import { daysUntil, formatDate, formatNumber } from "@/lib/format"

const signupConfig = {
  count: { label: "Yeni klinik", color: "var(--chart-1)" },
} satisfies ChartConfig

const compact = new Intl.NumberFormat("tr-TR", { notation: "compact", maximumFractionDigits: 1 })
const dayLabel = (d: string) =>
  new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short" }).format(
    new Date(`${d}T12:00:00`),
  )

export function AdminOverview() {
  const q = useQuery({
    queryKey: ["platform", "overview"],
    queryFn: () => platformApi.get<PlatformOverview>("/platform/overview"),
  })
  if (!q.data) return <PageSkeleton />
  const d = q.data
  const signups30 = d.signups.reduce((s, r) => s + r.count, 0)

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Genel bakış"
        description="Tüm klinikler; hasta verisi bu panelde görünmez."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Toplam klinik"
          value={formatNumber(d.clinics.total)}
          hint={`Son 30 günde ${formatNumber(signups30)} yeni`}
        />
        <Kpi
          label="Deneme / Aktif"
          value={`${formatNumber(d.clinics.trial)} / ${formatNumber(d.clinics.active)}`}
          hint={`${formatNumber(d.trialsEnding.length)} denemenin bitmesine 7 günden az`}
        />
        <Kpi
          label="Askıda"
          value={formatNumber(d.clinics.suspended)}
          className={d.clinics.suspended ? "text-destructive" : undefined}
          hint={d.clinics.cancelled ? `${formatNumber(d.clinics.cancelled)} iptal` : "İptal yok"}
        />
        <Kpi
          label="Son 7 günde kullanan"
          value={formatNumber(d.activeLast7Days)}
          hint="Personeli işlem yapan klinik"
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Yeni klinikler</CardTitle>
            <CardDescription>Son 30 gün, günlük</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={signupConfig} className="aspect-auto h-56 w-full">
              <BarChart data={d.signups} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="day"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={24}
                  tickFormatter={dayLabel}
                />
                <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={32} />
                <ChartTooltip
                  cursor={false}
                  content={<ChartTooltipContent labelFormatter={(v) => dayLabel(String(v))} />}
                />
                <Bar dataKey="count" fill="var(--color-count)" radius={3} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <div className="grid content-start gap-4">
          <Card className="gap-3">
            <CardHeader>
              <CardTitle>AI kullanımı</CardTitle>
              <CardDescription>{monthName(d.ai.month)}</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-3 gap-2 text-sm">
              <Stat label="Token" value={compact.format(d.ai.tokens)} />
              <Stat label="İstek" value={formatNumber(d.ai.requests)} />
              <Stat label="Klinik" value={formatNumber(d.ai.clinics)} />
            </CardContent>
          </Card>
          <Card className="gap-3">
            <CardHeader>
              <CardTitle>Destek erişimi</CardTitle>
              <CardDescription>Kliniklerin size verdiği, şu an geçerli izinler</CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-2">
              <span className="text-2xl font-semibold tabular-nums">
                {formatNumber(d.activeGrants)}
              </span>
              <Link
                href="/admin/support"
                className="text-sm text-muted-foreground underline-offset-4 hover:underline"
              >
                Görüntüle
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Funnel funnel={d.onboarding} />
        <Card>
          <CardHeader>
            <CardTitle>Takılan klinikler</CardTitle>
            <CardDescription>
              Deneme ya da aktif; 7 günden uzun süredir kimse işlem yapmadı
            </CardDescription>
          </CardHeader>
          <CardContent>
            {d.stalled.length ? (
              <ul className="divide-y">
                {d.stalled.map((c) => (
                  <li key={c.id}>
                    <Link
                      href={`/admin/clinics/${c.id}`}
                      className="flex items-center gap-3 py-2.5 text-sm hover:text-foreground"
                    >
                      <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                      <ClinicStatusBadge status={c.status} />
                      <span className="w-28 text-right text-muted-foreground">
                        {c.lastActivityAt ? relativeDays(c.lastActivityAt) : "Hiç kullanmadı"}
                      </span>
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Takılan klinik yok.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Denemesi bitmek üzere</CardTitle>
          <CardDescription>7 gün içinde biten ya da süresi geçmiş denemeler</CardDescription>
        </CardHeader>
        <CardContent>
          {d.trialsEnding.length ? (
            <ul className="divide-y">
              {d.trialsEnding.map((t) => {
                const left = daysUntil(t.trialEndsAt)
                return (
                  <li key={t.id}>
                    <Link
                      href={`/admin/clinics/${t.id}`}
                      className="flex items-center gap-3 py-2.5 text-sm hover:text-foreground"
                    >
                      <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
                      <span className="text-muted-foreground">{formatDate(t.trialEndsAt)}</span>
                      <span
                        className={
                          new Date(t.trialEndsAt) < new Date()
                            ? "w-20 text-right text-destructive"
                            : "w-20 text-right tabular-nums"
                        }
                      >
                        {new Date(t.trialEndsAt) < new Date() ? "Bitti" : `${left} gün`}
                      </span>
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </Link>
                  </li>
                )
              })}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Yakında biten deneme yok.</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="text-lg font-semibold tabular-nums">{value}</span>
    </div>
  )
}

/** How far the clinics that signed up in the last 90 days got (K-034). */
function Funnel({ funnel }: { funnel: OnboardingFunnel }) {
  const steps = [
    { label: "Kaydoldu", value: funnel.signedUp },
    { label: "İlk hasta", value: funnel.firstPatient },
    { label: "İlk randevu", value: funnel.firstAppointment },
    { label: "İlk tahsilat", value: funnel.firstPayment },
    { label: "Son 7 günde kullanıyor", value: funnel.activeNow },
  ]
  const base = funnel.signedUp || 1
  return (
    <Card>
      <CardHeader>
        <CardTitle>Başlangıç hunisi</CardTitle>
        <CardDescription>
          Son {funnel.days} günde kaydolan klinikler nereye kadar geldi
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {steps.map((s) => {
          const pct = Math.round((s.value / base) * 100)
          return (
            <div key={s.label} className="grid gap-1 text-sm">
              <div className="flex items-baseline justify-between gap-2">
                <span>{s.label}</span>
                <span className="text-muted-foreground tabular-nums">
                  {formatNumber(s.value)}
                  {funnel.signedUp ? ` · %${pct}` : ""}
                </span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
