"use client"

import type { ReportPatients } from "@clinic/contracts"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { formatNumber, GENDER_LABELS, SOURCE_LABELS } from "@/lib/format"
import { AGE_GROUPS, percent, percentText } from "@/lib/reports"
import { Bars, Kpi } from "./ui"

export function PatientsTab({ data }: { data: ReportPatients | undefined }) {
  if (!data) return <Skeleton className="h-80" />
  const share = (n: number) => `${percentText(percent(n, data.newPatients))}`
  const byAge = [...data.byAge].sort(
    (a, b) =>
      (a.group === null ? 99 : AGE_GROUPS.indexOf(a.group)) -
      (b.group === null ? 99 : AGE_GROUPS.indexOf(b.group)),
  )
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Yeni hasta" value={formatNumber(data.newPatients)} />
        <Kpi
          label="Aktif hasta"
          value={formatNumber(data.active)}
          hint="Dönemde gelen ya da tedavi gören"
        />
        <Kpi
          label="Geri gelen hasta"
          value={formatNumber(data.active - data.activeNew)}
          hint="Aktiflerden dönem öncesi kayıtlı olanlar"
        />
        <Kpi
          label="Yeni kayıttan gelen"
          value={formatNumber(data.activeNew)}
          hint={`Yeni hastalarda gelme oranı: ${percentText(percent(data.activeNew, data.newPatients))}`}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Nereden geldi?</CardTitle>
            <CardDescription>Yeni hastaların kaynağı</CardDescription>
          </CardHeader>
          <CardContent>
            <Bars
              rows={data.bySource.map((s) => ({
                label: s.source ? (SOURCE_LABELS[s.source] ?? s.source) : "Belirtilmemiş",
                value: s.count,
                hint: share(s.count),
              }))}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Yaş grubu</CardTitle>
            <CardDescription>Yeni hastalar</CardDescription>
          </CardHeader>
          <CardContent>
            <Bars
              rows={byAge.map((a) => ({
                label: a.group ?? "Doğum tarihi yok",
                value: a.count,
                hint: share(a.count),
              }))}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Cinsiyet</CardTitle>
            <CardDescription>Yeni hastalar</CardDescription>
          </CardHeader>
          <CardContent>
            <Bars
              rows={data.byGender.map((g) => ({
                label: g.gender
                  ? (GENDER_LABELS[g.gender as keyof typeof GENDER_LABELS] ?? g.gender)
                  : "Belirtilmemiş",
                value: g.count,
                hint: share(g.count),
              }))}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
