"use client"

import { useQuery } from "@tanstack/react-query"
import { Download } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { useRefreshFinance } from "@/components/finance/payment-dialogs"
import { PeriodPicker, usePeriod } from "@/components/finance/period-picker"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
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
import { csvMoney, exportCsv } from "@/lib/csv"
import { errorMessage } from "@/lib/errors"
import { type Earning } from "@/lib/finance"
import { ROLE_LABELS } from "@/lib/format"

const pctText = (bp: number | null) =>
  bp === null ? "—" : `%${(bp / 100).toLocaleString("tr-TR", { maximumFractionDigits: 2 })}`

function RateEditor({ row }: { row: Earning }) {
  const refresh = useRefreshFinance()
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState("")
  const n = Number(value.replace(",", "."))
  const valid = value.trim() === "" || (Number.isFinite(n) && n >= 0 && n <= 100)
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) setValue(row.rateBp === null ? "" : String(row.rateBp / 100).replace(".", ","))
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="rounded px-1 tabular-nums underline decoration-dotted underline-offset-4 hover:bg-accent"
          aria-label="Hakediş oranını değiştir"
        >
          {pctText(row.rateBp)}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56" align="end">
        <form
          className="grid gap-2"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!valid) return
            try {
              await api.patch(`/finance/commissions/${row.membershipId}`, {
                rateBp: value.trim() === "" ? null : Math.round(n * 100),
              })
              refresh()
              toast.success("Oran kaydedildi")
              setOpen(false)
            } catch (err) {
              toast.error(errorMessage(err))
            }
          }}
        >
          <Input
            autoFocus
            inputMode="decimal"
            placeholder="Örn. 30 (boş = yok)"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label="Oran (%)"
            aria-invalid={!valid}
          />
          <Button type="submit" size="sm" disabled={!valid}>
            Kaydet
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  )
}

/** Hekim hakedişi: net performed amount × the doctor's rate (K-024). */
export function EarningsTab() {
  const canManage = useCan("finance.write")
  const p = usePeriod("this_month")
  const earnings = useQuery({
    queryKey: ["finance", "earnings", p.range.from, p.range.to],
    queryFn: () =>
      api.get<Earning[]>(`/finance/earnings${qs({ from: p.range.from, to: p.range.to })}`),
  })
  const rows = earnings.data ?? []
  const total = rows.reduce((s, r) => s + r.total, 0)
  const commission = rows.reduce((s, r) => s + (r.commission ?? 0), 0)

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <PeriodPicker {...p} />
        <Button
          variant="outline"
          className="ml-auto"
          disabled={!rows.length}
          onClick={() =>
            exportCsv(
              "earnings",
              "hakedis",
              [
                "Hekim",
                "Rol",
                "Tedavi sayısı",
                "Liste fiyatı",
                "Net (indirim sonrası)",
                "Oran %",
                "Hakediş",
              ],
              rows.map((r) => [
                r.fullName,
                ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role,
                r.count,
                csvMoney(r.gross),
                csvMoney(r.total),
                r.rateBp === null ? "" : r.rateBp / 100,
                r.commission === null ? "" : csvMoney(r.commission),
              ]),
            ).catch((e) => toast.error(errorMessage(e)))
          }
        >
          <Download /> Excel&apos;e aktar
        </Button>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Hekim hakedişi</CardTitle>
          <CardDescription>
            Dönemde yapılan tedavilerin indirim sonrası tutarı × hekimin oranı. Tedavi, planın
            sorumlu hekimine (yoksa işaretleyene) yazılır.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {earnings.isPending ? (
            <Skeleton className="h-32" />
          ) : rows.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Hekim</TableHead>
                  <TableHead className="text-right">Tedavi</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Liste fiyatı</TableHead>
                  <TableHead className="text-right">Net</TableHead>
                  <TableHead className="text-right">Oran</TableHead>
                  <TableHead className="text-right">Hakediş</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.membershipId}>
                    <TableCell>
                      <span className="font-medium">{r.fullName}</span>
                      <div className="text-xs text-muted-foreground">
                        {ROLE_LABELS[r.role as keyof typeof ROLE_LABELS] ?? r.role}
                        {r.isActive ? null : " · pasif"}
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.count}</TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">
                      {formatMoney(r.gross)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatMoney(r.total)}
                    </TableCell>
                    <TableCell className="text-right">
                      {canManage ? <RateEditor row={r} /> : pctText(r.rateBp)}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">
                      {r.commission === null ? "—" : formatMoney(r.commission)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell>Toplam</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {rows.reduce((s, r) => s + r.count, 0)}
                  </TableCell>
                  <TableCell className="hidden md:table-cell" />
                  <TableCell className="text-right tabular-nums">{formatMoney(total)}</TableCell>
                  <TableCell />
                  <TableCell className="text-right tabular-nums">
                    {formatMoney(commission)}
                  </TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">Hekim yok.</p>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
