"use client"

import type { ReportDoctor } from "@clinic/contracts"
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
import { formatMoney } from "@/lib/clinical"
import { formatNumber, ROLE_LABELS } from "@/lib/format"
import { percent, percentText } from "@/lib/reports"
import { Bars, Kpi } from "./ui"

export function DoctorsTab({ data }: { data: ReportDoctor[] | undefined }) {
  if (!data) return <Skeleton className="h-64" />
  return (
    <div className="grid gap-4 xl:grid-cols-3">
      <Card className="xl:col-span-2">
        <CardHeader>
          <CardTitle>Hekim performansı</CardTitle>
          <CardDescription>
            Tedavi, planın sorumlu hekimine (yoksa işaretleyene) yazılır. Teklif: dönemde yazılan
            planlar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {data.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Hekim</TableHead>
                  <TableHead className="text-right">Tedavi</TableHead>
                  <TableHead className="text-right">Ciro</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Hasta</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Randevu</TableHead>
                  <TableHead className="hidden text-right lg:table-cell">Gelmedi</TableHead>
                  <TableHead className="text-right">Kabul</TableHead>
                  <TableHead className="hidden text-right lg:table-cell">
                    Plana bağlı tahsilat
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.map((d) => (
                  <TableRow key={d.membershipId}>
                    <TableCell>
                      <span className="font-medium">{d.fullName}</span>
                      <div className="text-xs text-muted-foreground">
                        {ROLE_LABELS[d.role as keyof typeof ROLE_LABELS] ?? d.role}
                        {d.isActive ? null : " · pasif"}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{d.doneCount}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {formatMoney(d.charged)}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">
                      {d.treatedPatients}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">
                      {d.appointments}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums lg:table-cell">
                      {d.noShow
                        ? `${d.noShow} (${percentText(percent(d.noShow, d.appointments))})`
                        : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {percentText(percent(d.acceptedCount, d.proposedCount))}
                      <div className="text-xs text-muted-foreground">
                        {d.acceptedCount}/{d.proposedCount} plan
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums lg:table-cell">
                      {formatMoney(d.collectedOnPlans)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">Hekim yok.</p>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Ciro payı</CardTitle>
          <CardDescription>Dönemde yapılan tedaviler</CardDescription>
        </CardHeader>
        <CardContent>
          <Bars
            rows={data
              .filter((d) => d.charged)
              .map((d) => ({ label: d.fullName, value: d.charged, hint: `${d.doneCount} tedavi` }))}
            format={formatMoney}
          />
        </CardContent>
      </Card>
    </div>
  )
}

/** A doctor without clinic-wide reports sees their own figures (reports.own). */
export function MyPerformance({ data }: { data: ReportDoctor | null | undefined }) {
  if (data === undefined) return <Skeleton className="h-48" />
  if (!data) return <p className="text-sm text-muted-foreground">Bu dönemde kayıt yok.</p>
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Kpi label="Yapılan tedavi" value={formatNumber(data.doneCount)} />
      <Kpi label="Ciro" value={formatMoney(data.charged)} />
      <Kpi label="Tedavi edilen hasta" value={formatNumber(data.treatedPatients)} />
      <Kpi
        label="Randevu"
        value={formatNumber(data.appointments)}
        hint={`${data.noShow} gelmedi`}
      />
      <Kpi
        label="Teklif kabul oranı"
        value={percentText(percent(data.acceptedCount, data.proposedCount))}
        hint={`${data.acceptedCount}/${data.proposedCount} plan`}
      />
      <Kpi label="Onaylanan teklif" value={formatMoney(data.acceptedValue)} />
      <Kpi label="Plana bağlı tahsilat" value={formatMoney(data.collectedOnPlans)} />
    </div>
  )
}
