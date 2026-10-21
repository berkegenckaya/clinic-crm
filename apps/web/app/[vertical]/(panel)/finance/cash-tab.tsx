"use client"

import { useQuery } from "@tanstack/react-query"
import { PAYMENT_METHODS } from "@clinic/contracts"
import { ChevronLeft, ChevronRight } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { ListPager, usePages } from "@/components/list-pager"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { api, qs } from "@/lib/api"
import { timeOf } from "@/lib/calendar"
import { formatMoney } from "@/lib/clinical"
import {
  CATEGORY_LABELS,
  dateInput,
  METHOD_LABELS,
  patientName,
  signedAmount,
  type Expense,
  type Payment,
} from "@/lib/finance"
import { cn } from "@/lib/utils"

const shift = (day: string, n: number) => {
  const d = new Date(`${day}T12:00:00`)
  d.setDate(d.getDate() + n)
  return dateInput(d)
}

/** Gün sonu: what came in and went out today, per payment method. */
export function CashTab() {
  const [day, setDay] = useState(() => dateInput(new Date()))
  const from = new Date(`${day}T00:00:00`).toISOString()
  const to = new Date(`${shift(day, 1)}T00:00:00`).toISOString()
  const payments = useQuery({
    queryKey: ["finance", "payments", from, to, "all", false],
    queryFn: () => api.get<Payment[]>(`/payments${qs({ from, to, limit: 2000 })}`),
  })
  const expenses = useQuery({
    queryKey: ["finance", "expenses", day, day, "all"],
    queryFn: () => api.get<Expense[]>(`/expenses${qs({ from: day, to: day })}`),
  })
  const pays = payments.data ?? []
  const exps = expenses.data ?? []
  const pager = usePages(pays, 20)
  const perMethod = PAYMENT_METHODS.map((m) => {
    const of = pays.filter((p) => p.method === m)
    const inflow = of.filter((p) => p.kind === "payment").reduce((s, p) => s + p.amount, 0)
    const refund = of.filter((p) => p.kind === "refund").reduce((s, p) => s + p.amount, 0)
    const out = exps.filter((e) => e.method === m).reduce((s, e) => s + e.amount, 0)
    return { method: m, inflow, refund, out, net: inflow - refund - out }
  })
  const sum = (k: "inflow" | "refund" | "out" | "net") => perMethod.reduce((s, r) => s + r[k], 0)
  const today = dateInput(new Date())

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="icon"
          variant="outline"
          aria-label="Önceki gün"
          onClick={() => setDay(shift(day, -1))}
        >
          <ChevronLeft />
        </Button>
        <Input
          type="date"
          className="w-40"
          max={today}
          value={day}
          onChange={(e) => e.target.value && setDay(e.target.value)}
          aria-label="Gün"
        />
        <Button
          size="icon"
          variant="outline"
          aria-label="Sonraki gün"
          disabled={day >= today}
          onClick={() => setDay(shift(day, 1))}
        >
          <ChevronRight />
        </Button>
        {day !== today ? (
          <Button variant="ghost" onClick={() => setDay(today)}>
            Bugün
          </Button>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Gün sonu</CardTitle>
          <CardDescription>
            {new Date(`${day}T12:00:00`).toLocaleDateString("tr-TR", { dateStyle: "full" })} · iptal
            edilenler sayılmaz
          </CardDescription>
        </CardHeader>
        <CardContent>
          {payments.isPending || expenses.isPending ? (
            <Skeleton className="h-40" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Yöntem</TableHead>
                  <TableHead className="text-right">Tahsilat</TableHead>
                  <TableHead className="text-right">İade</TableHead>
                  <TableHead className="text-right">Gider</TableHead>
                  <TableHead className="text-right">Net</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {perMethod.map((r) => (
                  <TableRow key={r.method}>
                    <TableCell className="font-medium">
                      {METHOD_LABELS[r.method]}
                      {r.method === "cash" ? (
                        <div className="text-xs font-normal text-muted-foreground">
                          Kasada olması gereken
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(r.inflow)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(r.refund)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(r.out)}</TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-medium tabular-nums",
                        r.net < 0 && "text-destructive",
                      )}
                    >
                      {formatMoney(r.net)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell>Toplam</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatMoney(sum("inflow"))}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatMoney(sum("refund"))}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatMoney(sum("out"))}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatMoney(sum("net"))}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Günün hareketleri</CardTitle>
            <CardDescription>{pays.length} tahsilat / iade</CardDescription>
          </CardHeader>
          <CardContent>
            {pays.length ? (
              <>
                <ul className="grid gap-2 text-sm">
                  {pager.rows.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className="text-muted-foreground tabular-nums">
                          {timeOf(p.paidAt)}
                        </span>{" "}
                        <Link
                          href={`/patients/${p.patient.id}?tab=finance`}
                          className="hover:underline"
                        >
                          {patientName(p.patient)}
                        </Link>
                        <span className="text-muted-foreground"> · {METHOD_LABELS[p.method]}</span>
                      </span>
                      <span
                        className={cn(
                          "shrink-0 tabular-nums",
                          p.kind === "refund" ? "text-destructive" : "text-chart-2",
                        )}
                      >
                        {formatMoney(signedAmount(p))}
                      </span>
                    </li>
                  ))}
                </ul>
                <ListPager {...pager} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Bu gün tahsilat yok.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Günün giderleri</CardTitle>
            <CardDescription>{exps.length} kayıt</CardDescription>
          </CardHeader>
          <CardContent>
            {exps.length ? (
              <ul className="grid gap-2 text-sm">
                {exps.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate">
                      {CATEGORY_LABELS[e.category]}
                      {e.description ? (
                        <span className="text-muted-foreground"> · {e.description}</span>
                      ) : null}
                    </span>
                    <span className="shrink-0 tabular-nums">{formatMoney(e.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">Bu gün gider yok.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
