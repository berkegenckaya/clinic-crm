"use client"

import { useQuery } from "@tanstack/react-query"
import { Download, Phone, Plus, Search } from "lucide-react"
import Link from "next/link"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { PaymentDialog } from "@/components/finance/payment-dialogs"
import { ListPager, usePages } from "@/components/list-pager"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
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
import { api } from "@/lib/api"
import { formatMoney } from "@/lib/clinical"
import { csvDate, csvMoney, exportCsv } from "@/lib/csv"
import { errorMessage } from "@/lib/errors"
import { daysSince, patientName, type Debtor } from "@/lib/finance"
import { formatDate, formatPhone } from "@/lib/format"

type Filter = "all" | "30" | "90" | "overdue"
const FILTER_LABELS: Record<Filter, string> = {
  all: "Tüm borçlular",
  "30": "30+ gündür borçlu",
  "90": "90+ gündür borçlu",
  overdue: "Taksiti gecikenler",
}
type Sort = "balance" | "oldest" | "name"
const SORT_LABELS: Record<Sort, string> = {
  balance: "Borç (yüksek)",
  oldest: "En eski borç",
  name: "Ad",
}

function AgeBadge({ days }: { days: number | null }) {
  if (days === null) return null
  const cls =
    days >= 90
      ? "border-destructive/40 bg-destructive/10 text-destructive"
      : days >= 30
        ? "border-chart-3/40 bg-chart-3/10 text-chart-3"
        : ""
  return (
    <Badge variant="outline" className={cls}>
      {days < 1 ? "Bugün" : `${days} gün`}
    </Badge>
  )
}

export function DebtorsTab() {
  const debtors = useQuery({
    queryKey: ["finance", "debtors"],
    queryFn: () => api.get<Debtor[]>("/finance/debtors"),
  })
  const [search, setSearch] = useState("")
  const [filter, setFilter] = useState<Filter>("all")
  const [sort, setSort] = useState<Sort>("balance")
  const [paying, setPaying] = useState<Debtor | null>(null)

  const rows = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("tr-TR")
    const list = (debtors.data ?? []).filter((d) => {
      const age = daysSince(d.oldestDebtAt) ?? 0
      if (filter === "30" && age < 30) return false
      if (filter === "90" && age < 90) return false
      if (filter === "overdue" && !d.overdue) return false
      return (
        !q ||
        patientName(d.patient).toLocaleLowerCase("tr-TR").includes(q) ||
        String(d.patient.fileNo) === q
      )
    })
    return list.sort((a, b) =>
      sort === "balance"
        ? b.balance - a.balance
        : sort === "oldest"
          ? (a.oldestDebtAt ?? "").localeCompare(b.oldestDebtAt ?? "")
          : patientName(a.patient).localeCompare(patientName(b.patient), "tr"),
    )
  }, [debtors.data, search, filter, sort])
  const pager = usePages(rows, 25)
  const total = rows.reduce((s, r) => s + r.balance, 0)

  async function exportRows() {
    try {
      await exportCsv(
        "debtors",
        "borclular",
        [
          "Dosya no",
          "Hasta",
          "Telefon",
          "Yapılan",
          "Ödenen",
          "Borç",
          "En eski borç",
          "Son ödeme",
          "Geciken taksit",
        ],
        rows.map((r) => [
          r.patient.fileNo,
          patientName(r.patient),
          formatPhone(r.patient.phoneE164),
          csvMoney(r.charged),
          csvMoney(r.paid),
          csvMoney(r.balance),
          csvDate(r.oldestDebtAt),
          csvDate(r.lastPaymentAt),
          r.overdue ? csvMoney(r.overdue.amount) : "",
        ]),
      )
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Hasta adı veya dosya no"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Ara"
          />
        </div>
        <Select value={filter} onValueChange={(v) => setFilter(v as Filter)}>
          <SelectTrigger className="w-48" aria-label="Filtre">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(FILTER_LABELS) as Filter[]).map((f) => (
              <SelectItem key={f} value={f}>
                {FILTER_LABELS[f]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={sort} onValueChange={(v) => setSort(v as Sort)}>
          <SelectTrigger className="w-40" aria-label="Sıralama">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(SORT_LABELS) as Sort[]).map((s) => (
              <SelectItem key={s} value={s}>
                {SORT_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" className="ml-auto" disabled={!rows.length} onClick={exportRows}>
          <Download /> Excel&apos;e aktar
        </Button>
      </div>
      <Card>
        <CardContent>
          {debtors.isPending ? (
            <Skeleton className="h-40" />
          ) : rows.length ? (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Hasta</TableHead>
                    <TableHead className="text-right">Borç</TableHead>
                    <TableHead className="hidden md:table-cell">Borç yaşı</TableHead>
                    <TableHead className="hidden lg:table-cell">Son ödeme</TableHead>
                    <TableHead className="w-32" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pager.rows.map((r) => (
                    <TableRow key={r.patient.id}>
                      <TableCell>
                        <Link
                          href={`/patients/${r.patient.id}?tab=finance`}
                          className="font-medium hover:underline"
                        >
                          {patientName(r.patient)}
                        </Link>
                        <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                          <span>#{r.patient.fileNo}</span>
                          {r.patient.phoneE164 ? (
                            <a
                              href={`tel:${r.patient.phoneE164}`}
                              className="inline-flex items-center gap-1 hover:text-foreground"
                            >
                              <Phone className="size-3" /> {formatPhone(r.patient.phoneE164)}
                            </a>
                          ) : null}
                          {r.overdue ? (
                            <span className="text-destructive">
                              {r.overdue.count} taksit gecikti ({formatMoney(r.overdue.amount)})
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-right font-medium text-destructive tabular-nums">
                        {formatMoney(r.balance)}
                        <div className="text-xs font-normal text-muted-foreground">
                          {formatMoney(r.charged)} yapılan
                        </div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <AgeBadge days={daysSince(r.oldestDebtAt)} />
                      </TableCell>
                      <TableCell className="hidden tabular-nums lg:table-cell">
                        {r.lastPaymentAt ? formatDate(r.lastPaymentAt) : "Hiç ödeme yok"}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="outline" onClick={() => setPaying(r)}>
                          <Plus /> Tahsilat
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell>Toplam · {rows.length} hasta</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(total)}</TableCell>
                    <TableCell className="hidden md:table-cell" />
                    <TableCell className="hidden lg:table-cell" />
                    <TableCell />
                  </TableRow>
                </TableFooter>
              </Table>
              <ListPager {...pager} />
            </>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {debtors.data?.length ? "Filtreye uyan borçlu yok." : "Borcu olan hasta yok."}
            </p>
          )}
        </CardContent>
      </Card>
      {paying ? (
        <PaymentDialog
          key={paying.patient.id}
          patientId={paying.patient.id}
          patientName={patientName(paying.patient)}
          open
          onOpenChange={(o) => !o && setPaying(null)}
        />
      ) : null}
    </div>
  )
}
