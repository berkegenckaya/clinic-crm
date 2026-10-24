"use client"

import { useQuery } from "@tanstack/react-query"
import { EXAM_CATALOG_NAME, type ClinicalVisit } from "@clinic/contracts"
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
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { useDoctors } from "@/hooks/use-doctors"
import { api } from "@/lib/api"
import { formatMoney, type CatalogItem } from "@/lib/clinical"
import { formatDate } from "@/lib/format"
import type { Clinic } from "@/lib/types"
import { decimalInput, formatKg, parseDecimal } from "@/lib/vet"

export type VisitBody = {
  visitedAt: string
  doctorId?: string
  weightKg: number | null
  temperatureC: number | null
  heartRate: number | null
  respiratoryRate: number | null
  bodyCondition: number | null
  complaint: string | null
  findings: string | null
  diagnosis: string | null
  plan: string | null
  charge?: boolean
}

const NONE = "none"

/**
 * The service an examination charges, as the API picks it: the clinic's
 * setting, else the price list's "Muayene"; null when none is active.
 */
export function useExamService() {
  const clinic = useQuery({ queryKey: ["clinic"], queryFn: () => api.get<Clinic>("/clinic") })
  const catalog = useQuery({
    queryKey: ["treatment-catalog"],
    queryFn: () => api.get<CatalogItem[]>("/treatment-catalog"),
  })
  const setting = clinic.data?.settings.examCatalogId
  const active = (catalog.data ?? []).filter((c) => c.isActive)
  if (setting === null) return null
  return (
    (setting
      ? active.find((c) => c.id === setting)
      : active.find((c) => c.name === EXAM_CATALOG_NAME)) ?? null
  )
}

export function useDiagnoses() {
  return useQuery({
    queryKey: ["visit-diagnoses"],
    queryFn: () => api.get<string[]>("/visit-diagnoses"),
  })
}

/** "2026-10-23T14:30" in the browser's time zone, for datetime-local. */
const localDateTime = (d: Date) =>
  new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)

const whole = (text: string) => {
  const t = text.trim()
  if (!t) return null
  return /^\d+$/.test(t) ? Number(t) : NaN
}

/**
 * "Yeni muayene" and editing (V3a, K-051): vital signs on top, then the SOAP
 * fields. A new visit charges the examination service unless unticked.
 */
export function VisitDialog({
  editing,
  lastWeight,
  onClose,
  onSave,
}: {
  editing?: ClinicalVisit
  /** The animal's latest recorded weight, shown as a hint. */
  lastWeight?: { kg: number; on: string } | null
  onClose: () => void
  onSave: (body: VisitBody) => Promise<boolean>
}) {
  const uid = useId()
  const { doctors, self } = useDoctors()
  const exam = useExamService()
  const diagnoses = useDiagnoses()
  const [visitedAt, setVisitedAt] = useState(
    localDateTime(editing ? new Date(editing.visitedAt) : new Date()),
  )
  const [doctorId, setDoctorId] = useState(editing?.doctorId ?? "")
  const [weight, setWeight] = useState(decimalInput(editing?.weightKg))
  const [temperature, setTemperature] = useState(decimalInput(editing?.temperatureC))
  const [heartRate, setHeartRate] = useState(editing?.heartRate?.toString() ?? "")
  const [respiratoryRate, setRespiratoryRate] = useState(editing?.respiratoryRate?.toString() ?? "")
  const [bodyCondition, setBodyCondition] = useState(editing?.bodyCondition?.toString() ?? NONE)
  const [complaint, setComplaint] = useState(editing?.complaint ?? "")
  const [findings, setFindings] = useState(editing?.findings ?? "")
  const [diagnosis, setDiagnosis] = useState(editing?.diagnosis ?? "")
  const [plan, setPlan] = useState(editing?.plan ?? "")
  const [charge, setCharge] = useState(true)
  const [busy, setBusy] = useState(false)
  // A visit cannot be later than now (a few minutes of clock skew allowed, as the API).
  const [latest] = useState(() => localDateTime(new Date(Date.now() + 5 * 60_000)))

  const performer = doctorId || self?.id || doctors[0]?.id || ""
  const kg = parseDecimal(weight)
  const celsius = parseDecimal(temperature)
  const pulse = whole(heartRate)
  const breaths = whole(respiratoryRate)
  const bad = {
    weight: kg !== null && (Number.isNaN(kg) || kg <= 0 || kg > 9999.99),
    temperature: celsius !== null && (Number.isNaN(celsius) || celsius < 25 || celsius > 45),
    heartRate: pulse !== null && (Number.isNaN(pulse) || pulse < 1 || pulse > 600),
    respiratoryRate: breaths !== null && (Number.isNaN(breaths) || breaths < 1 || breaths > 300),
  }
  const future = visitedAt > latest
  const invalid = !visitedAt || future || Object.values(bad).some(Boolean)

  async function submit() {
    if (invalid) return
    setBusy(true)
    const round = (n: number | null, places: number) =>
      n === null ? null : Math.round(n * 10 ** places) / 10 ** places
    const ok = await onSave({
      visitedAt: new Date(visitedAt).toISOString(),
      ...(performer ? { doctorId: performer } : {}),
      weightKg: round(kg, 2),
      temperatureC: round(celsius, 1),
      heartRate: pulse,
      respiratoryRate: breaths,
      bodyCondition: bodyCondition === NONE ? null : Number(bodyCondition),
      complaint: complaint.trim() || null,
      findings: findings.trim() || null,
      diagnosis: diagnosis.trim() || null,
      plan: plan.trim() || null,
      ...(editing ? {} : { charge: !!exam && charge }),
    })
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Muayeneyi düzenle" : "Yeni muayene"}</DialogTitle>
          <DialogDescription>
            Kaydettikten sonra muayene kartından reçete yazabilir, uygulama yapabilir ve kontrol
            randevusu verebilirsiniz.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={`${uid}-at`}>Tarih ve saat</FieldLabel>
              <Input
                id={`${uid}-at`}
                type="datetime-local"
                max={latest}
                value={visitedAt}
                aria-invalid={future}
                onChange={(e) => setVisitedAt(e.target.value)}
              />
            </Field>
            {doctors.length > 1 ? (
              <Field>
                <FieldLabel htmlFor={`${uid}-doctor`}>Hekim</FieldLabel>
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
          </div>

          <fieldset className="grid gap-3 rounded-md border p-3">
            <legend className="px-1 text-xs font-medium text-muted-foreground">Vitaller</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <Field>
                <FieldLabel htmlFor={`${uid}-kg`}>Kilo (kg)</FieldLabel>
                <Input
                  id={`${uid}-kg`}
                  inputMode="decimal"
                  value={weight}
                  aria-invalid={bad.weight}
                  onChange={(e) => setWeight(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${uid}-temp`}>Ateş (°C)</FieldLabel>
                <Input
                  id={`${uid}-temp`}
                  inputMode="decimal"
                  value={temperature}
                  aria-invalid={bad.temperature}
                  onChange={(e) => setTemperature(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${uid}-hr`}>Nabız (/dk)</FieldLabel>
                <Input
                  id={`${uid}-hr`}
                  inputMode="numeric"
                  value={heartRate}
                  aria-invalid={bad.heartRate}
                  onChange={(e) => setHeartRate(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${uid}-rr`}>Solunum (/dk)</FieldLabel>
                <Input
                  id={`${uid}-rr`}
                  inputMode="numeric"
                  value={respiratoryRate}
                  aria-invalid={bad.respiratoryRate}
                  onChange={(e) => setRespiratoryRate(e.target.value)}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor={`${uid}-bcs`}>VKS</FieldLabel>
                <Select value={bodyCondition} onValueChange={setBodyCondition}>
                  <SelectTrigger id={`${uid}-bcs`} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>—</SelectItem>
                    {Array.from({ length: 9 }, (_, i) => (
                      <SelectItem key={i} value={String(i + 1)}>
                        {i + 1}/9
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            {lastWeight && !editing ? (
              <FieldDescription>
                Son kilo: {formatKg(lastWeight.kg)} ({formatDate(lastWeight.on)}) · VKS: vücut
                kondisyon skoru
              </FieldDescription>
            ) : null}
          </fieldset>

          <Field>
            <FieldLabel htmlFor={`${uid}-complaint`}>Şikayet / anamnez</FieldLabel>
            <Textarea
              id={`${uid}-complaint`}
              rows={2}
              maxLength={5000}
              value={complaint}
              onChange={(e) => setComplaint(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${uid}-findings`}>Muayene bulguları</FieldLabel>
            <Textarea
              id={`${uid}-findings`}
              rows={3}
              maxLength={5000}
              value={findings}
              onChange={(e) => setFindings(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${uid}-diagnosis`}>Tanı</FieldLabel>
            <Input
              id={`${uid}-diagnosis`}
              list={`${uid}-diagnoses`}
              maxLength={300}
              autoComplete="off"
              value={diagnosis}
              onChange={(e) => setDiagnosis(e.target.value)}
            />
            <datalist id={`${uid}-diagnoses`}>
              {(diagnoses.data ?? []).map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
            {diagnoses.data?.length ? (
              <FieldDescription>Daha önce yazılan tanılar yazarken önerilir.</FieldDescription>
            ) : null}
          </Field>
          <Field>
            <FieldLabel htmlFor={`${uid}-plan`}>Tedavi planı / not</FieldLabel>
            <Textarea
              id={`${uid}-plan`}
              rows={2}
              maxLength={5000}
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
            />
          </Field>
          {!editing && exam ? (
            <Field orientation="horizontal">
              <Checkbox
                id={`${uid}-charge`}
                checked={charge}
                onCheckedChange={(c) => setCharge(c === true)}
              />
              <div className="grid gap-0.5">
                <FieldLabel htmlFor={`${uid}-charge`}>Muayene ücreti</FieldLabel>
                <FieldDescription>
                  {exam.price != null
                    ? `${exam.name} · Hizmetlere ${formatMoney(exam.price)} olarak eklenir.`
                    : `${exam.name} · fiyatı yok; ₺0 olarak eklenir. Fiyatı katalogdan girin.`}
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
