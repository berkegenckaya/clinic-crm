"use client"

import { useQuery } from "@tanstack/react-query"
import { PAYMENT_METHODS, type PaymentMethod } from "@clinic/contracts"
import { Ban, Download, MoreHorizontal, Printer } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { toast } from "sonner"
import { CancelPaymentDialog, receiptUrl } from "@/components/finance/payment-dialogs"
import { PeriodPicker, usePeriod } from "@/components/finance/period-picker"
import { ListPager, usePages } from "@/components/list-pager"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
import { useCan } from "@/hooks/use-me"
import { api, qs } from "@/lib/api"
import { formatMoney } from "@/lib/clinical"
import { csvDate, csvMoney, exportCsv } from "@/lib/csv"
import { errorMessage } from "@/lib/errors"
import { METHOD_LABELS, patientName, signedAmount, type Payment } from "@/lib/finance"
import { formatDateTime } from "@/lib/format"
import { cn } from "@/lib/utils"

export function PaymentsTab() {
  const canManage = useCan("finance.write")
  const p = usePeriod("this_month")
  const [method, setMethod] = useState<PaymentMethod | "all">("all")
  const [showCancelled, setShowCancelled] = useState(false)
  const [cancelling, setCancelling] = useState<Payment | null>(null)
  const payments = useQuery({
    queryKey: ["finance", "payments", p.range.from, p.range.to, method, showCancelled],
    queryFn: () =>
      api.get<Payment[]>(
        `/payments${qs({
          from: p.range.from,
          to: p.range.to,
          method: method === "all" ? undefined : method,
          includeCancelled: showCancelled ? "true" : undefined,
          limit: 2000,
        })}`,
      ),
  })
  const rows = payments.data ?? []
  const pager = usePages(rows, 25)
  const total = rows.filter((r) => !r.cancelledAt).reduce((s, r) => s + signedAmount(r), 0)

  async function exportRows() {
    try {
      await exportCsv(
        "payments",
        "tahsilatlar",
        [
          "Tarih",
          "Makbuz no",
          "Dosya no",
          "Hasta",
          "Tür",
          "Yöntem",
          "Tutar",
          "Plan",
          "Alan",
          "Durum",
        ],
        rows.map((r) => [
          csvDate(r.paidAt),
          r.receiptNo,
          r.patient.fileNo,
          patientName(r.patient),
          r.kind === "refund" ? "İade" : "Tahsilat",
          METHOD_LABELS[r.method],
          csvMoney(signedAmount(r)),
          r.planName,
          r.collectedByName,
          r.cancelledAt ? "İptal" : "",
        ]),
      )
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <PeriodPicker {...p} />
        <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod | "all")}>
          <SelectTrigger className="w-48" aria-label="Yöntem">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm yöntemler</SelectItem>
            {PAYMENT_METHODS.map((m) => (
              <SelectItem key={m} value={m}>
                {METHOD_LABELS[m]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant={showCancelled ? "secondary" : "outline"}
          onClick={() => setShowCancelled((v) => !v)}
        >
          İptalleri {showCancelled ? "gizle" : "göster"}
        </Button>
        <Button variant="outline" className="ml-auto" disabled={!rows.length} onClick={exportRows}>
          <Download /> Excel&apos;e aktar
        </Button>
      </div>
      <Card>
        <CardContent>
          {payments.isPending ? (
            <Skeleton className="h-40" />
          ) : rows.length ? (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tarih</TableHead>
                    <TableHead>Hasta</TableHead>
                    <TableHead className="hidden md:table-cell">Yöntem</TableHead>
                    <TableHead className="hidden lg:table-cell">Alan</TableHead>
                    <TableHead className="text-right">Tutar</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pager.rows.map((r) => (
                    <TableRow key={r.id} className={cn(r.cancelledAt && "text-muted-foreground")}>
                      <TableCell className="tabular-nums">
                        {formatDateTime(r.paidAt)}
                        <div className="text-xs text-muted-foreground">Makbuz #{r.receiptNo}</div>
                      </TableCell>
                      <TableCell>
                        <Link
                          href={`/patients/${r.patient.id}?tab=finance`}
                          className="font-medium hover:underline"
                        >
                          {patientName(r.patient)}
                        </Link>
                        <div className="text-xs text-muted-foreground">
                          #{r.patient.fileNo}
                          {r.planName ? ` · ${r.planName}` : null}
                        </div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {METHOD_LABELS[r.method]}
                        {r.kind === "refund" ? (
                          <Badge variant="outline" className="ml-2">
                            İade
                          </Badge>
                        ) : null}
                        {r.cancelledAt ? (
                          <Badge variant="outline" className="ml-2">
                            İptal
                          </Badge>
                        ) : null}
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        {r.collectedByName ?? "—"}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right tabular-nums",
                          r.cancelledAt && "line-through",
                          r.kind === "refund" && !r.cancelledAt && "text-destructive",
                        )}
                      >
                        {formatMoney(signedAmount(r))}
                      </TableCell>
                      <TableCell className="text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-7"
                              aria-label="İşlemler"
                            >
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem asChild>
                              <a href={receiptUrl(r)} target="_blank" rel="noopener">
                                <Printer /> Makbuz yazdır
                              </a>
                            </DropdownMenuItem>
                            {canManage && !r.cancelledAt ? (
                              <DropdownMenuItem
                                variant="destructive"
                                onSelect={() => setCancelling(r)}
                              >
                                <Ban /> İptal et
                              </DropdownMenuItem>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={2}>
                      Toplam · {rows.filter((r) => !r.cancelledAt).length} işlem
                    </TableCell>
                    <TableCell className="hidden md:table-cell" />
                    <TableCell className="hidden lg:table-cell" />
                    <TableCell className="text-right tabular-nums">{formatMoney(total)}</TableCell>
                    <TableCell />
                  </TableRow>
                </TableFooter>
              </Table>
              <ListPager {...pager} />
            </>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Bu dönemde tahsilat yok. Tahsilat hasta kartının Finans sekmesinden veya Borçlular
              listesinden alınır.
            </p>
          )}
        </CardContent>
      </Card>
      <CancelPaymentDialog payment={cancelling} onOpenChange={(o) => !o && setCancelling(null)} />
    </div>
  )
}
