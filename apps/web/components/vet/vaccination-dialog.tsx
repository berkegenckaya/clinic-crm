"use client"

import { useQuery } from "@tanstack/react-query"
import {
  nextDueDate,
  suggestDose,
  type InventoryItem,
  type PatientPackage,
  type Species,
  type Vaccination,
  type VaccineType,
} from "@clinic/contracts"
import { AlertTriangle, ChevronsUpDown, Package } from "lucide-react"
import { useId, useState } from "react"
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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { useDoctors } from "@/hooks/use-doctors"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { formatMoney } from "@/lib/clinical"
import { formatDate } from "@/lib/format"
import { formatQuantity, parseQuantity, useInventory } from "@/lib/inventory"
import { cn } from "@/lib/utils"
import { localToday } from "@/lib/vet"

export const VACCINE_TYPES_KEY = ["vaccine-types"]
const OTHER = "__other"
const BOOSTER = "booster"

export function useVaccineTypes(enabled = true) {
  return useQuery({
    queryKey: VACCINE_TYPES_KEY,
    queryFn: () => api.get<VaccineType[]>("/vaccine-types"),
    enabled,
  })
}

export type VaccinationBody = {
  vaccineTypeId?: string
  name?: string
  inventoryItemId?: string
  quantity?: number
  givenOn: string
  dose: number | null
  nextDueOn: string | null
  lotNo?: string
  expiresOn?: string | null
  manufacturer?: string
  notes?: string
  doctorId?: string
  charge?: boolean
  fromPackage?: boolean
}

/** Stock products that can be given: linked to a type, or vaccines / medicines. */
const givable = (i: InventoryItem) =>
  i.isActive && (!!i.vaccineTypeId || i.category === "vaccine" || i.category === "medicine")

/**
 * "Uygulama yap" and editing a record (K-046, K-050). The product comes
 * first: it brings the type, lot and expiry and is taken out of stock. The
 * dose follows the animal's last shot of the same type and the next date is
 * worked out from the type's schedule until the member changes it. An open
 * item of the same type in an active package is filled instead of charging.
 */
export function VaccinationDialog({
  species,
  history,
  packages = [],
  editing,
  onClose,
  onSave,
}: {
  species: Species | null
  /** The animal's shots, newest first (for the next dose). */
  history: Vaccination[]
  /** The animal's packages (the open item a shot would fill). */
  packages?: PatientPackage[]
  editing?: Vaccination
  onClose: () => void
  onSave: (body: VaccinationBody) => Promise<boolean>
}) {
  const uid = useId()
  const types = useVaccineTypes()
  const canStock = useCan("inventory.read")
  const stock = useInventory()
  const { doctors, self } = useDoctors()
  const offered = (types.data ?? []).filter(
    (t) => !species || !t.species.length || t.species.includes(species),
  )
  const products = canStock
    ? (stock.data ?? []).filter(
        (i) => givable(i) && (!i.vaccineTypeId || offered.some((t) => t.id === i.vaccineTypeId)),
      )
    : []
  const [byType, setByType] = useState(false)
  const [productId, setProductId] = useState("")
  const [quantity, setQuantity] = useState("1")
  const [expiresOn, setExpiresOn] = useState(editing?.expiresOn ?? "")
  const [fromPackage, setFromPackage] = useState(true)
  const [typeId, setTypeId] = useState(editing ? (editing.vaccineTypeId ?? OTHER) : "")
  const [name, setName] = useState(editing?.vaccineTypeId ? "" : (editing?.name ?? ""))
  const [givenOn, setGivenOn] = useState(editing?.givenOn ?? localToday())
  const [dose, setDose] = useState<number | null>(editing?.dose ?? null)
  const [nextDueOn, setNextDueOn] = useState(editing?.nextDueOn ?? "")
  const [dueTouched, setDueTouched] = useState(!!editing)
  const [lotNo, setLotNo] = useState(editing?.lotNo ?? "")
  const [manufacturer, setManufacturer] = useState(editing?.manufacturer ?? "")
  const [notes, setNotes] = useState(editing?.notes ?? "")
  const [doctorId, setDoctorId] = useState(editing?.doctorId ?? "")
  const [charge, setCharge] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)

  const type = offered.find((t) => t.id === typeId) ?? types.data?.find((t) => t.id === typeId)
  const seriesDoses = editing?.seriesDoses ?? type?.seriesDoses ?? 1
  const performer = doctorId || self?.id || doctors[0]?.id || ""
  // Charging a shot given on another day is rare (entering an old record).
  const charging = charge ?? givenOn === localToday()
  const productMode = !editing && !byType && products.length > 0
  const product = productMode ? products.find((i) => i.id === productId) : undefined
  const qty = product ? parseQuantity(quantity) : null
  const short = product && qty !== null && qty > 0 && product.stock < qty
  // The first open item of this type, oldest active package first (as the API picks it).
  const open = type
    ? packages
        .filter((p) => p.status === "active")
        .sort((a, b) => a.startedOn.localeCompare(b.startedOn))
        .flatMap((p) =>
          p.items
            .filter((i) => i.vaccineTypeId === type.id && !i.vaccinationId)
            .map((i) => ({ pkg: p, item: i })),
        )[0]
    : undefined
  const usesPackage = !editing && !!open && fromPackage

  /** Dose and next date for a vaccine and day, unless the member set the date. */
  function plan(t: VaccineType | undefined, day: string, d?: number | null) {
    const last = t ? history.find((v) => v.vaccineTypeId === t.id && v.givenOn <= day) : undefined
    const nextDose = d !== undefined ? d : t ? suggestDose(t, last ?? null) : null
    setDose(nextDose)
    if (!dueTouched) setNextDueOn((t && day && nextDueDate(t, nextDose, day)) || "")
  }

  const pickType = (id: string) => {
    setTypeId(id)
    plan(offered.find((t) => t.id === id) ?? types.data?.find((t) => t.id === id), givenOn)
  }

  /** The product brings its type, lot and expiry; the maker is taken from its last use. */
  const pickProduct = (i: InventoryItem) => {
    setProductId(i.id)
    pickType(i.vaccineTypeId ?? "")
    setLotNo(i.lastLot?.lotNo ?? "")
    setExpiresOn(i.lastLot?.expiresOn ?? "")
    const last = history.find((v) => v.inventoryItemId === i.id && v.manufacturer)
    if (last) setManufacturer(last.manufacturer!)
  }

  const hint = !type
    ? "Boş bırakılırsa hatırlatma yapılmaz."
    : dose && dose < type.seriesDoses
      ? `Seri aralığından (${type.seriesIntervalDays} gün) hesaplandı.`
      : type.boosterDays
        ? `Tekrar aralığından (${type.boosterDays} gün) hesaplandı.`
        : "Bu aşının tekrarı yok; boş bırakılırsa hatırlatma yapılmaz."
  const invalid =
    (!editing && (productMode ? !product || qty === null || qty <= 0 : !typeId)) ||
    (!productMode && typeId === OTHER && !name.trim()) ||
    !givenOn ||
    givenOn > localToday() ||
    (!!nextDueOn && nextDueOn <= givenOn)

  async function submit() {
    if (invalid) return
    setBusy(true)
    const body: VaccinationBody = {
      givenOn,
      dose: seriesDoses > 1 ? dose : null,
      nextDueOn: nextDueOn || null,
      lotNo: lotNo.trim(),
      expiresOn: expiresOn || (editing ? null : undefined),
      manufacturer: manufacturer.trim(),
      notes: notes.trim(),
      ...(performer ? { doctorId: performer } : {}),
      ...(editing
        ? {}
        : product
          ? {
              inventoryItemId: product.id,
              quantity: qty!,
              ...(type ? { vaccineTypeId: type.id } : {}),
              charge: !!type?.catalogId && charging,
              fromPackage,
            }
          : typeId === OTHER
            ? { name: name.trim(), charge: false }
            : { vaccineTypeId: typeId, charge: !!type?.catalogId && charging, fromPackage }),
    }
    const ok = await onSave(body)
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Kaydı düzenle" : "Uygulama yap"}</DialogTitle>
          <DialogDescription>
            {editing
              ? [editing.name, editing.inventoryItemName].filter(Boolean).join(" · ")
              : "Kaydedilince sonraki doz hatırlatma listesine düşer; aynı aşının önceki hatırlatması kapanır."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          {productMode ? (
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor={`${uid}-product`}>Ürün</FieldLabel>
              <ProductPicker
                id={`${uid}-product`}
                products={products}
                types={types.data ?? []}
                value={product}
                onChange={pickProduct}
              />
              <FieldDescription className="flex flex-wrap items-center justify-between gap-x-3">
                <span>
                  {product
                    ? [
                        type?.name ?? "Türü yok: hatırlatma yapılmaz",
                        `stok ${formatQuantity(product.stock)} ${product.unit}`,
                      ].join(" · ")
                    : "Stoktan düşer; tür, lot ve SKT üründen gelir."}
                </span>
                <button
                  type="button"
                  className="underline underline-offset-2 hover:text-foreground"
                  onClick={() => {
                    setByType(true)
                    setProductId("")
                    setTypeId("")
                  }}
                >
                  Yalnız tür seç
                </button>
              </FieldDescription>
            </Field>
          ) : null}
          {editing || productMode ? null : (
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor={`${uid}-type`}>Tür</FieldLabel>
              <Select value={typeId} onValueChange={pickType}>
                <SelectTrigger id={`${uid}-type`} className="w-full">
                  <SelectValue
                    placeholder={types.isPending ? "Yükleniyor…" : "Aşı / uygulama seçin"}
                  />
                </SelectTrigger>
                <SelectContent>
                  {offered.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                  <SelectSeparator />
                  <SelectItem value={OTHER}>Listede olmayan…</SelectItem>
                </SelectContent>
              </Select>
              {byType && canStock && (stock.data ?? []).some(givable) ? (
                <FieldDescription>
                  <button
                    type="button"
                    className="underline underline-offset-2 hover:text-foreground"
                    onClick={() => {
                      setByType(false)
                      setTypeId("")
                    }}
                  >
                    Stoktan ürün seç
                  </button>
                </FieldDescription>
              ) : null}
            </Field>
          )}
          {product ? (
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor={`${uid}-qty`}>Miktar ({product.unit})</FieldLabel>
              <Input
                id={`${uid}-qty`}
                inputMode="decimal"
                className="w-32"
                value={quantity}
                aria-invalid={qty === null || qty <= 0}
                onChange={(e) => setQuantity(e.target.value)}
              />
              {short ? (
                <FieldDescription className="flex items-center gap-1.5 text-chart-3">
                  <AlertTriangle className="size-3.5" /> Stokta {formatQuantity(product.stock)}{" "}
                  {product.unit} var. Kaydedince stok {formatQuantity(product.stock - qty!)} olur.
                </FieldDescription>
              ) : null}
            </Field>
          ) : null}
          {!editing && !productMode && typeId === OTHER ? (
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor={`${uid}-name`}>Aşı adı</FieldLabel>
              <Input
                id={`${uid}-name`}
                value={name}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
          ) : null}
          <Field>
            <FieldLabel htmlFor={`${uid}-given`}>Tarih</FieldLabel>
            <Input
              id={`${uid}-given`}
              type="date"
              max={localToday()}
              value={givenOn}
              onChange={(e) => {
                setGivenOn(e.target.value)
                if (!editing) plan(type, e.target.value, dose)
              }}
            />
          </Field>
          {seriesDoses > 1 ? (
            <Field>
              <FieldLabel htmlFor={`${uid}-dose`}>Doz</FieldLabel>
              <Select
                value={dose ? String(dose) : BOOSTER}
                onValueChange={(v) => {
                  const d = v === BOOSTER ? null : Number(v)
                  if (editing) setDose(d)
                  else plan(type, givenOn, d)
                }}
              >
                <SelectTrigger id={`${uid}-dose`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Array.from({ length: seriesDoses }, (_, i) => (
                    <SelectItem key={i} value={String(i + 1)}>
                      {i + 1}. doz / {seriesDoses}
                    </SelectItem>
                  ))}
                  <SelectItem value={BOOSTER}>Tekrar (rapel)</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          <Field className={seriesDoses > 1 ? "sm:col-span-2" : undefined}>
            <FieldLabel htmlFor={`${uid}-next`}>Sonraki doz</FieldLabel>
            <Input
              id={`${uid}-next`}
              type="date"
              min={givenOn}
              value={nextDueOn}
              aria-invalid={!!nextDueOn && nextDueOn <= givenOn}
              onChange={(e) => {
                setDueTouched(true)
                setNextDueOn(e.target.value)
              }}
            />
            <FieldDescription>
              {dueTouched && !editing ? "Elle değiştirildi." : editing ? null : hint}
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${uid}-lot`}>Lot / seri no</FieldLabel>
            <Input
              id={`${uid}-lot`}
              value={lotNo}
              maxLength={60}
              onChange={(e) => setLotNo(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${uid}-exp`}>Son kullanma</FieldLabel>
            <Input
              id={`${uid}-exp`}
              type="date"
              value={expiresOn}
              onChange={(e) => setExpiresOn(e.target.value)}
            />
          </Field>
          <Field className={doctors.length > 1 ? undefined : "sm:col-span-2"}>
            <FieldLabel htmlFor={`${uid}-maker`}>Üretici</FieldLabel>
            <Input
              id={`${uid}-maker`}
              value={manufacturer}
              maxLength={80}
              onChange={(e) => setManufacturer(e.target.value)}
            />
          </Field>
          {doctors.length > 1 ? (
            <Field>
              <FieldLabel htmlFor={`${uid}-doctor`}>Yapan</FieldLabel>
              <Select value={performer} onValueChange={setDoctorId}>
                <SelectTrigger id={`${uid}-doctor`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {doctors.map((d) => (
                    <SelectItem key={d.id} value={d.id}>
                      {d.fullName}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor={`${uid}-notes`}>Not</FieldLabel>
            <Textarea
              id={`${uid}-notes`}
              rows={2}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
          {!editing && open ? (
            <Field orientation="horizontal" className="sm:col-span-2 rounded-md border p-3">
              <Checkbox
                id={`${uid}-package`}
                checked={fromPackage}
                onCheckedChange={(c) => setFromPackage(c === true)}
              />
              <div className="grid gap-0.5">
                <FieldLabel htmlFor={`${uid}-package`} className="flex items-center gap-1.5">
                  <Package className="size-4 text-primary" /> Paketten düş
                </FieldLabel>
                <FieldDescription>
                  {open.pkg.name}, {open.item.position}. kalem
                  {open.item.dueOn ? ` (planlanan ${formatDate(open.item.dueOn)})` : ""} · ayrı
                  ücret yazılmaz.
                </FieldDescription>
              </div>
            </Field>
          ) : null}
          {!editing && type?.catalogId && !usesPackage ? (
            <Field orientation="horizontal" className="sm:col-span-2">
              <Checkbox
                id={`${uid}-charge`}
                checked={charging}
                onCheckedChange={(c) => setCharge(c === true)}
              />
              <div className="grid gap-0.5">
                <FieldLabel htmlFor={`${uid}-charge`}>Ücretlendir</FieldLabel>
                <FieldDescription>
                  {type.price != null
                    ? `Hizmetlere ${formatMoney(type.price)} olarak eklenir ve hesaba yansır.`
                    : "Bağlı hizmetin fiyatı yok; ₺0 olarak eklenir. Fiyatı katalogdan girin."}
                </FieldDescription>
              </div>
            </Field>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button onClick={submit} disabled={invalid || busy}>
            {busy ? <Spinner /> : null} Kaydet
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Searchable stock product select: name, type and stock (K-050). */
function ProductPicker({
  id,
  products,
  types,
  value,
  onChange,
}: {
  id: string
  products: InventoryItem[]
  types: VaccineType[]
  value: InventoryItem | undefined
  onChange: (i: InventoryItem) => void
}) {
  const [open, setOpen] = useState(false)
  const typeName = (i: InventoryItem) => types.find((t) => t.id === i.vaccineTypeId)?.name
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn("w-full justify-between font-normal", !value && "text-muted-foreground")}
        >
          <span className="truncate">{value ? value.name : "Ürün ara veya seçin…"}</span>
          <ChevronsUpDown className="opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-0" align="start">
        <Command>
          <CommandInput placeholder="Ürün ya da tür adı…" />
          <CommandList>
            <CommandEmpty>Ürün bulunamadı.</CommandEmpty>
            <CommandGroup>
              {products.map((i) => (
                <CommandItem
                  key={i.id}
                  value={`${i.name} ${typeName(i) ?? ""} ${i.id}`}
                  onSelect={() => {
                    onChange(i)
                    setOpen(false)
                  }}
                >
                  <div className="grid flex-1">
                    <span>{i.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {typeName(i) ?? "Türü yok"}
                    </span>
                  </div>
                  <span
                    className={cn(
                      "text-xs tabular-nums",
                      i.stock <= 0 ? "text-destructive" : "text-muted-foreground",
                    )}
                  >
                    {formatQuantity(i.stock)} {i.unit}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
