"use client"

import { useQuery } from "@tanstack/react-query"
import type { InventoryItem, TreatmentMaterialLink } from "@clinic/contracts"
import { Pencil, Plus, Search, Trash2 } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { ListPager, usePages } from "@/components/list-pager"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import type { CatalogItem } from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import { formatQuantity, parseQuantity, useMaterials, useRefreshInventory } from "@/lib/inventory"

type Row = { itemId: string; quantity: string }

function MaterialsDialog({
  treatment,
  links,
  items,
  onOpenChange,
}: {
  treatment: CatalogItem
  links: TreatmentMaterialLink[]
  items: InventoryItem[]
  onOpenChange: (o: boolean) => void
}) {
  const refresh = useRefreshInventory()
  const [rows, setRows] = useState<Row[]>(
    links.length
      ? links.map((l) => ({ itemId: l.itemId, quantity: formatQuantity(l.quantity) }))
      : [{ itemId: "", quantity: "1" }],
  )
  const [saving, setSaving] = useState(false)
  const filled = rows.filter((r) => r.itemId)
  const valid =
    filled.every((r) => (parseQuantity(r.quantity) ?? 0) > 0) &&
    new Set(filled.map((r) => r.itemId)).size === filled.length
  const set = (k: number, patch: Partial<Row>) =>
    setRows((rs) => rs.map((r, i) => (i === k ? { ...r, ...patch } : r)))
  const unit = (id: string) => items.find((i) => i.id === id)?.unit ?? ""

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{treatment.name}</DialogTitle>
          <DialogDescription>
            Bu tedavi her yapıldığında (diş başına) stoktan düşecek malzemeler.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!valid) return
            setSaving(true)
            try {
              await api.put(`/treatment-catalog/${treatment.id}/materials`, {
                materials: filled.map((r) => ({
                  itemId: r.itemId,
                  quantity: parseQuantity(r.quantity)!,
                })),
              })
              refresh()
              toast.success("Malzemeler kaydedildi")
              onOpenChange(false)
            } catch (err) {
              toast.error(errorMessage(err))
            } finally {
              setSaving(false)
            }
          }}
        >
          {rows.map((r, k) => (
            <div key={k} className="flex items-center gap-2">
              <Select value={r.itemId} onValueChange={(v) => set(k, { itemId: v })}>
                <SelectTrigger className="min-w-0 flex-1" aria-label="Malzeme">
                  <SelectValue placeholder="Malzeme seçin" />
                </SelectTrigger>
                <SelectContent>
                  {items.map((i) => (
                    <SelectItem key={i.id} value={i.id}>
                      {i.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                className="w-20"
                inputMode="decimal"
                aria-label="Miktar"
                value={r.quantity}
                onChange={(e) => set(k, { quantity: e.target.value })}
                aria-invalid={!!r.itemId && !(parseQuantity(r.quantity) ?? 0)}
              />
              <span className="w-14 truncate text-xs text-muted-foreground">{unit(r.itemId)}</span>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-8"
                aria-label="Kaldır"
                onClick={() => setRows((rs) => rs.filter((_, i) => i !== k))}
              >
                <Trash2 />
              </Button>
            </div>
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="justify-self-start"
            disabled={rows.length >= 30}
            onClick={() => setRows((rs) => [...rs, { itemId: "", quantity: "1" }])}
          >
            <Plus /> Malzeme ekle
          </Button>
          <DialogFooter className="mt-3">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={!valid || saving}>
              Kaydet
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Which materials each catalogue treatment uses (K-031). */
export function MaterialsTab({ items }: { items: InventoryItem[] | undefined }) {
  const canWrite = useCan("inventory.write")
  const catalog = useQuery({
    queryKey: ["treatment-catalog"],
    queryFn: () => api.get<CatalogItem[]>("/treatment-catalog"),
  })
  const links = useMaterials()
  const [query, setQuery] = useState("")
  const [linkedOnly, setLinkedOnly] = useState(false)
  const [editing, setEditing] = useState<CatalogItem | null>(null)
  const byCatalog = new Map<string, TreatmentMaterialLink[]>()
  for (const l of links.data ?? [])
    byCatalog.set(l.catalogId, [...(byCatalog.get(l.catalogId) ?? []), l])
  const q = query.trim().toLocaleLowerCase("tr")
  const rows = (catalog.data ?? []).filter(
    (c) =>
      c.isActive &&
      (!linkedOnly || byCatalog.has(c.id)) &&
      (!q || `${c.name} ${c.category}`.toLocaleLowerCase("tr").includes(q)),
  )
  const pages = usePages(rows, 15)
  const active = (items ?? []).filter((i) => i.isActive)

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tedavi malzemeleri</CardTitle>
        <CardDescription>
          Tedavi &quot;yapıldı&quot; işaretlenince bağlı malzemeler kliniğin ilk şubesinin stoğundan
          düşer; geri alınınca iade edilir.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder="Tedavi ara"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Tedavi ara"
            />
          </div>
          <Button
            variant={linkedOnly ? "secondary" : "outline"}
            size="sm"
            onClick={() => setLinkedOnly((v) => !v)}
          >
            {linkedOnly ? "Tümünü göster" : "Yalnız bağlı olanlar"}
          </Button>
        </div>
        {catalog.isPending || links.isPending ? (
          <Skeleton className="h-48" />
        ) : rows.length ? (
          <>
            <ul className="divide-y">
              {pages.rows.map((c) => {
                const used = byCatalog.get(c.id) ?? []
                return (
                  <li key={c.id} className="flex items-center gap-3 py-2.5">
                    <div className="grid min-w-0 flex-1 gap-1">
                      <span className="text-sm font-medium">{c.name}</span>
                      <div className="flex flex-wrap gap-1">
                        {used.length ? (
                          used.map((u) => (
                            <Badge key={u.itemId} variant="secondary" className="font-normal">
                              {u.itemName} · {formatQuantity(u.quantity)} {u.unit}
                            </Badge>
                          ))
                        ) : (
                          <span className="text-xs text-muted-foreground">{c.category}</span>
                        )}
                      </div>
                    </div>
                    {canWrite ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8"
                        disabled={!active.length}
                        onClick={() => setEditing(c)}
                      >
                        <Pencil /> {used.length ? "Düzenle" : "Malzeme bağla"}
                      </Button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
            <ListPager {...pages} />
          </>
        ) : (
          <p className="text-sm text-muted-foreground">
            {catalog.data?.length
              ? "Eşleşen tedavi yok."
              : "Tedavi kataloğu boş: Klinik ayarları → Tedavi kataloğu."}
          </p>
        )}
        {!active.length && canWrite ? (
          <p className="text-sm text-muted-foreground">
            Bağlamak için önce Malzemeler sekmesinden malzeme ekleyin.
          </p>
        ) : null}
      </CardContent>
      {editing ? (
        <MaterialsDialog
          key={editing.id}
          treatment={editing}
          links={byCatalog.get(editing.id) ?? []}
          items={active}
          onOpenChange={() => setEditing(null)}
        />
      ) : null}
    </Card>
  )
}
