"use client"

import { TrendingDown, TrendingUp } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"

const BAR = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5"]

/** Change against the previous period; `invert` when a rise is bad (expenses, no-shows). */
export function Delta({
  current,
  previous,
  invert = false,
}: {
  current: number
  previous: number
  invert?: boolean
}) {
  if (!previous) return current ? <>Önceki dönemde yok</> : <>Önceki dönemle aynı</>
  const pct = Math.round(((current - previous) / Math.abs(previous)) * 100)
  if (pct === 0) return <>Önceki dönemle aynı</>
  const up = pct > 0
  const good = up !== invert
  const Icon = up ? TrendingUp : TrendingDown
  return (
    <span className="inline-flex items-center gap-1">
      <Icon className={cn("size-3.5", good ? "text-chart-2" : "text-destructive")} />
      <span className={good ? "text-chart-2" : "text-destructive"}>%{Math.abs(pct)}</span>
      <span>önceki döneme göre</span>
    </span>
  )
}

export function Kpi({
  label,
  value,
  hint,
  className,
}: {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
  className?: string
}) {
  return (
    <Card className="gap-1 py-4">
      <CardContent className="grid gap-1 px-4">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className={cn("text-xl font-semibold tabular-nums", className)}>{value}</span>
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </CardContent>
    </Card>
  )
}

/** Horizontal bars, longest first as given. */
export function Bars({
  rows,
  format = formatNumber,
  empty = "Bu dönemde kayıt yok.",
}: {
  rows: { label: string; value: number; hint?: string }[]
  format?: (n: number) => string
  empty?: string
}) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  if (!rows.length) return <p className="text-sm text-muted-foreground">{empty}</p>
  return (
    <ul className="grid gap-3">
      {rows.map((r, i) => (
        <li key={r.label} className="grid gap-1 text-sm">
          <div className="flex justify-between gap-2">
            <span className="min-w-0 truncate">
              {r.label}
              {r.hint ? <span className="text-muted-foreground"> · {r.hint}</span> : null}
            </span>
            <span className="shrink-0 tabular-nums">{format(r.value)}</span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div
              className={cn("h-2 rounded-full", BAR[i % BAR.length])}
              style={{ width: `${(r.value / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}

/** A thin bar for a share (0–100). */
export function Meter({ value }: { value: number | null }) {
  return (
    <div className="h-1.5 w-full min-w-16 rounded-full bg-muted">
      <div
        className="h-1.5 rounded-full bg-chart-1"
        style={{ width: `${Math.min(100, value ?? 0)}%` }}
      />
    </div>
  )
}
