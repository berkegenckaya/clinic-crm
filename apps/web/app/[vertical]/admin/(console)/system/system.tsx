"use client"

import { useQuery } from "@tanstack/react-query"
import { CircleAlert, CircleCheck, RefreshCw } from "lucide-react"
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import type { PlatformSystem } from "@clinic/contracts"
import { PageHeader } from "@/components/page-header"
import { PageSkeleton } from "@/components/panel/panel-shell"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { platformApi } from "@/lib/api"
import { formatDateTime, formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"

const INTEGRATIONS: Record<string, { title: string; off: string }> = {
  openai: { title: "OpenAI (AI asistan)", off: "Anahtar yok; asistan çalışmaz" },
  sentry: { title: "Sentry (hata izleme)", off: "Hatalar yalnız log'da" },
  email: { title: "E-posta (SES)", off: "Kurulmadı; e-postalar gönderilmiyor" },
  sms: { title: "SMS / WhatsApp", off: "Kurulmadı (F3)" },
}

const errorsConfig = { count: { label: "5xx", color: "var(--chart-4)" } } satisfies ChartConfig

const bytes = (n: number) =>
  n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`

function duration(s: number) {
  const d = Math.floor(s / 86_400)
  const h = Math.floor((s % 86_400) / 3600)
  const m = Math.floor((s % 3600) / 60)
  return d ? `${d} gün ${h} sa` : h ? `${h} sa ${m} dk` : `${m} dk`
}

const hourLabel = (iso: string) =>
  new Intl.DateTimeFormat("tr-TR", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso))

/** System health for the platform team (K-034). Refreshes every 30 seconds. */
export function SystemPage() {
  const q = useQuery({
    queryKey: ["platform", "system"],
    queryFn: () => platformApi.get<PlatformSystem>("/platform/system"),
    refetchInterval: 30_000,
  })
  if (!q.data) return <PageSkeleton />
  const s = q.data
  const errors24h = s.serverErrors.reduce((sum, e) => sum + e.count, 0)
  const pending = s.migrations.total - s.migrations.applied

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Sistem"
        description={`Son kontrol ${formatDateTime(s.checkedAt)} · 30 saniyede bir yenilenir`}
        actions={
          <Button variant="outline" onClick={() => q.refetch()} disabled={q.isFetching}>
            <RefreshCw className={cn(q.isFetching && "animate-spin")} /> Yenile
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatusCard
          title="Veritabanı"
          ok={s.database.ok}
          lines={[
            s.database.latencyMs !== null ? `${s.database.latencyMs} ms` : "Yanıt yok",
            s.database.sizeBytes ? bytes(s.database.sizeBytes) : null,
            s.database.version ? `PostgreSQL ${s.database.version}` : null,
          ]}
        />
        <StatusCard
          title="Önbellek (Valkey)"
          ok={s.valkey.ok}
          lines={[s.valkey.latencyMs !== null ? `${s.valkey.latencyMs} ms` : "Yanıt yok"]}
        />
        <StatusCard
          title="Migration"
          ok={pending === 0}
          label={pending === 0 ? "Güncel" : "Bekliyor"}
          lines={[
            pending > 0
              ? `${pending} migration bekliyor`
              : `${s.migrations.applied} / ${s.migrations.total} uygulandı`,
            s.migrations.latest,
            s.migrations.appliedAt ? formatDateTime(s.migrations.appliedAt) : null,
          ]}
        />
        <StatusCard
          title="Kayıt izi bölümleri"
          ok={s.auditPartitionsAhead >= 1}
          label={s.auditPartitionsAhead >= 1 ? "Hazır" : "Eksik"}
          lines={[
            `${s.auditPartitionsAhead} ay ileriye hazır`,
            s.auditPartitionsAhead < 1 ? "Gelecek ayın bölümü yok" : null,
          ]}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Sunucu hataları</CardTitle>
            <CardDescription>
              Son 24 saat, saatlik 5xx yanıt · toplam {formatNumber(errors24h)} · bu API süreci
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={errorsConfig} className="aspect-auto h-48 w-full">
              <BarChart data={s.serverErrors} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="hour"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={32}
                  tickFormatter={hourLabel}
                />
                <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={32} />
                <ChartTooltip
                  cursor={false}
                  content={<ChartTooltipContent labelFormatter={(v) => hourLabel(String(v))} />}
                />
                <Bar dataKey="count" fill="var(--color-count)" radius={3} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <div className="grid content-start gap-4">
          <Card className="gap-3">
            <CardHeader>
              <CardTitle>Uygulama</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                <dt className="text-muted-foreground">Sürüm</dt>
                <dd className="truncate font-mono text-xs leading-5">{s.version}</dd>
                <dt className="text-muted-foreground">Ortam</dt>
                <dd>{s.environment}</dd>
                <dt className="text-muted-foreground">Çalışma süresi</dt>
                <dd>{duration(s.uptimeSeconds)}</dd>
                <dt className="text-muted-foreground">Node</dt>
                <dd>{s.node}</dd>
              </dl>
            </CardContent>
          </Card>
          <Card className="gap-3">
            <CardHeader>
              <CardTitle>Entegrasyonlar</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="grid gap-2.5 text-sm">
                {s.integrations.map((i) => {
                  const meta = INTEGRATIONS[i.name] ?? { title: i.name, off: "Kurulmadı" }
                  return (
                    <li key={i.name} className="flex items-start justify-between gap-3">
                      <div className="grid">
                        <span>{meta.title}</span>
                        {!i.configured ? (
                          <span className="text-xs text-muted-foreground">{meta.off}</span>
                        ) : null}
                      </div>
                      <Badge variant={i.configured ? "default" : "outline"}>
                        {i.configured ? "Hazır" : "Yok"}
                      </Badge>
                    </li>
                  )
                })}
              </ul>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function StatusCard({
  title,
  ok,
  label,
  lines,
}: {
  title: string
  ok: boolean
  label?: string
  lines: (string | null)[]
}) {
  const Icon = ok ? CircleCheck : CircleAlert
  return (
    <Card className="gap-1 py-4">
      <CardContent className="grid gap-1 px-4">
        <span className="flex items-center justify-between text-xs text-muted-foreground">
          {title}
          <Icon className={cn("size-4", ok ? "text-chart-2" : "text-destructive")} />
        </span>
        <span className={cn("text-xl font-semibold", !ok && "text-destructive")}>
          {label ?? (ok ? "Çalışıyor" : "Yanıt yok")}
        </span>
        {lines.filter(Boolean).map((l) => (
          <span key={l} className="truncate text-xs text-muted-foreground">
            {l}
          </span>
        ))}
      </CardContent>
    </Card>
  )
}
