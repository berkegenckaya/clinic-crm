"use client"

import type { ReportTreatments } from "@clinic/contracts"
import Link from "next/link"
import { ListPager, usePages } from "@/components/list-pager"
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
import { percent, percentText } from "@/lib/reports"
import { Bars, Kpi } from "./ui"

export function TreatmentsTab({ data }: { data: ReportTreatments | undefined }) {
  const pages = usePages(data?.top, 10)
  if (!data) return <Skeleton className="h-96" />
  const plan = (s: "draft" | "approved" | "rejected") =>
    data.plans.find((p) => p.status === s) ?? { count: 0, value: 0 }
  const proposed = data.plans.reduce((s, p) => s + p.count, 0)
  const done = data.top.reduce((s, t) => s + t.count, 0)
  const discount = data.top.reduce((s, t) => s + t.discount, 0)
  const charged = data.top.reduce((s, t) => s + t.charged, 0)

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Yapılan tedavi" value={done} hint={formatMoney(charged)} />
        <Kpi
          label="Verilen indirim"
          value={formatMoney(discount)}
          hint={`İndirim oranı: ${percentText(percent(discount, charged + discount))}`}
        />
        <Kpi
          label="Teklifler (dönemde yazılan)"
          value={`${plan("approved").count}/${proposed} onaylandı`}
          hint={`${plan("draft").count} bekliyor · ${plan("rejected").count} reddedildi`}
        />
        <Kpi
          label="Bekleyen onaylı iş (bugün)"
          value={formatMoney(data.pending.value)}
          hint={
            <Link href="/treatments" className="hover:underline">
              {data.pending.count} tedavi · {data.pending.patients} hasta
            </Link>
          }
        />
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Tedaviler</CardTitle>
            <CardDescription>Dönemde yapılanlar, ciroya göre</CardDescription>
          </CardHeader>
          <CardContent>
            {data.top.length ? (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Tedavi</TableHead>
                      <TableHead className="text-right">Adet</TableHead>
                      <TableHead className="hidden text-right sm:table-cell">Ortalama</TableHead>
                      <TableHead className="hidden text-right md:table-cell">İndirim</TableHead>
                      <TableHead className="text-right">Ciro</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pages.rows.map((t) => (
                      <TableRow key={t.name}>
                        <TableCell>
                          <span className="font-medium">{t.name}</span>
                          {t.category ? (
                            <div className="text-xs text-muted-foreground">{t.category}</div>
                          ) : null}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{t.count}</TableCell>
                        <TableCell className="hidden text-right tabular-nums sm:table-cell">
                          {formatMoney(Math.round(t.charged / t.count))}
                        </TableCell>
                        <TableCell className="hidden text-right tabular-nums md:table-cell">
                          {t.discount ? formatMoney(t.discount) : "—"}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {formatMoney(t.charged)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <ListPager {...pages} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Bu dönemde yapılan tedavi yok.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Kategoriler</CardTitle>
            <CardDescription>Katalog kategorisine göre ciro</CardDescription>
          </CardHeader>
          <CardContent>
            <Bars
              rows={data.byCategory.map((c) => ({
                label: c.category ?? "Katalog dışı",
                value: c.charged,
                hint: `${c.count} adet`,
              }))}
              format={formatMoney}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
