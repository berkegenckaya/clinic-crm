"use client"

import { useQuery } from "@tanstack/react-query"
import { ArrowRight } from "lucide-react"
import { PeriodPicker, usePeriod } from "@/components/finance/period-picker"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { api, qs } from "@/lib/api"
import { formatMoney } from "@/lib/clinical"
import { CATEGORY_LABELS, METHOD_LABELS, type FinanceSummary } from "@/lib/finance"
import { cn } from "@/lib/utils"

const BAR = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5"]

export function Stat({
  label,
  value,
  hint,
  className,
  onClick,
}: {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
  className?: string
  onClick?: () => void
}) {
  return (
    <Card
      className={cn("gap-1 py-4", onClick && "cursor-pointer hover:bg-accent/50")}
      onClick={onClick}
    >
      <CardContent className="grid gap-1 px-4">
        <span className="flex items-center justify-between text-xs text-muted-foreground">
          {label}
          {onClick ? <ArrowRight className="size-3" /> : null}
        </span>
        <span className={cn("text-xl font-semibold tabular-nums", className)}>{value}</span>
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </CardContent>
    </Card>
  )
}

function Bars({ rows }: { rows: { label: string; total: number; hint?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.total))
  if (!rows.length) return <p className="text-sm text-muted-foreground">Bu dönemde kayıt yok.</p>
  return (
    <ul className="grid gap-3">
      {rows.map((r, i) => (
        <li key={r.label} className="grid gap-1 text-sm">
          <div className="flex justify-between gap-2">
            <span>
              {r.label}
              {r.hint ? <span className="text-muted-foreground"> · {r.hint}</span> : null}
            </span>
            <span className="tabular-nums">{formatMoney(r.total)}</span>
          </div>
          <div className="h-2 rounded-full bg-muted">
            <div
              className={cn("h-2 rounded-full", BAR[i % BAR.length])}
              style={{ width: `${(r.total / max) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  )
}

export function SummaryTab({ onOpen }: { onOpen: (tab: string) => void }) {
  const p = usePeriod("this_month")
  const summary = useQuery({
    queryKey: ["finance", "summary", p.range.from, p.range.to],
    queryFn: () =>
      api.get<FinanceSummary>(`/finance/summary${qs({ from: p.range.from, to: p.range.to })}`),
  })
  const s = summary.data
  const methods = (s?.byMethod ?? [])
    .filter((m) => m.kind === "payment")
    .sort((a, b) => b.total - a.total)
    .map((m) => ({ label: METHOD_LABELS[m.method], total: m.total, hint: `${m.count} işlem` }))
  const categories = (s?.byCategory ?? [])
    .sort((a, b) => b.total - a.total)
    .map((c) => ({ label: CATEGORY_LABELS[c.category], total: c.total, hint: `${c.count} kayıt` }))

  return (
    <div className="grid gap-4">
      <PeriodPicker {...p} />
      {!s ? (
        <Skeleton className="h-48" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Stat
              label="Tahsilat (net)"
              value={formatMoney(s.net)}
              className="text-chart-2"
              hint={s.refunded ? `${formatMoney(s.refunded)} iade düşüldü` : undefined}
              onClick={() => onOpen("payments")}
            />
            <Stat
              label="Gider"
              value={formatMoney(s.expenses)}
              onClick={() => onOpen("expenses")}
            />
            <Stat
              label="Kasa farkı (tahsilat − gider)"
              value={formatMoney(s.net - s.expenses)}
              className={s.net - s.expenses < 0 ? "text-destructive" : ""}
            />
            <Stat
              label="Yapılan tedaviler"
              value={formatMoney(s.charged)}
              hint={`${s.doneCount} tedavi · hakediş için`}
              onClick={() => onOpen("earnings")}
            />
            <Stat
              label="Toplam alacak (bugün)"
              value={formatMoney(s.receivable)}
              className={s.receivable ? "text-destructive" : ""}
              hint={`${s.debtorCount} borçlu hasta`}
              onClick={() => onOpen("debtors")}
            />
            <Stat
              label="Hasta avansları (bugün)"
              value={formatMoney(s.advance)}
              hint="Henüz yapılmamış tedavi için alınan"
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Ödeme yöntemleri</CardTitle>
                <CardDescription>Dönemdeki tahsilatlar</CardDescription>
              </CardHeader>
              <CardContent>
                <Bars rows={methods} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Gider kalemleri</CardTitle>
                <CardDescription>Dönemdeki giderler</CardDescription>
              </CardHeader>
              <CardContent>
                <Bars rows={categories} />
                <Button
                  variant="ghost"
                  size="sm"
                  className="mt-3 text-muted-foreground"
                  onClick={() => onOpen("expenses")}
                >
                  Giderleri yönet <ArrowRight />
                </Button>
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}
