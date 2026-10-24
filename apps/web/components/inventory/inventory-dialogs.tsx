"use client"

import { useQuery } from "@tanstack/react-query"
import {
  INVENTORY_CATEGORIES,
  type InventoryCategory,
  type InventoryItem,
  type InventoryMovement,
} from "@clinic/contracts"
import { useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { ListPager, usePages } from "@/components/list-pager"
import { useVertical } from "@/components/vertical-provider"
import { useVaccineTypes } from "@/components/vet/vaccination-dialog"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { formatMoney, moneyInput, parseMoney } from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import {
  formatQuantity,
  INVENTORY_CATEGORY_LABELS,
  INVENTORY_KEY,
  MOVEMENT_LABELS,
  parseQuantity,
  UNIT_SUGGESTIONS,
  useRefreshInventory,
} from "@/lib/inventory"
import type { Branch } from "@/lib/types"
import { cn } from "@/lib/utils"
import { formatDate } from "@/lib/format"

const NO_TYPE = "__none"

/** New material or its card. */
export function ItemDialog({
  item,
  open,
  onOpenChange,
}: {
  item: InventoryItem | null
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const refresh = useRefreshInventory()
  const seesMoney = useCan("finance.read")
  const vet = useVertical() === "vet"
  // Vet (K-050): the product is given as an application type, e.g. Nobivac → Karma.
  const types = useVaccineTypes(vet)
  const [vaccineTypeId, setVaccineTypeId] = useState(item?.vaccineTypeId ?? NO_TYPE)
  const [name, setName] = useState(item?.name ?? "")
  const [category, setCategory] = useState<InventoryCategory>(item?.category ?? "consumable")
  const [unit, setUnit] = useState(item?.unit ?? "adet")
  const [minStock, setMinStock] = useState(item ? formatQuantity(item.minStock) : "")
  const [cost, setCost] = useState(item ? moneyInput(item.unitCost) : "")
  const [supplier, setSupplier] = useState(item?.supplier ?? "")
  const [code, setCode] = useState(item?.code ?? "")
  const [notes, setNotes] = useState(item?.notes ?? "")
  const [saving, setSaving] = useState(false)
  const min = minStock.trim() ? parseQuantity(minStock) : 0
  const unitCost = cost.trim() ? parseMoney(cost) : null
  const valid = !!name.trim() && !!unit.trim() && min !== null && (!cost.trim() || !!unitCost)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{item ? "Malzemeyi düzenle" : "Yeni malzeme"}</DialogTitle>
          <DialogDescription>
            Kritik seviyeye inince Bildirimler&apos;de uyarı çıkar.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!valid) return
            setSaving(true)
            const clear = (v: string) => v.trim() || (item ? null : undefined)
            const body = {
              name: name.trim(),
              category,
              unit: unit.trim(),
              minStock: min ?? 0,
              ...(seesMoney ? { unitCost: unitCost ?? (item ? null : undefined) } : {}),
              supplier: clear(supplier),
              code: clear(code),
              notes: clear(notes),
              ...(vet
                ? {
                    vaccineTypeId:
                      vaccineTypeId === NO_TYPE ? (item ? null : undefined) : vaccineTypeId,
                  }
                : {}),
            }
            try {
              if (item) await api.patch(`/inventory/items/${item.id}`, body)
              else await api.post("/inventory/items", body)
              refresh()
              toast.success(item ? "Malzeme güncellendi" : "Malzeme eklendi")
              onOpenChange(false)
            } catch (err) {
              toast.error(errorMessage(err))
            } finally {
              setSaving(false)
            }
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="inv-name">Ad</FieldLabel>
              <Input
                id="inv-name"
                autoFocus
                maxLength={200}
                placeholder={
                  vet ? "Örn. Nobivac Tricat, Parol" : "Örn. Kompozit A2, Lidokain kartuş"
                }
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel>Kategori</FieldLabel>
                <Select value={category} onValueChange={(v) => setCategory(v as InventoryCategory)}>
                  <SelectTrigger className="w-full" aria-label="Kategori">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INVENTORY_CATEGORIES.filter((c) => vet || c !== "vaccine").map((c) => (
                      <SelectItem key={c} value={c}>
                        {INVENTORY_CATEGORY_LABELS[c]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="inv-unit">Birim</FieldLabel>
                <Input
                  id="inv-unit"
                  list="inv-units"
                  maxLength={20}
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                />
                <datalist id="inv-units">
                  {UNIT_SUGGESTIONS.map((u) => (
                    <option key={u} value={u} />
                  ))}
                </datalist>
              </Field>
            </div>
            {vet ? (
              <Field>
                <FieldLabel>Uygulama türü</FieldLabel>
                <Select value={vaccineTypeId} onValueChange={setVaccineTypeId}>
                  <SelectTrigger className="w-full" aria-label="Uygulama türü">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_TYPE}>Yok</SelectItem>
                    {(types.data ?? []).map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>
                  Uygulama yaparken ürün seçilince tür, doz ve sonraki tarih buradan gelir; stoktan
                  düşer.
                </FieldDescription>
              </Field>
            ) : null}
            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel htmlFor="inv-min">Kritik seviye</FieldLabel>
                <Input
                  id="inv-min"
                  inputMode="decimal"
                  placeholder="0 = uyarma"
                  value={minStock}
                  onChange={(e) => setMinStock(e.target.value)}
                  aria-invalid={min === null}
                />
              </Field>
              {seesMoney ? (
                <Field>
                  <FieldLabel htmlFor="inv-cost">Birim maliyet (₺)</FieldLabel>
                  <Input
                    id="inv-cost"
                    inputMode="decimal"
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                    aria-invalid={!!cost.trim() && !unitCost}
                  />
                </Field>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel htmlFor="inv-supplier">Tedarikçi</FieldLabel>
                <Input
                  id="inv-supplier"
                  maxLength={200}
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="inv-code">Kod / barkod</FieldLabel>
                <Input
                  id="inv-code"
                  maxLength={100}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="inv-notes">Not</FieldLabel>
              <Textarea
                id="inv-notes"
                rows={2}
                maxLength={1000}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-6">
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

export type MoveKind = "in" | "out" | "count"

/** Purchase, waste or stock take for one material. */
export function MovementDialog({
  item,
  kind: initialKind,
  onOpenChange,
}: {
  item: InventoryItem | null
  kind: MoveKind
  onOpenChange: (o: boolean) => void
}) {
  const refresh = useRefreshInventory()
  const seesMoney = useCan("finance.read")
  const canExpense = useCan("finance.write")
  const vet = useVertical() === "vet"
  const branches = useQuery({
    queryKey: ["branches"],
    queryFn: () => api.get<Branch[]>("/branches"),
  })
  const active = (branches.data ?? []).filter((b) => b.isActive)
  const [kind, setKind] = useState<MoveKind>(initialKind)
  const [branchId, setBranchId] = useState<string>("")
  const [quantity, setQuantity] = useState("")
  const [cost, setCost] = useState(item ? moneyInput(item.unitCost) : "")
  const [expense, setExpense] = useState(false)
  const [note, setNote] = useState("")
  const [lotNo, setLotNo] = useState("")
  const [expiresOn, setExpiresOn] = useState("")
  const [saving, setSaving] = useState(false)
  if (!item) return null

  const branch = branchId || active[0]?.id
  const current =
    item.byBranch.find((b) => b.branchId === branch)?.stock ?? (active.length > 1 ? 0 : item.stock)
  const q = parseQuantity(quantity)
  const unitCost = cost.trim() ? parseMoney(cost) : null
  const valid = q !== null && (kind === "count" ? q !== current : q > 0) && (!expense || !!unitCost)
  const after = q === null ? null : kind === "in" ? current + q : kind === "out" ? current - q : q

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{item.name}</DialogTitle>
          <DialogDescription>
            Şu an {formatQuantity(current)} {item.unit}
            {active.length > 1 ? " (seçili şubede)" : ""}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!valid || q === null) return
            setSaving(true)
            try {
              await api.post("/inventory/movements", {
                itemId: item.id,
                kind,
                quantity: q,
                branchId: branch,
                unitCost: kind === "in" && seesMoney && unitCost ? unitCost : undefined,
                recordExpense: kind === "in" && expense ? true : undefined,
                lotNo: kind === "in" ? lotNo.trim() || undefined : undefined,
                expiresOn: kind === "in" ? expiresOn || undefined : undefined,
                note: note.trim() || undefined,
              })
              refresh()
              toast.success(
                kind === "count"
                  ? "Sayım kaydedildi"
                  : kind === "in"
                    ? "Giriş yapıldı"
                    : "Çıkış yapıldı",
              )
              onOpenChange(false)
            } catch (err) {
              toast.error(errorMessage(err))
            } finally {
              setSaving(false)
            }
          }}
        >
          <FieldGroup>
            <ToggleGroup
              type="single"
              variant="outline"
              className="w-full"
              value={kind}
              onValueChange={(v) => v && setKind(v as MoveKind)}
            >
              <ToggleGroupItem value="in" className="flex-1">
                Giriş
              </ToggleGroupItem>
              <ToggleGroupItem value="out" className="flex-1">
                Çıkış / fire
              </ToggleGroupItem>
              <ToggleGroupItem value="count" className="flex-1">
                Sayım
              </ToggleGroupItem>
            </ToggleGroup>
            {active.length > 1 ? (
              <Field>
                <FieldLabel>Şube</FieldLabel>
                <Select value={branch} onValueChange={setBranchId}>
                  <SelectTrigger className="w-full" aria-label="Şube">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {active.map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {b.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            ) : null}
            <Field>
              <FieldLabel htmlFor="mv-qty">
                {kind === "count" ? `Sayılan miktar (${item.unit})` : `Miktar (${item.unit})`}
              </FieldLabel>
              <Input
                id="mv-qty"
                autoFocus
                inputMode="decimal"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                aria-invalid={!!quantity && q === null}
              />
              {after !== null ? (
                <FieldDescription className={cn(after < 0 && "text-destructive")}>
                  Sonrası: {formatQuantity(after)} {item.unit}
                  {kind === "count" && q === current ? " · stok zaten bu kadar" : ""}
                </FieldDescription>
              ) : null}
            </Field>
            {kind === "in" && seesMoney ? (
              <Field>
                <FieldLabel htmlFor="mv-cost">Birim alış fiyatı (₺)</FieldLabel>
                <Input
                  id="mv-cost"
                  inputMode="decimal"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  aria-invalid={!!cost.trim() && !unitCost}
                />
                {unitCost && q ? (
                  <FieldDescription>
                    Toplam {formatMoney(Math.round(unitCost * q))}
                  </FieldDescription>
                ) : null}
              </Field>
            ) : null}
            {kind === "in" && vet ? (
              <div className="grid grid-cols-2 gap-4">
                <Field>
                  <FieldLabel htmlFor="mv-lot">Lot / seri no</FieldLabel>
                  <Input
                    id="mv-lot"
                    maxLength={60}
                    value={lotNo}
                    onChange={(e) => setLotNo(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="mv-exp">Son kullanma</FieldLabel>
                  <Input
                    id="mv-exp"
                    type="date"
                    value={expiresOn}
                    onChange={(e) => setExpiresOn(e.target.value)}
                  />
                </Field>
              </div>
            ) : null}
            {kind === "in" && canExpense ? (
              <Field orientation="horizontal">
                <Checkbox
                  id="mv-expense"
                  checked={expense}
                  onCheckedChange={(c) => setExpense(c === true)}
                />
                <FieldLabel htmlFor="mv-expense" className="font-normal">
                  Finans → Giderler&apos;e de kaydet (Malzeme)
                </FieldLabel>
              </Field>
            ) : null}
            <Field>
              <FieldLabel htmlFor="mv-note">Not</FieldLabel>
              <Input
                id="mv-note"
                maxLength={500}
                placeholder={kind === "out" ? "Örn. son kullanma tarihi geçti" : "Örn. fatura no"}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-6">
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

export function MovementBadge({ kind }: { kind: InventoryMovement["kind"] }) {
  return (
    <Badge variant={kind === "in" ? "secondary" : kind === "use" ? "outline" : "outline"}>
      {MOVEMENT_LABELS[kind]}
    </Badge>
  )
}

const when = (iso: string) =>
  new Date(iso).toLocaleString("tr-TR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })

/** One material's ledger in a side panel. */
export function HistorySheet({
  item,
  onOpenChange,
}: {
  item: InventoryItem | null
  onOpenChange: (o: boolean) => void
}) {
  const moves = useQuery({
    queryKey: [...INVENTORY_KEY, "movements", "item", item?.id],
    queryFn: () => api.get<InventoryMovement[]>(`/inventory/movements?itemId=${item!.id}`),
    enabled: !!item,
  })
  const pages = usePages(moves.data, 15)
  return (
    <Sheet open={!!item} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{item?.name}</SheetTitle>
          <SheetDescription>
            Stok {item ? `${formatQuantity(item.stock)} ${item.unit}` : ""}
            {item?.byBranch.length && item.byBranch.length > 1
              ? ` · ${item.byBranch.map((b) => `${b.branchName} ${formatQuantity(b.stock)}`).join(", ")}`
              : ""}
          </SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-4">
          {moves.isPending ? (
            <Skeleton className="h-40" />
          ) : pages.total ? (
            <>
              <ul className="divide-y">
                {pages.rows.map((m) => (
                  <li key={m.id} className="flex items-start gap-3 py-2.5 text-sm">
                    <div className="grid min-w-0 flex-1 gap-0.5">
                      <div className="flex items-center gap-2">
                        <MovementBadge kind={m.kind} />
                        <span className="text-xs text-muted-foreground">{when(m.createdAt)}</span>
                      </div>
                      <span className="truncate text-xs text-muted-foreground">
                        {[
                          m.treatmentName,
                          m.lotNo ? `Lot ${m.lotNo}` : null,
                          m.expiresOn ? `SKT ${formatDate(m.expiresOn)}` : null,
                          m.note,
                          m.memberName,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </div>
                    <span
                      className={cn(
                        "shrink-0 font-medium tabular-nums",
                        m.quantity > 0 ? "text-chart-2" : "text-muted-foreground",
                      )}
                    >
                      {m.quantity > 0 ? "+" : ""}
                      {formatQuantity(m.quantity)}
                    </span>
                  </li>
                ))}
              </ul>
              <ListPager {...pages} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">Henüz hareket yok.</p>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
