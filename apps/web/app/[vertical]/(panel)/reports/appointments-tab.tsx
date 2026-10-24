"use client"

import type { ReportAppointments } from "@clinic/contracts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useUnitTerm } from "@/components/vertical-provider"
import { formatNumber } from "@/lib/format"
import { percent, percentText, WEEKDAYS } from "@/lib/reports"
import { Kpi, Meter } from "./ui"

const hours = (m: number) => `${formatNumber(Math.round(m / 6) / 10)} sa`

function Heatmap({ cells }: { cells: ReportAppointments["heatmap"] }) {
  if (!cells.length) return <p className="text-sm text-muted-foreground">Bu dönemde randevu yok.</p>
  const lo = Math.min(8, ...cells.map((c) => c.hour))
  const hi = Math.max(19, ...cells.map((c) => c.hour))
  const max = Math.max(...cells.map((c) => c.count))
  const at = new Map(cells.map((c) => [`${c.weekday}:${c.hour}`, c.count]))
  const cols = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
  return (
    <div className="overflow-x-auto">
      <div
        className="grid min-w-[400px] gap-1 text-xs"
        style={{ gridTemplateColumns: `2.5rem repeat(${cols.length}, minmax(0, 1fr))` }}
      >
        <span />
        {cols.map((h) => (
          <span key={h} className="text-center text-muted-foreground tabular-nums">
            {String(h).padStart(2, "0")}
          </span>
        ))}
        {WEEKDAYS.map((name, i) => (
          <div key={name} className="contents">
            <span className="self-center text-muted-foreground">{name}</span>
            {cols.map((h) => {
              const n = at.get(`${i + 1}:${h}`) ?? 0
              return (
                <Tooltip key={h}>
                  <TooltipTrigger asChild>
                    <div className="relative h-7 overflow-hidden rounded-sm bg-muted">
                      {n ? (
                        <div
                          className="absolute inset-0 bg-chart-1"
                          style={{ opacity: 0.2 + 0.8 * (n / max) }}
                        />
                      ) : null}
                    </div>
                  </TooltipTrigger>
                  <TooltipContent>
                    {name} {String(h).padStart(2, "0")}:00 · {n} randevu
                  </TooltipContent>
                </Tooltip>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

export function AppointmentsTab({ data }: { data: ReportAppointments | undefined }) {
  const unitTerm = useUnitTerm()
  if (!data) return <Skeleton className="h-96" />
  const n = (s: string) => data.byStatus.find((b) => b.status === s)?.count ?? 0
  const all = data.byStatus.reduce((s, b) => s + b.count, 0)
  const past = n("completed") + n("no_show")

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Kpi label="Toplam randevu" value={formatNumber(all)} hint="İptaller dahil" />
        <Kpi label="Geldi" value={formatNumber(n("completed"))} className="text-chart-2" />
        <Kpi
          label="Gelmedi"
          value={formatNumber(n("no_show"))}
          className={n("no_show") ? "text-destructive" : ""}
          hint={`Gelmeme oranı: ${percentText(percent(n("no_show"), past))}`}
        />
        <Kpi
          label="İptal"
          value={formatNumber(n("cancelled"))}
          hint={`İptal oranı: ${percentText(percent(n("cancelled"), all))}`}
        />
        <Kpi
          label="Ortalama ön süre"
          value={data.avgLeadDays === null ? "—" : `${formatNumber(data.avgLeadDays)} gün`}
          hint="Randevu verilmesiyle gelişi arası"
        />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Yoğun gün ve saatler</CardTitle>
            <CardDescription>Randevu başlangıcına göre, iptaller hariç</CardDescription>
          </CardHeader>
          <CardContent>
            <Heatmap cells={data.heatmap} />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{unitTerm.one} doluluğu</CardTitle>
            <CardDescription>Dolu süre / şubenin çalışma saatleri</CardDescription>
          </CardHeader>
          <CardContent>
            {data.units.length ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{unitTerm.one}</TableHead>
                    <TableHead className="text-right">Randevu</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">Dolu</TableHead>
                    <TableHead className="w-40">Doluluk</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.units.map((u) => {
                    const p = u.openMinutes ? percent(u.bookedMinutes, u.openMinutes) : null
                    return (
                      <TableRow key={u.unitId}>
                        <TableCell>
                          <span className="font-medium">{u.unitName}</span>
                          <div className="text-xs text-muted-foreground">{u.branchName}</div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{u.count}</TableCell>
                        <TableCell className="hidden text-right tabular-nums sm:table-cell">
                          {hours(u.bookedMinutes)}
                        </TableCell>
                        <TableCell>
                          {u.openMinutes ? (
                            <div className="flex items-center gap-2">
                              <Meter value={p} />
                              <span className="w-10 text-right tabular-nums">{percentText(p)}</span>
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">
                              Çalışma saati girilmemiş
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            ) : (
              <p className="text-sm text-muted-foreground">{unitTerm.one} yok.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
