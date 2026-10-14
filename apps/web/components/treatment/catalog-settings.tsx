"use client"

import {
  TREATMENT_EFFECTS,
  TREATMENT_SCOPES,
  type TreatmentEffect,
  type TreatmentScope,
} from "@clinic/contracts"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ListPlus, Plus, Trash2 } from "lucide-react"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldLabel } from "@/components/ui/field"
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
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import {
  EFFECT_LABELS,
  moneyInput,
  parseMoney,
  SCOPE_LABELS,
  type CatalogItem,
} from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import { cn } from "@/lib/utils"

const KEY = ["treatment-catalog", "all"]
const NO_EFFECT = "none"

/** "Yapılınca şemada": the finding a done treatment leaves on the chart. */
function EffectSelect({
  value,
  disabled,
  onChange,
  id,
  className,
}: {
  value: TreatmentEffect | null
  disabled?: boolean
  onChange: (v: TreatmentEffect | null) => void
  id?: string
  className?: string
}) {
  return (
    <Select
      value={value ?? NO_EFFECT}
      disabled={disabled}
      onValueChange={(v) => onChange(v === NO_EFFECT ? null : (v as TreatmentEffect))}
    >
      <SelectTrigger id={id} className={className} aria-label="Yapılınca şemada">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_EFFECT}>Şemada değişiklik yok</SelectItem>
        {TREATMENT_EFFECTS.map((e) => (
          <SelectItem key={e} value={e}>
            {EFFECT_LABELS[e]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Price cell: saves on blur/Enter when the value changed. */
function PriceInput({
  item,
  disabled,
  onSave,
}: {
  item: CatalogItem
  disabled: boolean
  onSave: (price: number | null) => void
}) {
  const [value, setValue] = useState(moneyInput(item.price))
  const parsed = parseMoney(value)
  const invalid = value.trim() !== "" && parsed === null
  const commit = () => {
    if (invalid || parsed === item.price) return
    onSave(parsed)
  }
  return (
    <div className="relative w-32">
      <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-sm text-muted-foreground">
        ₺
      </span>
      <Input
        inputMode="decimal"
        placeholder="—"
        value={value}
        disabled={disabled}
        aria-label={`${item.name} fiyatı`}
        aria-invalid={invalid}
        className="h-8 pl-6 text-right tabular-nums"
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur()
        }}
      />
    </div>
  )
}

function AddForm({ categories, onAdded }: { categories: string[]; onAdded: () => void }) {
  const [category, setCategory] = useState("")
  const [name, setName] = useState("")
  const [scope, setScope] = useState<TreatmentScope>("tooth")
  const [price, setPrice] = useState("")
  const [effect, setEffect] = useState<TreatmentEffect | null>(null)
  const parsed = parseMoney(price)
  const add = useMutation({
    mutationFn: () =>
      api.post("/treatment-catalog", {
        category: category.trim(),
        name: name.trim(),
        scope,
        price: parsed,
        effect,
      }),
    onSuccess: () => {
      setName("")
      setPrice("")
      onAdded()
      toast.success("Tedavi kataloğa eklendi")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const ready = category.trim() && name.trim() && (price.trim() === "" || parsed !== null)
  return (
    <form
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1.4fr_7rem_11rem_7rem_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) add.mutate()
      }}
    >
      <Field>
        <FieldLabel htmlFor="cat-category">Kategori</FieldLabel>
        <Input
          id="cat-category"
          list="cat-categories"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          maxLength={120}
        />
        <datalist id="cat-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Field>
      <Field>
        <FieldLabel htmlFor="cat-name">Tedavi adı</FieldLabel>
        <Input
          id="cat-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
        />
      </Field>
      <Field>
        <FieldLabel htmlFor="cat-scope">Kapsam</FieldLabel>
        <Select value={scope} onValueChange={(v) => setScope(v as TreatmentScope)}>
          <SelectTrigger id="cat-scope" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TREATMENT_SCOPES.map((s) => (
              <SelectItem key={s} value={s}>
                {SCOPE_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field>
        <FieldLabel htmlFor="cat-effect">Yapılınca şemada</FieldLabel>
        <EffectSelect id="cat-effect" value={effect} onChange={setEffect} className="w-full" />
      </Field>
      <Field>
        <FieldLabel htmlFor="cat-price">Fiyat (₺)</FieldLabel>
        <Input
          id="cat-price"
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          aria-invalid={price.trim() !== "" && parsed === null}
        />
      </Field>
      <Button type="submit" disabled={!ready || add.isPending}>
        {add.isPending ? <Spinner /> : <Plus />}
        Ekle
      </Button>
    </form>
  )
}

/** Settings → "Tedavi kataloğu": the clinic's treatment price list (K-020). */
export function CatalogSettings() {
  const queryClient = useQueryClient()
  const canEdit = useCan("clinic.settings.manage")
  const list = useQuery({
    queryKey: KEY,
    queryFn: () => api.get<CatalogItem[]>("/treatment-catalog?includeInactive=true"),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["treatment-catalog"] })
  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Partial<CatalogItem>) =>
      api.patch<CatalogItem>(`/treatment-catalog/${id}`, body),
    onSuccess: refresh,
    onError: (e) => {
      toast.error(errorMessage(e))
      refresh()
    },
  })
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/treatment-catalog/${id}`),
    onSuccess: () => {
      refresh()
      toast.success("Tedavi katalogdan silindi")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const loadDefaults = useMutation({
    mutationFn: () => api.post("/treatment-catalog/load-defaults"),
    onSuccess: () => {
      refresh()
      toast.success("Varsayılan tedavi listesi yüklendi")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  const groups = useMemo(() => {
    const m = new Map<string, CatalogItem[]>()
    for (const c of list.data ?? []) m.set(c.category, [...(m.get(c.category) ?? []), c])
    return [...m]
  }, [list.data])
  const unpriced = (list.data ?? []).filter((c) => c.isActive && c.price === null).length

  if (list.isPending) return <Skeleton className="h-96" />

  if (!list.data?.length) {
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ListPlus />
          </EmptyMedia>
          <EmptyTitle>Tedavi kataloğu boş</EmptyTitle>
          <EmptyDescription>
            Sık kullanılan Türkçe tedavi listesini yükleyip fiyatlarınızı girebilir ya da kendi
            listenizi tek tek oluşturabilirsiniz.
          </EmptyDescription>
        </EmptyHeader>
        {canEdit ? (
          <EmptyContent className="w-full max-w-none">
            <Button onClick={() => loadDefaults.mutate()} disabled={loadDefaults.isPending}>
              {loadDefaults.isPending ? <Spinner /> : <ListPlus />}
              Varsayılan listeyi yükle
            </Button>
            <div className="mt-4 w-full text-left">
              <AddForm categories={[]} onAdded={refresh} />
            </div>
          </EmptyContent>
        ) : null}
      </Empty>
    )
  }

  return (
    <div className="grid gap-4">
      {canEdit ? (
        <Card>
          <CardHeader>
            <CardTitle>Tedavi ekle</CardTitle>
            <CardDescription>
              Kapsam, tedavinin şemada nasıl seçileceğini belirler: diş, yüzey (dolgu gibi), çene ya
              da tüm ağız.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AddForm categories={groups.map(([c]) => c)} onAdded={refresh} />
          </CardContent>
        </Card>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Fiyat listesi</CardTitle>
          <CardDescription>
            {unpriced
              ? `${unpriced} tedavinin fiyatı girilmedi. Fiyatlar plana eklenirken kopyalanır; sonradan yapılan değişiklik mevcut planları etkilemez.`
              : "Fiyatlar plana eklenirken kopyalanır; sonradan yapılan değişiklik mevcut planları etkilemez."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6">
          {groups.map(([category, items]) => (
            <section key={category} className="grid gap-1">
              <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {category}
              </h3>
              <ul className="divide-y">
                {items.map((c) => (
                  <li
                    key={c.id}
                    className={cn(
                      "flex flex-wrap items-center gap-x-3 gap-y-2 py-2",
                      !c.isActive && "opacity-60",
                    )}
                  >
                    <span className="min-w-40 flex-1 text-sm">{c.name}</span>
                    <Badge variant="outline" className="font-normal">
                      {SCOPE_LABELS[c.scope]}
                    </Badge>
                    {c.scope === "tooth" || c.scope === "surface" ? (
                      <EffectSelect
                        value={c.effect}
                        disabled={!canEdit}
                        onChange={(effect) => update.mutate({ id: c.id, effect })}
                        className="w-44"
                      />
                    ) : null}
                    <PriceInput
                      key={`${c.id}-${c.price}`}
                      item={c}
                      disabled={!canEdit}
                      onSave={(price) => update.mutate({ id: c.id, price })}
                    />
                    <label className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Checkbox
                        checked={c.isActive}
                        disabled={!canEdit}
                        onCheckedChange={(v) => update.mutate({ id: c.id, isActive: v === true })}
                      />
                      Aktif
                    </label>
                    {canEdit ? (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-8 text-muted-foreground hover:text-destructive"
                        aria-label={`${c.name} sil`}
                        onClick={() => remove.mutate(c.id)}
                      >
                        <Trash2 />
                      </Button>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
