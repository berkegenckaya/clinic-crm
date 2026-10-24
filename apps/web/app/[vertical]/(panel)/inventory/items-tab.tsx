"use client"

import { INVENTORY_CATEGORIES, type InventoryCategory, type InventoryItem } from "@clinic/contracts"
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ClipboardCheck,
  History,
  MoreHorizontal,
  Pencil,
  Power,
  Search,
} from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import {
  HistorySheet,
  ItemDialog,
  MovementDialog,
  type MoveKind,
} from "@/components/inventory/inventory-dialogs"
import { ListPager, usePages } from "@/components/list-pager"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { formatMoney } from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import { useVertical } from "@/components/vertical-provider"
import { formatDate } from "@/lib/format"
import { formatQuantity, INVENTORY_CATEGORY_LABELS, useRefreshInventory } from "@/lib/inventory"
import { cn } from "@/lib/utils"

const norm = (s: string) => s.toLocaleLowerCase("tr")

function Stat({ label, value, tone }: { label: string; value: string; tone?: "bad" }) {
  return (
    <Card className="gap-1 py-4">
      <CardContent className="grid gap-1 px-4">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className={cn("text-xl font-semibold tabular-nums", tone && "text-destructive")}>
          {value}
        </span>
      </CardContent>
    </Card>
  )
}

export function ItemsTab({
  items,
  lowOnly,
  setLowOnly,
  showInactive,
  setShowInactive,
}: {
  items: InventoryItem[] | undefined
  lowOnly: boolean
  setLowOnly: (v: boolean) => void
  showInactive: boolean
  setShowInactive: (v: boolean) => void
}) {
  const canWrite = useCan("inventory.write")
  const seesMoney = useCan("finance.read")
  const vet = useVertical() === "vet"
  const refresh = useRefreshInventory()
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState<InventoryCategory | "all">("all")
  const [editing, setEditing] = useState<InventoryItem | null>(null)
  const [moving, setMoving] = useState<{ item: InventoryItem; kind: MoveKind } | null>(null)
  const [history, setHistory] = useState<InventoryItem | null>(null)

  const q = norm(query.trim())
  const rows = (items ?? []).filter(
    (i) =>
      (!lowOnly || i.low) &&
      (category === "all" || i.category === category) &&
      (!q || norm(`${i.name} ${i.code ?? ""} ${i.supplier ?? ""}`).includes(q)),
  )
  const pages = usePages(rows, 20)
  const live = (items ?? []).filter((i) => i.isActive)
  const value = live.reduce((s, i) => s + Math.max(0, i.stock) * (i.unitCost ?? 0), 0)

  const toggleActive = async (i: InventoryItem) => {
    try {
      await api.patch(`/inventory/items/${i.id}`, { isActive: !i.isActive })
      refresh()
      toast.success(i.isActive ? "Malzeme pasife alındı" : "Malzeme yeniden kullanımda")
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  if (!items) return <Skeleton className="h-80" />

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Malzeme" value={String(live.length)} />
        <Stat
          label="Kritik seviyede"
          value={String(live.filter((i) => i.low).length)}
          tone={live.some((i) => i.low) ? "bad" : undefined}
        />
        <Stat
          label="Stokta yok"
          value={String(live.filter((i) => i.stock <= 0).length)}
          tone={live.some((i) => i.stock <= 0) ? "bad" : undefined}
        />
        {seesMoney ? (
          <Stat label="Stok değeri (son alış)" value={formatMoney(Math.round(value))} />
        ) : (
          <Stat label="Tedaviye bağlı" value={String(live.filter((i) => i.usedBy > 0).length)} />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Ad, kod, tedarikçi"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Malzeme ara"
          />
        </div>
        <Select value={category} onValueChange={(v) => setCategory(v as InventoryCategory | "all")}>
          <SelectTrigger className="w-44" aria-label="Kategori">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm kategoriler</SelectItem>
            {INVENTORY_CATEGORIES.filter((c) => vet || c !== "vaccine").map((c) => (
              <SelectItem key={c} value={c}>
                {INVENTORY_CATEGORY_LABELS[c]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={lowOnly} onCheckedChange={setLowOnly} />
          Yalnız kritik
        </label>
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={showInactive} onCheckedChange={setShowInactive} />
          Pasifler
        </label>
      </div>

      {rows.length ? (
        <Card className="py-2">
          <CardContent className="px-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Malzeme</TableHead>
                  <TableHead className="text-right">Stok</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Kritik seviye</TableHead>
                  {seesMoney ? (
                    <TableHead className="hidden text-right lg:table-cell">Birim maliyet</TableHead>
                  ) : null}
                  <TableHead className="hidden lg:table-cell">Son hareket</TableHead>
                  <TableHead className="w-0" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {pages.rows.map((i) => (
                  <TableRow key={i.id} className={cn(!i.isActive && "opacity-60")}>
                    <TableCell>
                      <button
                        type="button"
                        className="text-left font-medium hover:underline"
                        onClick={() => setHistory(i)}
                      >
                        {i.name}
                      </button>
                      <div className="text-xs text-muted-foreground">
                        {INVENTORY_CATEGORY_LABELS[i.category]}
                        {i.code ? ` · ${i.code}` : ""}
                        {i.usedBy ? ` · ${i.usedBy} tedavide` : ""}
                        {i.isActive ? "" : " · pasif"}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <span className={cn("font-medium tabular-nums", i.low && "text-destructive")}>
                        {formatQuantity(i.stock)}
                      </span>{" "}
                      <span className="text-xs text-muted-foreground">{i.unit}</span>
                      {i.low ? (
                        <div>
                          <Badge variant="destructive" className="mt-1">
                            {i.stock <= 0 ? "Bitti" : "Kritik"}
                          </Badge>
                        </div>
                      ) : null}
                      {i.byBranch.length > 1 ? (
                        <div className="text-xs text-muted-foreground">
                          {i.byBranch
                            .map((b) => `${b.branchName} ${formatQuantity(b.stock)}`)
                            .join(" · ")}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">
                      {i.minStock ? formatQuantity(i.minStock) : "—"}
                    </TableCell>
                    {seesMoney ? (
                      <TableCell className="hidden text-right tabular-nums lg:table-cell">
                        {i.unitCost === null ? "—" : formatMoney(i.unitCost)}
                      </TableCell>
                    ) : null}
                    <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                      {i.lastMovementAt ? formatDate(i.lastMovementAt) : "—"}
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {canWrite && i.isActive ? (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              className="hidden h-8 sm:inline-flex"
                              onClick={() => setMoving({ item: i, kind: "in" })}
                            >
                              <ArrowDownToLine /> Giriş
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="hidden h-8 sm:inline-flex"
                              onClick={() => setMoving({ item: i, kind: "out" })}
                            >
                              <ArrowUpFromLine /> Çıkış
                            </Button>
                          </>
                        ) : null}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="size-8"
                              aria-label="İşlemler"
                            >
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {canWrite && i.isActive ? (
                              <>
                                <DropdownMenuItem
                                  className="sm:hidden"
                                  onSelect={() => setMoving({ item: i, kind: "in" })}
                                >
                                  <ArrowDownToLine /> Giriş
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="sm:hidden"
                                  onSelect={() => setMoving({ item: i, kind: "out" })}
                                >
                                  <ArrowUpFromLine /> Çıkış / fire
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onSelect={() => setMoving({ item: i, kind: "count" })}
                                >
                                  <ClipboardCheck /> Sayım
                                </DropdownMenuItem>
                              </>
                            ) : null}
                            <DropdownMenuItem onSelect={() => setHistory(i)}>
                              <History /> Hareketler
                            </DropdownMenuItem>
                            {canWrite ? (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onSelect={() => setEditing(i)}>
                                  <Pencil /> Düzenle
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => toggleActive(i)}>
                                  <Power /> {i.isActive ? "Pasife al" : "Yeniden kullan"}
                                </DropdownMenuItem>
                              </>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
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
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>{items.length ? "Eşleşen malzeme yok" : "Henüz malzeme yok"}</EmptyTitle>
            <EmptyDescription>
              {items.length
                ? "Filtreleri değiştirin."
                : "Kullandığınız sarf malzemelerini ekleyin; tedavi kataloğuna bağlarsanız tedavi yapıldıkça stoktan düşer."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      {editing ? (
        <ItemDialog key={editing.id} item={editing} open onOpenChange={() => setEditing(null)} />
      ) : null}
      {moving ? (
        <MovementDialog
          key={`${moving.item.id}-${moving.kind}`}
          item={moving.item}
          kind={moving.kind}
          onOpenChange={() => setMoving(null)}
        />
      ) : null}
      <HistorySheet item={history} onOpenChange={(o) => !o && setHistory(null)} />
    </div>
  )
}
