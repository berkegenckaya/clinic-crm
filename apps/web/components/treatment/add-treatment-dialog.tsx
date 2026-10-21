"use client"

import { jawOfTooth, TOOTH_SURFACES, type ToothSurface } from "@clinic/contracts"
import { Check, ChevronsUpDown } from "lucide-react"
import Link from "next/link"
import { useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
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
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCan } from "@/hooks/use-me"
import {
  formatMoney,
  JAW_LABELS,
  moneyInput,
  parseMoney,
  SCOPE_LABELS,
  SURFACE_LABELS,
  type CatalogItem,
  type TreatmentPlan,
} from "@/lib/clinical"
import { cn } from "@/lib/utils"

export type AddTreatmentRequest = {
  /** Existing plan id, or null to create a new plan first. */
  planId: string | null
  catalogId: string
  teeth?: number[]
  surfaces?: ToothSurface[]
  jaw?: "upper" | "lower"
  price: number
  /** Performed today: saved as done (and a draft plan is approved). */
  done: boolean
}

const NEW_PLAN = "__new"
const trLower = (s: string) => s.toLocaleLowerCase("tr-TR")

export function CatalogPicker({
  catalog,
  value,
  onChange,
  noun = "Tedavi",
}: {
  catalog: CatalogItem[]
  value: CatalogItem | null
  onChange: (c: CatalogItem) => void
  /** "Hizmet" in vet clinics (K-045). */
  noun?: string
}) {
  const [open, setOpen] = useState(false)
  const groups = useMemo(() => {
    const m = new Map<string, CatalogItem[]>()
    for (const c of catalog) m.set(c.category, [...(m.get(c.category) ?? []), c])
    return [...m]
  }, [catalog])
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id="t-catalog"
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn("w-full justify-between font-normal", !value && "text-muted-foreground")}
        >
          <span className="truncate">{value ? value.name : `${noun} seçin…`}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-0" align="start">
        <Command
          filter={(itemValue, search) => (trLower(itemValue).includes(trLower(search)) ? 1 : 0)}
        >
          <CommandInput placeholder={`${noun} ara…`} />
          <CommandList>
            <CommandEmpty>{noun} bulunamadı.</CommandEmpty>
            {groups.map(([category, items]) => (
              <CommandGroup key={category} heading={category}>
                {items.map((c) => (
                  <CommandItem
                    key={c.id}
                    value={`${c.name} ${c.category} ${c.id}`}
                    onSelect={() => {
                      onChange(c)
                      setOpen(false)
                    }}
                  >
                    <Check className={cn(value?.id === c.id ? "opacity-100" : "opacity-0")} />
                    <span className="flex-1 truncate">{c.name}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {c.price === null ? "Fiyat yok" : formatMoney(c.price)}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

/**
 * Adds a catalogue treatment to a plan for the teeth/surfaces selected on the
 * chart. Jaw and whole-mouth treatments ignore the tooth selection.
 */
export function AddTreatmentDialog({
  open,
  onOpenChange,
  catalog,
  plans,
  defaultPlanId,
  teeth,
  surfaces,
  initialItem,
  onSubmit,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  catalog: CatalogItem[]
  plans: TreatmentPlan[]
  defaultPlanId: string | null
  teeth: number[]
  /** Union of the surfaces selected on the chart. */
  surfaces: ToothSurface[]
  /** Pre-selected treatment (quick buttons). */
  initialItem?: CatalogItem | null
  onSubmit: (r: AddTreatmentRequest) => Promise<void>
}) {
  const canCatalog = useCan("clinic.settings.manage")
  const openPlans = plans.filter((p) => p.status !== "rejected")
  const [planId, setPlanId] = useState(defaultPlanId ?? NEW_PLAN)
  const [item, setItem] = useState<CatalogItem | null>(initialItem ?? null)
  const [price, setPrice] = useState(initialItem ? moneyInput(initialItem.price) : "")
  const [done, setDone] = useState(false)
  const [surfs, setSurfs] = useState<ToothSurface[]>(surfaces)
  const [jaw, setJaw] = useState<"upper" | "lower">(
    teeth.length && teeth.every((t) => jawOfTooth(t) === "lower") ? "lower" : "upper",
  )
  const [busy, setBusy] = useState(false)

  const scope = item?.scope
  const perTooth = scope === "tooth" || scope === "surface"
  const count = perTooth ? teeth.length : 1
  // Empty price is allowed (₺0, editable later); only malformed input blocks saving.
  const unit = price.trim() === "" ? 0 : parseMoney(price)
  const missing =
    !item || unit === null || (perTooth && !teeth.length) || (scope === "surface" && !surfs.length)

  const pick = (c: CatalogItem) => {
    setItem(c)
    setPrice(moneyInput(c.price))
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Tedavi ekle</DialogTitle>
          <DialogDescription>
            {teeth.length
              ? `Seçili dişler: ${teeth.join(", ")}`
              : "Diş seçilmedi — çene veya tüm ağız tedavisi ekleyebilirsiniz."}
          </DialogDescription>
        </DialogHeader>
        {catalog.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Tedavi kataloğu boş.{" "}
            {canCatalog ? (
              <Link href="/settings?tab=catalog" className="text-primary hover:underline">
                Katalog ayarlarına git
              </Link>
            ) : (
              "Klinik yöneticinizden katalog eklemesini isteyin."
            )}
          </p>
        ) : (
          <form
            id="add-treatment"
            onSubmit={async (e) => {
              e.preventDefault()
              if (missing) return
              setBusy(true)
              try {
                await onSubmit({
                  planId: planId === NEW_PLAN ? null : planId,
                  catalogId: item.id,
                  teeth: perTooth ? teeth : undefined,
                  surfaces: scope === "surface" ? surfs : undefined,
                  jaw: scope === "jaw" ? jaw : undefined,
                  price: unit,
                  done,
                })
              } finally {
                setBusy(false)
              }
            }}
          >
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="t-plan">Plan</FieldLabel>
                <Select value={planId} onValueChange={setPlanId}>
                  <SelectTrigger id="t-plan" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {openPlans.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                    <SelectItem value={NEW_PLAN}>+ Yeni plan</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel htmlFor="t-catalog">Tedavi</FieldLabel>
                <CatalogPicker catalog={catalog} value={item} onChange={pick} />
                {scope ? <FieldDescription>Kapsam: {SCOPE_LABELS[scope]}</FieldDescription> : null}
              </Field>
              {perTooth && !teeth.length ? (
                <p className="text-sm text-destructive">Bu tedavi için önce şemadan diş seçin.</p>
              ) : null}
              {scope === "surface" ? (
                <Field>
                  <FieldLabel>Yüzeyler</FieldLabel>
                  <ToggleGroup
                    type="multiple"
                    variant="outline"
                    value={surfs}
                    onValueChange={(v) => setSurfs(v as ToothSurface[])}
                    className="justify-start"
                  >
                    {TOOTH_SURFACES.map((s) => (
                      <ToggleGroupItem
                        key={s}
                        value={s}
                        aria-label={SURFACE_LABELS[s]}
                        title={SURFACE_LABELS[s]}
                        className="w-10"
                      >
                        {s}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                  <FieldDescription>Seçili tüm dişlere uygulanır.</FieldDescription>
                </Field>
              ) : null}
              {scope === "jaw" ? (
                <Field>
                  <FieldLabel htmlFor="t-jaw">Çene</FieldLabel>
                  <Select value={jaw} onValueChange={(v) => setJaw(v as "upper" | "lower")}>
                    <SelectTrigger id="t-jaw" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="upper">{JAW_LABELS.upper}</SelectItem>
                      <SelectItem value="lower">{JAW_LABELS.lower}</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              ) : null}
              <Field>
                <FieldLabel htmlFor="t-price">Birim fiyat (₺)</FieldLabel>
                <Input
                  id="t-price"
                  inputMode="decimal"
                  placeholder="0"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  aria-invalid={!!price && unit === null}
                />
                <FieldDescription>
                  {item && unit !== null && count > 1
                    ? `${count} × ${formatMoney(unit)} = ${formatMoney(count * unit)}`
                    : item?.price === null
                      ? "Katalog fiyatı yok. Boş bırakırsanız ₺0 eklenir, plandan sonradan düzenlenebilir."
                      : "Katalog fiyatı plana kopyalanır; katalog sonradan değişse de plan etkilenmez."}
                </FieldDescription>
              </Field>
              <Field orientation="horizontal">
                <Checkbox id="t-done" checked={done} onCheckedChange={(v) => setDone(v === true)} />
                <FieldLabel htmlFor="t-done" className="font-normal">
                  Bugün yapıldı
                  <span className="text-muted-foreground">
                    {" "}
                    — tedavi “yapıldı” kaydedilir
                    {planId !== NEW_PLAN &&
                    plans.find((p) => p.id === planId)?.status === "approved"
                      ? ""
                      : ", plan kabul edilmiş sayılır"}
                  </span>
                </FieldLabel>
              </Field>
            </FieldGroup>
          </form>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Vazgeç
          </Button>
          {catalog.length ? (
            <Button type="submit" form="add-treatment" disabled={missing || busy}>
              {busy ? <Spinner /> : null}
              {done ? "Yapıldı olarak kaydet" : "Plana ekle"}
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
