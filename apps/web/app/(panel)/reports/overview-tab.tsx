"use client"

import type { ReportOverview } from "@clinic/contracts"
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { Skeleton } from "@/components/ui/skeleton"
import { formatMoney } from "@/lib/clinical"
import { formatNumber } from "@/lib/format"
import { bucketLabel, percent, percentText } from "@/lib/reports"
import { Delta, Kpi } from "./ui"

const moneyConfig = {
  charged: { label: "Ciro (yapılan tedavi)", color: "var(--chart-1)" },
  collected: { label: "Tahsilat", color: "var(--chart-2)" },
  expenses: { label: "Gider", color: "var(--chart-4)" },
} satisfies ChartConfig

const countConfig = {
  newPatients: { label: "Yeni hasta", color: "var(--chart-1)" },
  appointments: { label: "Randevu", color: "var(--chart-3)" },
} satisfies ChartConfig

/** Tooltip row for lira values: the chart holds lira, the label shows ₺. */
function moneyRow(value: unknown, name: unknown) {
  const key = String(name) as keyof typeof moneyConfig
  return (
    <>
      <div
        className="size-2.5 shrink-0 self-center rounded-[2px]"
        style={{ background: `var(--color-${key})` }}
      />
      <span className="text-muted-foreground">{moneyConfig[key]?.label ?? key}</span>
      <span className="ml-auto font-mono font-medium tabular-nums">
        {formatMoney(Math.round(Number(value) * 100))}
      </span>
    </>
  )
}

const compactLira = (v: number) =>
  v.toLocaleString("tr-TR", { notation: "compact", maximumFractionDigits: 1 })

export function OverviewTab({ data }: { data: ReportOverview | undefined }) {
  if (!data) return <Skeleton className="h-96" />
  const c = data.current
  const p = data.previous
  const acceptance = percent(c.acceptedCount, c.proposedCount)
  const series = data.series.map((s) => ({
    ...s,
    charged: s.charged / 100,
    collected: s.collected / 100,
    expenses: s.expenses / 100,
  }))

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          label="Ciro (yapılan tedavi)"
          value={formatMoney(c.charged)}
          hint={<Delta current={c.charged} previous={p.charged} />}
        />
        <Kpi
          label="Tahsilat (net)"
          value={formatMoney(c.collected)}
          className="text-chart-2"
          hint={<Delta current={c.collected} previous={p.collected} />}
        />
        <Kpi
          label="Gider"
          value={formatMoney(c.expenses)}
          hint={<Delta current={c.expenses} previous={p.expenses} invert />}
        />
        <Kpi
          label="Kasa farkı (tahsilat − gider)"
          value={formatMoney(c.collected - c.expenses)}
          className={c.collected - c.expenses < 0 ? "text-destructive" : ""}
          hint={<Delta current={c.collected - c.expenses} previous={p.collected - p.expenses} />}
        />
        <Kpi
          label="Yeni hasta"
          value={formatNumber(c.newPatients)}
          hint={<Delta current={c.newPatients} previous={p.newPatients} />}
        />
        <Kpi
          label="Randevu"
          value={formatNumber(c.appointments)}
          hint={`${c.noShow} gelmedi (${percentText(percent(c.noShow, c.appointments))}) · ${c.cancelled} iptal`}
        />
        <Kpi
          label="Teklif kabul oranı"
          value={percentText(acceptance)}
          hint={`${c.acceptedCount}/${c.proposedCount} plan · ${formatMoney(c.acceptedValue)} onaylandı`}
        />
        <Kpi
          label="Tedavi edilen hasta"
          value={formatNumber(c.treatedPatients)}
          hint={`${c.doneCount} tedavi yapıldı`}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Ciro, tahsilat ve gider</CardTitle>
            <CardDescription>{data.bucket === "day" ? "Günlük" : "Aylık"}</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={moneyConfig} className="aspect-auto h-64 w-full">
              <BarChart data={series} margin={{ left: -8, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="key"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={16}
                  tickFormatter={bucketLabel}
                />
                <YAxis tickLine={false} axisLine={false} width={56} tickFormatter={compactLira} />
                <ChartTooltip
                  cursor={false}
                  content={
                    <ChartTooltipContent
                      labelFormatter={(v) => bucketLabel(String(v))}
                      formatter={moneyRow}
                    />
                  }
                />
                <ChartLegend content={<ChartLegendContent />} />
                <Bar dataKey="charged" fill="var(--color-charged)" radius={3} />
                <Bar dataKey="collected" fill="var(--color-collected)" radius={3} />
                <Bar dataKey="expenses" fill="var(--color-expenses)" radius={3} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Yeni hasta ve randevu</CardTitle>
            <CardDescription>
              {data.bucket === "day" ? "Günlük" : "Aylık"}, iptaller hariç
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={countConfig} className="aspect-auto h-64 w-full">
              <LineChart data={series} margin={{ left: -20, right: 8, top: 8 }}>
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="key"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={16}
                  tickFormatter={bucketLabel}
                />
                <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={48} />
                <ChartTooltip
                  cursor={false}
                  content={
                    <ChartTooltipContent
                      labelFormatter={(v) => bucketLabel(String(v))}
                      indicator="dot"
                    />
                  }
                />
                <ChartLegend content={<ChartLegendContent />} />
                <Line
                  dataKey="newPatients"
                  type="monotone"
                  stroke="var(--color-newPatients)"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  dataKey="appointments"
                  type="monotone"
                  stroke="var(--color-appointments)"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
