"use client"

import { useQuery } from "@tanstack/react-query"
import type { InventoryMovement, InventoryMovementKind } from "@clinic/contracts"
import { PeriodPicker, type usePeriod } from "@/components/finance/period-picker"
import { MovementBadge } from "@/components/inventory/inventory-dialogs"
import { ListPager, usePages } from "@/components/list-pager"
import { Card, CardContent } from "@/components/ui/card"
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
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { api, qs } from "@/lib/api"
import { formatQuantity, INVENTORY_KEY, MOVEMENT_LABELS } from "@/lib/inventory"
import { cn } from "@/lib/utils"
import { useState } from "react"

export const when = (iso: string) =>
  new Date(iso).toLocaleString("tr-TR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })

export function useMovements(range: { from: string; to: string }) {
  return useQuery({
    queryKey: [...INVENTORY_KEY, "movements", range.from, range.to],
    queryFn: () =>
      api.get<InventoryMovement[]>(
        `/inventory/movements${qs({ from: range.from, to: range.to, limit: "1000" })}`,
      ),
  })
}

export function MovementsTab({ period }: { period: ReturnType<typeof usePeriod> }) {
  const [kind, setKind] = useState<InventoryMovementKind | "all">("all")
  const moves = useMovements(period.range)
  const rows = (moves.data ?? []).filter((m) => kind === "all" || m.kind === kind)
  const pages = usePages(rows, 25)

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <PeriodPicker {...period} />
        <Select value={kind} onValueChange={(v) => setKind(v as InventoryMovementKind | "all")}>
          <SelectTrigger className="w-48" aria-label="Hareket türü">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm hareketler</SelectItem>
            {(Object.keys(MOVEMENT_LABELS) as InventoryMovementKind[]).map((k) => (
              <SelectItem key={k} value={k}>
                {MOVEMENT_LABELS[k]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {moves.isPending ? (
        <Skeleton className="h-64" />
      ) : rows.length ? (
        <Card className="py-2">
          <CardContent className="px-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tarih</TableHead>
                  <TableHead>Malzeme</TableHead>
                  <TableHead>Tür</TableHead>
                  <TableHead className="text-right">Miktar</TableHead>
                  <TableHead className="hidden md:table-cell">Açıklama</TableHead>
                  <TableHead className="hidden lg:table-cell">Kim</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pages.rows.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                      {when(m.createdAt)}
                    </TableCell>
                    <TableCell>
                      <span className="font-medium">{m.itemName}</span>
                      <div className="text-xs text-muted-foreground">{m.branchName}</div>
                    </TableCell>
                    <TableCell>
                      <MovementBadge kind={m.kind} />
                    </TableCell>
                    <TableCell
                      className={cn(
                        "text-right font-medium whitespace-nowrap tabular-nums",
                        m.quantity > 0 && "text-chart-2",
                      )}
                    >
                      {m.quantity > 0 ? "+" : ""}
                      {formatQuantity(m.quantity)}{" "}
                      <span className="text-xs font-normal text-muted-foreground">{m.unit}</span>
                    </TableCell>
                    <TableCell className="hidden max-w-64 truncate text-sm text-muted-foreground md:table-cell">
                      {[m.treatmentName, m.note, m.expenseId ? "Gidere işlendi" : null]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                      {m.memberName ?? "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="px-2">
              <ListPager {...pages} />
            </div>
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-muted-foreground">Bu dönemde hareket yok.</p>
      )}
    </div>
  )
}
