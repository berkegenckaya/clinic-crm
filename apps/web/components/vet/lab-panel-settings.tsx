"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { SPECIES, type LabPanel, type LabPanelInput, type Species } from "@clinic/contracts"
import { Pencil, Plus, Trash2, X } from "lucide-react"
import { useId, useState } from "react"
import { toast } from "sonner"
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
import { formatMoney, type CatalogItem } from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import { LAB_PANELS_KEY, limitInput, parseLimit, useLabPanels } from "@/lib/labs"
import { SPECIES_LABELS, speciesList } from "@/lib/vet"

const NONE = "__none"

/**
 * Klinik ayarları → "Tahliller" (vet, K-052): the lab panels with their
 * reference ranges. The defaults are common adult ranges; each clinic sets
 * its own analyser's. A changed range applies to new results only.
 */
export function LabPanelSettings() {
  const canEdit = useCan("clinic.settings.manage")
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<LabPanel | "new" | null>(null)
  const panels = useLabPanels(true)
  const catalog = useQuery({
    queryKey: ["treatment-catalog"],
    queryFn: () => api.get<CatalogItem[]>("/treatment-catalog"),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: LAB_PANELS_KEY })
  const toggle = useMutation({
    mutationFn: (p: LabPanel) =>
      api.put(`/lab-panels/${p.id}`, { ...input(p), isActive: !p.isActive }),
    onSuccess: refresh,
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tahlil panelleri</CardTitle>
        <CardDescription>
          Referans aralıklarını kendi cihazınıza göre düzenleyin; değişiklik yeni sonuçlara
          uygulanır. Laboratuvar belgesinde aralık yazıyorsa okurken o kullanılır. Bağlı hizmet,
          tahlil kaydedilince hesaba yansıyan fiyattır.
        </CardDescription>
        {canEdit ? (
          <CardAction>
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus /> Panel ekle
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        {panels.isPending ? (
          <Skeleton className="h-48" />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Panel</TableHead>
                <TableHead className="hidden md:table-cell">Bağlı hizmet</TableHead>
                <TableHead className="w-16">Aktif</TableHead>
                {canEdit ? <TableHead className="w-10" /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(panels.data ?? []).map((p) => (
                <TableRow key={p.id} className={p.isActive ? undefined : "text-muted-foreground"}>
                  <TableCell className="whitespace-normal">
                    <span className="font-medium">{p.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {p.params.length} parametre · {speciesList(p.species)}
                    </span>
                  </TableCell>
                  <TableCell className="hidden whitespace-normal md:table-cell">
                    {p.catalogId ? (
                      <>
                        {p.catalogName ?? "—"}
                        <span className="block text-xs text-muted-foreground tabular-nums">
                          {p.price != null ? formatMoney(p.price) : "Fiyat yok"}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground">Ücretlendirilmez</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={p.isActive}
                      disabled={!canEdit || toggle.isPending}
                      onCheckedChange={() => toggle.mutate(p)}
                      aria-label={`${p.name} aktif`}
                    />
                  </TableCell>
                  {canEdit ? (
                    <TableCell>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`${p.name} düzenle`}
                        onClick={() => setEditing(p)}
                      >
                        <Pencil />
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
      {editing ? (
        <PanelDialog
          key={editing === "new" ? "new" : editing.id}
          panel={editing === "new" ? null : editing}
          catalog={(catalog.data ?? []).filter((c) => c.isActive)}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      ) : null}
    </Card>
  )
}

const input = (p: LabPanel): LabPanelInput => ({
  name: p.name,
  species: p.species,
  catalogId: p.catalogId,
  isActive: p.isActive,
  params: p.params,
})

type Param = { key: number; code: string; name: string; unit: string; low: string; high: string }
let seq = 0
const param = (p?: LabPanel["params"][number]): Param => ({
  key: ++seq,
  code: p?.code ?? "",
  name: p?.name ?? "",
  unit: p?.unit ?? "",
  low: limitInput(p?.refLow ?? null),
  high: limitInput(p?.refHigh ?? null),
})

function PanelDialog({
  panel,
  catalog,
  onClose,
  onSaved,
}: {
  panel: LabPanel | null
  catalog: CatalogItem[]
  onClose: () => void
  onSaved: () => void
}) {
  const uid = useId()
  const [name, setName] = useState(panel?.name ?? "")
  const [species, setSpecies] = useState<Species[]>(panel?.species ?? [])
  const [catalogId, setCatalogId] = useState(panel?.catalogId ?? NONE)
  const [params, setParams] = useState<Param[]>(() => (panel ? panel.params.map(param) : [param()]))
  const [busy, setBusy] = useState(false)

  const set = (key: number, patch: Partial<Param>) =>
    setParams((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)))
  const filled = params.filter((p) => p.code.trim() || p.name.trim())
  const bad = (p: Param) =>
    !p.code.trim() ||
    !p.name.trim() ||
    Number.isNaN(parseLimit(p.low)) ||
    Number.isNaN(parseLimit(p.high))
  const codes = filled.map((p) => p.code.trim().toUpperCase())
  const duplicate = codes.some((c, i) => codes.indexOf(c) !== i)
  const valid = !!name.trim() && filled.length > 0 && !filled.some(bad) && !duplicate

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

  const body: LabPanelInput = {
    name: name.trim(),
    species,
    catalogId: catalogId === NONE ? null : catalogId,
    isActive: panel?.isActive ?? true,
    params: filled.map((p) => ({
      code: p.code.trim(),
      name: p.name.trim(),
      unit: p.unit.trim() || null,
      refLow: parseLimit(p.low),
      refHigh: parseLimit(p.high),
    })),
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{panel ? "Paneli düzenle" : "Panel ekle"}</DialogTitle>
          <DialogDescription>
            Kod, aynı parametrenin zaman içinde karşılaştırılmasını sağlar (WBC, ALT…). Geçmiş
            sonuçların aralıkları değişmez.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`${uid}-name`}>Ad</FieldLabel>
            <Input
              id={`${uid}-name`}
              value={name}
              maxLength={120}
              placeholder="Örn. Hemogram (kedi), T4"
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${uid}-catalog`}>Bağlı hizmet</FieldLabel>
            <Select value={catalogId} onValueChange={setCatalogId}>
              <SelectTrigger id={`${uid}-catalog`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Ücretlendirilmez</SelectItem>
                {catalog.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                    {c.price != null ? ` · ${formatMoney(c.price)}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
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
            <FieldDescription>Hiçbiri seçilmezse tüm türlerde önerilir.</FieldDescription>
          </Field>
          <div className="grid gap-2 sm:col-span-2">
            <div className="hidden grid-cols-[5rem_minmax(0,1fr)_5rem_9.5rem_2rem] gap-2 px-1 text-xs text-muted-foreground sm:grid">
              <span>Kod</span>
              <span>Parametre</span>
              <span>Birim</span>
              <span>Referans</span>
              <span />
            </div>
            {params.map((p) => (
              <div
                key={p.key}
                className="grid grid-cols-[5rem_minmax(0,1fr)_2rem] gap-2 rounded-md border p-2 sm:grid-cols-[5rem_minmax(0,1fr)_5rem_9.5rem_2rem] sm:border-0 sm:p-0 sm:px-1"
              >
                <Input
                  aria-label="Kod"
                  maxLength={20}
                  placeholder="WBC"
                  value={p.code}
                  aria-invalid={
                    duplicate && codes.filter((c) => c === p.code.trim().toUpperCase()).length > 1
                  }
                  onChange={(e) => set(p.key, { code: e.target.value })}
                  className="h-8"
                />
                <Input
                  aria-label="Parametre"
                  maxLength={80}
                  placeholder="Lökosit"
                  value={p.name}
                  onChange={(e) => set(p.key, { name: e.target.value })}
                  className="h-8"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 sm:order-last"
                  aria-label="Parametreyi kaldır"
                  onClick={() => setParams((ps) => ps.filter((x) => x.key !== p.key))}
                >
                  <X />
                </Button>
                <Input
                  aria-label="Birim"
                  maxLength={20}
                  placeholder="Birim"
                  value={p.unit}
                  onChange={(e) => set(p.key, { unit: e.target.value })}
                  className="h-8"
                />
                <div className="col-span-2 flex items-center gap-1 sm:col-span-1">
                  <Input
                    aria-label="Referans alt sınır"
                    inputMode="decimal"
                    placeholder="Alt"
                    value={p.low}
                    aria-invalid={Number.isNaN(parseLimit(p.low))}
                    onChange={(e) => set(p.key, { low: e.target.value })}
                    className="h-8 px-2 tabular-nums"
                  />
                  <span className="text-muted-foreground">–</span>
                  <Input
                    aria-label="Referans üst sınır"
                    inputMode="decimal"
                    placeholder="Üst"
                    value={p.high}
                    aria-invalid={Number.isNaN(parseLimit(p.high))}
                    onChange={(e) => set(p.key, { high: e.target.value })}
                    className="h-8 px-2 tabular-nums"
                  />
                </div>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={params.length >= 100}
                onClick={() => setParams((ps) => [...ps, param()])}
              >
                <Plus /> Parametre ekle
              </Button>
              {duplicate ? (
                <span className="text-xs text-destructive">Aynı kod iki kez kullanılmış.</span>
              ) : null}
            </div>
          </div>
        </div>
        <DialogFooter className="sm:justify-between">
          {panel ? (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive"
              disabled={busy}
              onClick={() => run(() => api.delete(`/lab-panels/${panel.id}`), "Silindi")}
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
                    panel
                      ? api.put(`/lab-panels/${panel.id}`, body)
                      : api.post("/lab-panels", body),
                  panel ? "Güncellendi" : "Eklendi",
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
