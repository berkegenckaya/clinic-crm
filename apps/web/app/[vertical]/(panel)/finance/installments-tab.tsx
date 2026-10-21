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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api } from "@/lib/api"
import { formatMoney } from "@/lib/clinical"
import { csvMoney, exportCsv } from "@/lib/csv"
import { errorMessage } from "@/lib/errors"
import {
  dateInput,
  INSTALLMENT_LABELS,
  INSTALLMENT_STYLES,
  patientName,
  type InstallmentRow,
} from "@/lib/finance"
import { formatDate, formatPhone } from "@/lib/format"

type Window = "overdue" | "today" | "week" | "month" | "all"
const WINDOW_LABELS: Record<Window, string> = {
  overdue: "Gecikenler",
  today: "Bugün",
  week: "7 gün",
  month: "30 gün",
  all: "Tümü",
}

const plusDays = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return dateInput(d)
}

/** Every unpaid instalment by due date: who to call today, who is late (K-025). */
export function InstallmentsTab() {
  const list = useQuery({
    queryKey: ["finance", "installments"],
    queryFn: () => api.get<InstallmentRow[]>("/finance/installments"),
  })
  const [win, setWin] = useState<Window>("overdue")
  const [search, setSearch] = useState("")
  const [paying, setPaying] = useState<InstallmentRow | null>(null)

  const all = list.data ?? []
  const count = (w: Window) => all.filter((r) => inWindow(r, w)).length
  const rows = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("tr-TR")
    return (list.data ?? []).filter(
      (r) =>
        inWindow(r, win) &&
        (!q ||
          patientName(r.patient).toLocaleLowerCase("tr-TR").includes(q) ||
          String(r.patient.fileNo) === q),
    )
  }, [list.data, win, search])
  const pager = usePages(rows, 25)
  const left = rows.reduce((s, r) => s + r.amount - r.paid, 0)

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          value={win}
          onValueChange={(v) => v && setWin(v as Window)}
        >
          {(Object.keys(WINDOW_LABELS) as Window[]).map((w) => (
            <ToggleGroupItem key={w} value={w} className="px-3">
              {WINDOW_LABELS[w]}
              {list.data ? (
                <span className="ml-1 text-muted-foreground tabular-nums">{count(w)}</span>
              ) : null}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="relative w-full sm:w-56">
          <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Hasta adı veya dosya no"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Ara"
          />
        </div>
        <Button
          variant="outline"
          className="ml-auto"
          disabled={!rows.length}
          onClick={() =>
            exportCsv(
              "installments",
              "taksitler",
              [
                "Vade",
                "Dosya no",
                "Hasta",
                "Telefon",
                "Taksit",
                "Tutar",
                "Ödenen",
                "Kalan",
                "Durum",
              ],
              rows.map((r) => [
                new Date(`${r.dueDate}T12:00:00`).toLocaleDateString("tr-TR"),
                r.patient.fileNo,
                patientName(r.patient),
                formatPhone(r.patient.phoneE164),
                r.seq,
                csvMoney(r.amount),
                csvMoney(r.paid),
                csvMoney(r.amount - r.paid),
                INSTALLMENT_LABELS[r.status],
              ]),
            ).catch((e) => toast.error(errorMessage(e)))
          }
        >
          <Download /> Excel&apos;e aktar
        </Button>
      </div>
      <Card>
        <CardContent>
          {list.isPending ? (
            <Skeleton className="h-40" />
          ) : rows.length ? (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-32">Vade</TableHead>
                    <TableHead>Hasta</TableHead>
                    <TableHead className="text-right">Kalan</TableHead>
                    <TableHead className="hidden md:table-cell">Durum</TableHead>
                    <TableHead className="w-32" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pager.rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="tabular-nums">
                        {formatDate(`${r.dueDate}T12:00:00`)}
                        <div className="text-xs text-muted-foreground">{r.seq}. taksit</div>
                      </TableCell>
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
                        </div>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoney(r.amount - r.paid)}
                        {r.paid ? (
                          <div className="text-xs text-muted-foreground">
                            {formatMoney(r.amount)} taksitten
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <Badge variant="outline" className={INSTALLMENT_STYLES[r.status]}>
                          {INSTALLMENT_LABELS[r.status]}
                        </Badge>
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
                    <TableCell colSpan={2}>Toplam · {rows.length} taksit</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(left)}</TableCell>
                    <TableCell className="hidden md:table-cell" />
                    <TableCell />
                  </TableRow>
                </TableFooter>
              </Table>
              <ListPager {...pager} />
            </>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {all.length
                ? `${WINDOW_LABELS[win]}: ödenmemiş taksit yok.`
                : "Taksit planı olan hasta yok. Hastanın Finans sekmesinden “Taksit planı” ile oluşturulur."}
            </p>
          )}
        </CardContent>
      </Card>
      {paying ? (
        <PaymentDialog
          key={paying.id}
          patientId={paying.patient.id}
          patientName={patientName(paying.patient)}
          open
          onOpenChange={(o) => !o && setPaying(null)}
        />
      ) : null}
    </div>
  )
}

function inWindow(r: InstallmentRow, w: Window) {
  if (w === "all") return true
  if (w === "overdue") return r.status === "overdue"
  if (r.status === "overdue") return false
  const until = plusDays(w === "today" ? 0 : w === "week" ? 7 : 30)
  return r.dueDate <= until
}
