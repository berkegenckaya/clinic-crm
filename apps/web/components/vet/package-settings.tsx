"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  SPECIES,
  splitShares,
  type PackageTemplate,
  type PackageTemplateInput,
  type Species,
} from "@clinic/contracts"
import { Package, Pencil, Plus, Trash2, X } from "lucide-react"
import { useId, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { api } from "@/lib/api"
import { formatMoney, moneyInput, parseMoney, type CatalogItem } from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import { cn } from "@/lib/utils"
import { SPECIES_LABELS, speciesList } from "@/lib/vet"
import { useVaccineTypes } from "./vaccination-dialog"

export const PACKAGE_TEMPLATES_KEY = ["package-templates"]

export function usePackageTemplates(includeInactive = false) {
  return useQuery({
    queryKey: [...PACKAGE_TEMPLATES_KEY, includeInactive],
    queryFn: () =>
      api.get<PackageTemplate[]>(
        `/package-templates${includeInactive ? "?includeInactive=true" : ""}`,
      ),
  })
}

/** "3 uygulama · 42 güne yayılır" */
export function packageSummary(items: { offsetDays: number }[]) {
  const last = Math.max(0, ...items.map((i) => i.offsetDays))
  return `${items.length} uygulama${last ? ` · ${last} güne yayılır` : ""}`
}

/** Klinik ayarları → Aşılar → "Paketler" (K-050). */
export function PackageSettings({
  canEdit,
  catalog,
}: {
  canEdit: boolean
  catalog: CatalogItem[]
}) {
  const queryClient = useQueryClient()
  const templates = usePackageTemplates(true)
  const [editing, setEditing] = useState<PackageTemplate | "new" | null>(null)
  const list = templates.data ?? []

  return (
    <Card>
      <CardHeader>
        <CardTitle>Paketler</CardTitle>
        <CardDescription>
          Paket tek fiyatla satılır; içindeki uygulamalar yapıldıkça paketten düşer, ayrıca
          ücretlendirilmez. Fiyat bağlı hizmetten gelir. Paket iptal edilirse yapılanların payı
          kalır.
        </CardDescription>
        {canEdit ? (
          <CardAction>
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus /> Paket ekle
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {templates.isPending ? (
          <Skeleton className="h-24" />
        ) : list.length ? (
          <ul className="divide-y rounded-md border">
            {list.map((t) => (
              <li
                key={t.id}
                className={cn(
                  "flex items-center gap-3 px-3 py-2.5 text-sm",
                  !t.isActive && "text-muted-foreground",
                )}
              >
                <Package className="size-4 shrink-0 text-primary" />
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <span className="flex items-center gap-2 font-medium">
                    {t.name}
                    {t.isActive ? null : <Badge variant="outline">Pasif</Badge>}
                  </span>
                  <span className="truncate text-xs text-muted-foreground">
                    {packageSummary(t.items)} · {t.items.map((i) => i.name).join(", ")}
                  </span>
                </div>
                <span className="shrink-0 tabular-nums">
                  {t.price != null ? formatMoney(t.price) : "Fiyat yok"}
                </span>
                {canEdit ? (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={`${t.name} düzenle`}
                    onClick={() => setEditing(t)}
                  >
                    <Pencil />
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Package />
              </EmptyMedia>
              <EmptyTitle>Henüz paket yok</EmptyTitle>
              <EmptyDescription>
                Örn. &quot;Yavru kedi paketi&quot;: 3 doz karma, kuduz ve iç parazit tek fiyata.
                Önce Hizmet kataloğuna paketin hizmetini ve fiyatını ekleyin.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </CardContent>
      {editing ? (
        <TemplateDialog
          key={editing === "new" ? "new" : editing.id}
          template={editing === "new" ? null : editing}
          catalog={catalog}
          onClose={() => setEditing(null)}
          onSaved={() => queryClient.invalidateQueries({ queryKey: PACKAGE_TEMPLATES_KEY })}
        />
      ) : null}
    </Card>
  )
}

type Row = { key: number; vaccineTypeId: string; offsetDays: string; share: string }

function TemplateDialog({
  template,
  catalog,
  onClose,
  onSaved,
}: {
  template: PackageTemplate | null
  catalog: CatalogItem[]
  onClose: () => void
  onSaved: () => void
}) {
  const uid = useId()
  const types = useVaccineTypes()
  const [name, setName] = useState(template?.name ?? "")
  const [catalogId, setCatalogId] = useState(template?.catalogId ?? "")
  const [species, setSpecies] = useState<Species[]>(template?.species ?? [])
  const [isActive, setIsActive] = useState(template?.isActive ?? true)
  const [rows, setRows] = useState<Row[]>(
    template?.items.map((i, n) => ({
      key: n,
      vaccineTypeId: i.vaccineTypeId,
      offsetDays: String(i.offsetDays),
      share: moneyInput(i.share),
    })) ?? [{ key: 0, vaccineTypeId: "", offsetDays: "0", share: "" }],
  )
  const [busy, setBusy] = useState(false)

  const service = catalog.find((c) => c.id === catalogId)
  const price = service?.price ?? (template?.catalogId === catalogId ? template.price : null)
  const offered = (types.data ?? []).filter(
    (t) => !species.length || !t.species.length || t.species.some((s) => species.includes(s)),
  )
  const parsed = rows.map((r) => ({
    vaccineTypeId: r.vaccineTypeId,
    offsetDays: Number(r.offsetDays),
    share: r.share.trim() ? parseMoney(r.share) : 0,
  }))
  const rowValid = (i: (typeof parsed)[number]) =>
    !!i.vaccineTypeId &&
    Number.isInteger(i.offsetDays) &&
    i.offsetDays >= 0 &&
    i.offsetDays <= 730 &&
    i.share !== null
  const total = parsed.reduce((sum, i) => sum + (i.share ?? 0), 0)
  const valid = !!name.trim() && !!catalogId && rows.length > 0 && parsed.every(rowValid)

  const update = (key: number, patch: Partial<Row>) =>
    setRows((cur) => cur.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  /** Splits the package price by the items' own list prices (equal when none). */
  function distribute() {
    if (price == null) return
    const weights = rows.map((r) => types.data?.find((t) => t.id === r.vaccineTypeId)?.price ?? 0)
    const parts = splitShares(price, weights)
    setRows((cur) => cur.map((r, n) => ({ ...r, share: moneyInput(parts[n]!) })))
  }

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true)
    try {
      await fn()
      toast.success(ok)
      onSaved()
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const body: PackageTemplateInput = {
    name: name.trim(),
    species,
    catalogId,
    isActive,
    items: parsed.map((i) => ({ ...i, share: i.share ?? 0 })),
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{template ? "Paketi düzenle" : "Paket ekle"}</DialogTitle>
          <DialogDescription>
            Değişiklik yeni satışlara uygulanır; satılmış paketler olduğu gibi kalır.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`${uid}-name`}>Ad</FieldLabel>
            <Input
              id={`${uid}-name`}
              value={name}
              maxLength={120}
              placeholder="Örn. Yavru kedi paketi"
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${uid}-catalog`}>Hizmet (fiyat)</FieldLabel>
            <Select value={catalogId} onValueChange={setCatalogId}>
              <SelectTrigger id={`${uid}-catalog`} className="w-full">
                <SelectValue placeholder="Hizmet seçin" />
              </SelectTrigger>
              <SelectContent>
                {catalog.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                    {c.price != null ? ` · ${formatMoney(c.price)}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>
              Satışta Hizmetler&apos;e bu fiyatla tek kalem yazılır.
            </FieldDescription>
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel>Hayvan türleri</FieldLabel>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {SPECIES.map((s) => (
                <label key={s} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={species.includes(s)}
                    onCheckedChange={(c) =>
                      setSpecies((cur) => (c === true ? [...cur, s] : cur.filter((x) => x !== s)))
                    }
                  />
                  {SPECIES_LABELS[s]}
                </label>
              ))}
            </div>
            <FieldDescription>{speciesList(species)} için önerilir.</FieldDescription>
          </Field>
        </div>

        <div className="grid gap-2">
          <div className="grid grid-cols-[1.5rem_1fr_4.5rem_6.5rem_2rem] items-center gap-2 text-xs text-muted-foreground">
            <span>#</span>
            <span>Uygulama</span>
            <span>Gün</span>
            <span>Pay (₺)</span>
            <span />
          </div>
          {rows.map((r, n) => {
            const p = parsed[n]!
            return (
              <div
                key={r.key}
                className="grid grid-cols-[1.5rem_1fr_4.5rem_6.5rem_2rem] items-center gap-2"
              >
                <span className="text-sm tabular-nums text-muted-foreground">{n + 1}</span>
                <Select
                  value={r.vaccineTypeId}
                  onValueChange={(v) => update(r.key, { vaccineTypeId: v })}
                >
                  <SelectTrigger className="w-full min-w-0" aria-label={`${n + 1}. uygulama`}>
                    <SelectValue placeholder="Seçin" />
                  </SelectTrigger>
                  <SelectContent>
                    {offered.map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  type="number"
                  min={0}
                  max={730}
                  aria-label={`${n + 1}. uygulama günü`}
                  value={r.offsetDays}
                  aria-invalid={!Number.isInteger(p.offsetDays) || p.offsetDays < 0}
                  onChange={(e) => update(r.key, { offsetDays: e.target.value })}
                />
                <Input
                  inputMode="decimal"
                  aria-label={`${n + 1}. uygulama payı`}
                  value={r.share}
                  placeholder="0"
                  aria-invalid={p.share === null}
                  onChange={(e) => update(r.key, { share: e.target.value })}
                />
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`${n + 1}. uygulamayı kaldır`}
                  disabled={rows.length === 1}
                  onClick={() => setRows((cur) => cur.filter((x) => x.key !== r.key))}
                >
                  <X />
                </Button>
              </div>
            )
          })}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={rows.length >= 20}
              onClick={() =>
                setRows((cur) => [
                  ...cur,
                  {
                    key: Math.max(-1, ...cur.map((x) => x.key)) + 1,
                    vaccineTypeId: "",
                    offsetDays: cur.at(-1)?.offsetDays ?? "0",
                    share: "",
                  },
                ])
              }
            >
              <Plus /> Uygulama
            </Button>
            <Button size="sm" variant="ghost" disabled={price == null} onClick={distribute}>
              Payları liste fiyatına göre dağıt
            </Button>
            <span
              className={cn(
                "ml-auto text-xs tabular-nums",
                price != null && total !== price ? "text-chart-3" : "text-muted-foreground",
              )}
            >
              Toplam {formatMoney(total)}
              {price != null ? ` / ${formatMoney(price)}` : ""}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Gün: paketin başladığı günden sonra. Pay: iptalde yapılan uygulama için alıkonan tutar;
            toplam paket fiyatından farklıysa satışta oranlanır.
          </p>
        </div>

        <Field orientation="horizontal">
          <Switch id={`${uid}-active`} checked={isActive} onCheckedChange={setIsActive} />
          <FieldLabel htmlFor={`${uid}-active`} className="font-normal">
            Satışta (pasif paket yeni hayvana satılamaz)
          </FieldLabel>
        </Field>

        <DialogFooter className="sm:justify-between">
          {template ? (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive"
              disabled={busy}
              onClick={() =>
                run(() => api.delete(`/package-templates/${template.id}`), "Paket silindi")
              }
            >
              <Trash2 /> Sil
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Vazgeç
            </Button>
            <Button
              disabled={!valid || busy}
              onClick={() =>
                run(
                  () =>
                    template
                      ? api.put(`/package-templates/${template.id}`, body)
                      : api.post("/package-templates", body),
                  template ? "Paket güncellendi" : "Paket eklendi",
                )
              }
            >
              {busy ? <Spinner /> : null} Kaydet
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
