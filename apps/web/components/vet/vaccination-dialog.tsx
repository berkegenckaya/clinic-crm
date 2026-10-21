"use client"

import { useQuery } from "@tanstack/react-query"
import {
  nextDueDate,
  suggestDose,
  type Species,
  type Vaccination,
  type VaccineType,
} from "@clinic/contracts"
import { useId, useState } from "react"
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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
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
import { api } from "@/lib/api"
import { formatMoney } from "@/lib/clinical"
import { localToday } from "@/lib/vet"

export const VACCINE_TYPES_KEY = ["vaccine-types"]
const OTHER = "__other"
const BOOSTER = "booster"

export function useVaccineTypes() {
  return useQuery({
    queryKey: VACCINE_TYPES_KEY,
    queryFn: () => api.get<VaccineType[]>("/vaccine-types"),
  })
}

export type VaccinationBody = {
  vaccineTypeId?: string
  name?: string
  givenOn: string
  dose: number | null
  nextDueOn: string | null
  lotNo?: string
  manufacturer?: string
  notes?: string
  doctorId?: string
  charge?: boolean
}

/**
 * "Aşı yap" and editing a shot (K-046). The dose follows the animal's last
 * shot of the same vaccine and the next date is worked out from the vaccine's
 * schedule until the member changes it.
 */
export function VaccinationDialog({
  species,
  history,
  editing,
  onClose,
  onSave,
}: {
  species: Species | null
  /** The animal's shots, newest first (for the next dose). */
  history: Vaccination[]
  editing?: Vaccination
  onClose: () => void
  onSave: (body: VaccinationBody) => Promise<boolean>
}) {
  const uid = useId()
  const types = useVaccineTypes()
  const { doctors, self } = useDoctors()
  const offered = (types.data ?? []).filter(
    (t) => !species || !t.species.length || t.species.includes(species),
  )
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

  /** Dose and next date for a vaccine and day, unless the member set the date. */
  function plan(t: VaccineType | undefined, day: string, d?: number | null) {
    const last = t ? history.find((v) => v.vaccineTypeId === t.id && v.givenOn <= day) : undefined
    const nextDose = d !== undefined ? d : t ? suggestDose(t, last ?? null) : null
    setDose(nextDose)
    if (!dueTouched) setNextDueOn((t && day && nextDueDate(t, nextDose, day)) || "")
  }

  const pickType = (id: string) => {
    setTypeId(id)
    plan(
      offered.find((t) => t.id === id),
      givenOn,
    )
  }

  const hint = !type
    ? "Boş bırakılırsa hatırlatma yapılmaz."
    : dose && dose < type.seriesDoses
      ? `Seri aralığından (${type.seriesIntervalDays} gün) hesaplandı.`
      : type.boosterDays
        ? `Tekrar aralığından (${type.boosterDays} gün) hesaplandı.`
        : "Bu aşının tekrarı yok; boş bırakılırsa hatırlatma yapılmaz."
  const invalid =
    (!editing && !typeId) ||
    (typeId === OTHER && !name.trim()) ||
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
      manufacturer: manufacturer.trim(),
      notes: notes.trim(),
      ...(performer ? { doctorId: performer } : {}),
      ...(editing
        ? {}
        : typeId === OTHER
          ? { name: name.trim(), charge: false }
          : { vaccineTypeId: typeId, charge: !!type?.catalogId && charging }),
    }
    const ok = await onSave(body)
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Aşı kaydını düzenle" : "Aşı yap"}</DialogTitle>
          <DialogDescription>
            {editing
              ? editing.name
              : "Kaydedilince sonraki doz hatırlatma listesine düşer; aynı aşının önceki hatırlatması kapanır."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          {editing ? null : (
            <Field className="sm:col-span-2">
              <FieldLabel htmlFor={`${uid}-type`}>Aşı</FieldLabel>
              <Select value={typeId} onValueChange={pickType}>
                <SelectTrigger id={`${uid}-type`} className="w-full">
                  <SelectValue placeholder={types.isPending ? "Yükleniyor…" : "Aşı seçin"} />
                </SelectTrigger>
                <SelectContent>
                  {offered.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
                  <SelectSeparator />
                  <SelectItem value={OTHER}>Listede olmayan aşı…</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          )}
          {!editing && typeId === OTHER ? (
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
            <FieldLabel htmlFor={`${uid}-maker`}>Üretici</FieldLabel>
            <Input
              id={`${uid}-maker`}
              value={manufacturer}
              maxLength={80}
              onChange={(e) => setManufacturer(e.target.value)}
            />
          </Field>
          {doctors.length > 1 ? (
            <Field className="sm:col-span-2">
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
          {!editing && type?.catalogId ? (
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
