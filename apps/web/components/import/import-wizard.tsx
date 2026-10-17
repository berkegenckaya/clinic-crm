"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import {
  IMPORT_BATCH,
  type ImportAppointmentRow,
  type ImportPatientRow,
  type ImportResult,
} from "@clinic/contracts"
import { ArrowLeft, CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react"
import Link from "next/link"
import { useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { ListPager, usePages } from "@/components/list-pager"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api } from "@/lib/api"
import { downloadFile, toCsv } from "@/lib/csv"
import { errorMessage } from "@/lib/errors"
import { autoMap, chunks, ImportFileError, readTable, type Table as Sheet } from "@/lib/import"
import type { Member, Unit } from "@/lib/types"
import {
  APPOINTMENT_FIELDS,
  describe,
  isProblem,
  PATIENT_FIELDS,
  TEMPLATES,
  toAppointmentRow,
  toPatientRow,
  type ImportKind,
  type Mapping,
} from "./fields"

const NONE = "-"
const NO_DOCTOR = "__none"

type Problem = { line: number; status: "duplicate" | "failed"; text: string }
type Outcome = {
  created: number
  duplicates: number
  failed: number
  patientsCreated: number
  problems: Problem[]
}

const KIND_TEXT: Record<ImportKind, { noun: string; done: string; href: string; link: string }> = {
  patients: { noun: "hasta", done: "hasta eklendi", href: "/patients", link: "Hastalara git" },
  appointments: {
    noun: "randevu",
    done: "randevu eklendi",
    href: "/appointments?view=list",
    link: "Randevulara git",
  },
}

/**
 * Rakipten içe aktarma (K-036): file → column matching → check (dry run on
 * the server, nothing saved) → import. Patients first, then appointments,
 * which find their patient by the old program's number, phone or name.
 */
export function ImportWizard() {
  const queryClient = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const [kind, setKind] = useState<ImportKind>("patients")
  const [fileName, setFileName] = useState<string | null>(null)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [mapping, setMapping] = useState<Mapping>({})
  const [doctorMap, setDoctorMap] = useState<Record<string, string>>({})
  const [unitMap, setUnitMap] = useState<Record<string, string>>({})
  const [defaultUnit, setDefaultUnit] = useState("")
  const [createMissing, setCreateMissing] = useState(true)
  const [busy, setBusy] = useState<null | { label: string; done: number; total: number }>(null)
  const [preview, setPreview] = useState<Outcome | null>(null)
  const [result, setResult] = useState<Outcome | null>(null)

  const units = useQuery({
    queryKey: ["units"],
    queryFn: () => api.get<Unit[]>("/units"),
    enabled: kind === "appointments",
  })
  const members = useQuery({
    queryKey: ["members"],
    queryFn: () => api.get<Member[]>("/members"),
    enabled: kind === "appointments",
  })
  const activeUnits = (units.data ?? []).filter((u) => u.isActive)
  const doctors = (members.data ?? []).filter(
    (m) => m.isActive && ["owner", "admin", "doctor"].includes(m.role),
  )
  const unitId = defaultUnit || activeUnits[0]?.id || ""

  const fields = kind === "patients" ? PATIENT_FIELDS : APPOINTMENT_FIELDS
  const distinct = (key: string) => {
    const i = mapping[key]
    if (i === null || i === undefined || !sheet) return []
    return [...new Set(sheet.rows.map((r) => r[i]?.trim() ?? "").filter(Boolean))].sort((a, b) =>
      a.localeCompare(b, "tr"),
    )
  }
  const doctorValues = useMemo(() => distinct("doctor"), [sheet, mapping]) // eslint-disable-line react-hooks/exhaustive-deps
  const unitValues = useMemo(() => distinct("unit"), [sheet, mapping]) // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => {
    setSheet(null)
    setFileName(null)
    setPreview(null)
    setResult(null)
  }

  async function choose(file: File | undefined) {
    if (!file) return
    try {
      const table = await readTable(file)
      setSheet(table)
      setFileName(file.name)
      setMapping(autoMap(table.headers, fields))
      setDoctorMap({})
      setUnitMap({})
      setPreview(null)
      setResult(null)
    } catch (e) {
      toast.error(e instanceof ImportFileError ? e.message : "Dosya okunamadı.")
    }
  }

  // Doctor and unit names in the file matched to members/units by name.
  const doctorFor = (v: string) =>
    doctorMap[v] ??
    doctors.find((d) => {
      const n = (s: string) =>
        s
          .toLocaleLowerCase("tr-TR")
          .replace(/^dr\.?\s*|^dt\.?\s*/, "")
          .trim()
      return n(d.fullName) === n(v)
    })?.id ??
    ""
  const unitFor = (v: string) =>
    unitMap[v] ??
    activeUnits.find((u) => u.name.toLocaleLowerCase("tr-TR") === v.toLocaleLowerCase("tr-TR"))
      ?.id ??
    ""

  const nameMapped =
    mapping.fullName != null || (mapping.firstName != null && mapping.lastName != null)
  const patientMapped =
    mapping.patientRef != null || mapping.patientName != null || mapping.patientPhone != null
  const ready =
    !!sheet &&
    (kind === "patients" ? nameMapped : mapping.date != null && patientMapped && !!unitId)

  /** Converts every row; local problems never reach the API. */
  function build() {
    const items: { line: number; row: ImportPatientRow | ImportAppointmentRow }[] = []
    const problems: Problem[] = []
    const ctx = {
      doctors: Object.fromEntries(
        doctorValues.map((v) => [v, doctorFor(v) === NO_DOCTOR ? "" : doctorFor(v)]),
      ),
      units: Object.fromEntries(unitValues.map((v) => [v, unitFor(v)])),
      defaultUnit: unitId,
    }
    sheet!.rows.forEach((r, i) => {
      const line = i + 2 // header is line 1
      const row = kind === "patients" ? toPatientRow(r, mapping) : toAppointmentRow(r, mapping, ctx)
      if (isProblem(row))
        problems.push({
          line,
          status: "failed",
          text: describe({ status: "failed", code: row.code }, kind),
        })
      else items.push({ line, row })
    })
    return { items, problems }
  }

  async function run(dryRun: boolean) {
    const { items, problems } = build()
    const outcome: Outcome = {
      created: 0,
      duplicates: 0,
      failed: problems.length,
      patientsCreated: 0,
      problems: [...problems],
    }
    const batches = chunks(items, IMPORT_BATCH)
    setBusy({ label: dryRun ? "Kontrol ediliyor" : "Aktarılıyor", done: 0, total: items.length })
    try {
      for (const [b, batch] of batches.entries()) {
        const res = await api.post<ImportResult>(`/imports/${kind}`, {
          rows: batch.map((x) => x.row),
          dryRun,
          ...(kind === "appointments" ? { createMissingPatients: createMissing } : {}),
        })
        outcome.created += res.created
        outcome.duplicates += res.duplicates
        outcome.failed += res.failed
        outcome.patientsCreated += res.patientsCreated ?? 0
        for (const r of res.rows) {
          if (r.status === "created") continue
          outcome.problems.push({
            line: batch[r.index]!.line,
            status: r.status,
            text: describe(r, kind),
          })
        }
        setBusy((s) => s && { ...s, done: Math.min(items.length, (b + 1) * IMPORT_BATCH) })
      }
      outcome.problems.sort((a, b) => a.line - b.line)
      if (dryRun) setPreview(outcome)
      else {
        setResult(outcome)
        void queryClient.invalidateQueries({ queryKey: ["patients"] })
        void queryClient.invalidateQueries({ queryKey: ["appointments"] })
        toast.success(`${outcome.created} ${KIND_TEXT[kind].done}`)
      }
    } catch (e) {
      toast.error(errorMessage(e))
      // A batch already saved stays saved; show what happened so far.
      if (!dryRun) setResult(outcome)
    } finally {
      setBusy(null)
    }
  }

  const text = KIND_TEXT[kind]

  if (result) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="size-5 text-chart-2" /> Aktarım tamamlandı
          </CardTitle>
          <CardDescription>{fileName}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <Counts outcome={result} noun={text.noun} final />
          <Problems outcome={result} kind={kind} />
        </CardContent>
        <CardFooter className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href={text.href}>{text.link}</Link>
          </Button>
          {kind === "patients" ? (
            <Button
              variant="outline"
              onClick={() => {
                reset()
                setKind("appointments")
              }}
            >
              Şimdi randevuları aktar
            </Button>
          ) : null}
          <Button variant="ghost" onClick={reset}>
            Başka dosya
          </Button>
        </CardFooter>
      </Card>
    )
  }

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Başka programdan aktar</CardTitle>
          <CardDescription>
            Eski programınızdan aldığınız Excel (.xlsx) ya da CSV dosyasını yükleyin. Önce
            hastaları, sonra randevuları aktarın; randevular hastalarını eski hasta numarası,
            telefon ya da ad soyad ile bulur. Aynı dosyayı iki kez yüklemek kayıtları çoğaltmaz.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <ToggleGroup
              type="single"
              variant="outline"
              value={kind}
              onValueChange={(v) => {
                if (!v) return
                setKind(v as ImportKind)
                reset()
              }}
              disabled={!!busy}
            >
              <ToggleGroupItem value="patients">1 · Hastalar</ToggleGroupItem>
              <ToggleGroupItem value="appointments">2 · Randevular</ToggleGroupItem>
            </ToggleGroup>
            <Button
              variant="link"
              size="sm"
              className="px-0"
              onClick={() =>
                downloadFile(
                  `ornek-${kind === "patients" ? "hastalar" : "randevular"}.csv`,
                  toCsv(TEMPLATES[kind].head, TEMPLATES[kind].rows),
                )
              }
            >
              <Download /> Örnek dosya
            </Button>
          </div>
          <div
            className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-6 text-center"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault()
              void choose(e.dataTransfer.files[0])
            }}
          >
            <FileSpreadsheet className="size-8 text-muted-foreground" aria-hidden />
            {sheet ? (
              <p className="text-sm">
                <span className="font-medium">{fileName}</span> · {sheet.rows.length} satır,{" "}
                {sheet.headers.length} sütun
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                Dosyayı buraya bırakın ya da seçin (.xlsx, .csv)
              </p>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => input.current?.click()}
              disabled={!!busy}
            >
              <Upload /> {sheet ? "Başka dosya seç" : "Dosya seç"}
            </Button>
            <input
              ref={input}
              type="file"
              className="hidden"
              accept=".xlsx,.xls,.csv,.txt,text/csv"
              onChange={(e) => {
                void choose(e.target.files?.[0])
                e.target.value = ""
              }}
            />
          </div>
        </CardContent>
      </Card>

      {sheet ? (
        <Card>
          <CardHeader>
            <CardTitle>Sütunları eşleştirin</CardTitle>
            <CardDescription>
              Başlıklara göre tahmin edildi. Kullanılmayacak alanı &quot;—&quot; bırakın.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6">
            <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {fields.map((f) => {
                const i = mapping[f.key]
                const sample = i != null ? sheet.rows.find((r) => r[i])?.[i] : undefined
                return (
                  <Field key={f.key} className="gap-1.5">
                    <FieldLabel htmlFor={`map-${f.key}`}>{f.label}</FieldLabel>
                    <Select
                      value={i == null ? NONE : String(i)}
                      onValueChange={(v) => {
                        setMapping((m) => ({ ...m, [f.key]: v === NONE ? null : Number(v) }))
                        setPreview(null)
                      }}
                    >
                      <SelectTrigger id={`map-${f.key}`} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>—</SelectItem>
                        {sheet.headers.map((h, j) => (
                          <SelectItem key={j} value={String(j)}>
                            {h}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {sample ? (
                      <FieldDescription className="truncate">Örnek: {sample}</FieldDescription>
                    ) : null}
                  </Field>
                )
              })}
            </div>

            {kind === "patients" && !nameMapped ? (
              <Alert>
                <AlertTitle>Ad soyad sütunu seçin</AlertTitle>
                <AlertDescription>
                  Ya tek sütunda &quot;Ad soyad&quot; ya da ayrı &quot;Ad&quot; ve &quot;Soyad&quot;
                  gerekli.
                </AlertDescription>
              </Alert>
            ) : null}

            {kind === "appointments" ? (
              <div className="grid gap-4">
                {!patientMapped ? (
                  <Alert>
                    <AlertTitle>Hastayı bulmak için bir sütun seçin</AlertTitle>
                    <AlertDescription>Hasta no, hasta adı ya da telefon.</AlertDescription>
                  </Alert>
                ) : null}
                <Field className="max-w-sm">
                  <FieldLabel htmlFor="imp-unit">
                    {unitValues.length ? "Eşleşmeyen ünitler için" : "Randevular hangi ünite?"}
                  </FieldLabel>
                  <Select value={unitId} onValueChange={setDefaultUnit}>
                    <SelectTrigger id="imp-unit" className="w-full">
                      <SelectValue placeholder="Ünit seçin" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeUnits.map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {!activeUnits.length && units.isSuccess ? (
                    <FieldDescription>
                      Önce Şubeler ve üniteler sayfasından bir ünit ekleyin.
                    </FieldDescription>
                  ) : null}
                </Field>
                <ValueMap
                  title="Dosyadaki hekimler"
                  placeholder="Hekim atanmaz"
                  values={doctorValues}
                  value={doctorFor}
                  onChange={(v, id) => setDoctorMap((m) => ({ ...m, [v]: id }))}
                  options={[
                    { id: NO_DOCTOR, name: "Hekim atama" },
                    ...doctors.map((d) => ({ id: d.id, name: d.fullName })),
                  ]}
                />
                <ValueMap
                  title="Dosyadaki üniteler"
                  placeholder="Varsayılan ünit"
                  values={unitValues}
                  value={unitFor}
                  onChange={(v, id) => setUnitMap((m) => ({ ...m, [v]: id }))}
                  options={activeUnits.map((u) => ({ id: u.id, name: u.name }))}
                />
                <label className="flex items-start gap-2 text-sm">
                  <Checkbox
                    checked={createMissing}
                    onCheckedChange={(c) => {
                      setCreateMissing(c === true)
                      setPreview(null)
                    }}
                    className="mt-0.5"
                  />
                  <span>
                    Bulunamayan hastaları ad soyad ve telefonla oluştur
                    <span className="block text-muted-foreground">
                      Kapalıysa bu randevular aktarılmaz ve listede gösterilir.
                    </span>
                  </span>
                </label>
              </div>
            ) : null}

            {preview ? (
              <div className="grid gap-4">
                <Counts outcome={preview} noun={text.noun} />
                <Problems outcome={preview} kind={kind} />
              </div>
            ) : null}
            {busy ? (
              <div className="grid gap-1.5">
                <span className="text-sm text-muted-foreground">
                  {busy.label}… {busy.done} / {busy.total}
                </span>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-[width]"
                    style={{ width: `${busy.total ? (busy.done / busy.total) * 100 : 0}%` }}
                  />
                </div>
              </div>
            ) : null}
          </CardContent>
          <CardFooter className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={reset} disabled={!!busy}>
              <ArrowLeft /> Vazgeç
            </Button>
            <div className="ml-auto flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => run(true)} disabled={!ready || !!busy}>
                {busy?.label === "Kontrol ediliyor" ? <Spinner /> : null}
                Kontrol et
              </Button>
              <Button
                onClick={() => run(false)}
                disabled={!ready || !!busy || !preview || !preview.created}
              >
                {busy?.label === "Aktarılıyor" ? <Spinner /> : null}
                {preview ? `${preview.created} ${text.noun} aktar` : "Aktar"}
              </Button>
            </div>
          </CardFooter>
        </Card>
      ) : null}
    </div>
  )
}

function ValueMap({
  title,
  values,
  value,
  onChange,
  options,
  placeholder,
}: {
  title: string
  values: string[]
  value: (v: string) => string
  onChange: (v: string, id: string) => void
  options: { id: string; name: string }[]
  placeholder: string
}) {
  if (!values.length) return null
  return (
    <div className="grid gap-2">
      <span className="text-sm font-medium">{title}</span>
      <div className="grid gap-2 sm:grid-cols-2">
        {values.slice(0, 40).map((v) => (
          <div key={v} className="flex items-center gap-2">
            <span className="w-2/5 truncate text-sm" title={v}>
              {v}
            </span>
            <Select value={value(v) || undefined} onValueChange={(id) => onChange(v, id)}>
              <SelectTrigger size="sm" className="flex-1" aria-label={`${title}: ${v}`}>
                <SelectValue placeholder={placeholder} />
              </SelectTrigger>
              <SelectContent>
                {options.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ))}
      </div>
      {values.length > 40 ? (
        <p className="text-xs text-muted-foreground">
          İlk 40 değer gösteriliyor; diğerleri varsayılana düşer.
        </p>
      ) : null}
    </div>
  )
}

function Counts({ outcome, noun, final }: { outcome: Outcome; noun: string; final?: boolean }) {
  const items = [
    {
      n: outcome.created,
      label: final ? `${noun} eklendi` : `${noun} eklenecek`,
      tone: "text-chart-2",
    },
    { n: outcome.duplicates, label: "zaten kayıtlı (atlanır)", tone: "text-muted-foreground" },
    {
      n: outcome.failed,
      label: "hatalı (atlanır)",
      tone: outcome.failed ? "text-destructive" : "text-muted-foreground",
    },
  ]
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-3 gap-3">
        {items.map((i) => (
          <div key={i.label} className="rounded-lg border p-3">
            <div className={`text-2xl font-semibold tabular-nums ${i.tone}`}>{i.n}</div>
            <div className="text-xs text-muted-foreground">{i.label}</div>
          </div>
        ))}
      </div>
      {outcome.patientsCreated ? (
        <p className="text-sm text-muted-foreground">
          {outcome.patientsCreated} yeni hasta {final ? "oluşturuldu" : "oluşturulacak"}.
        </p>
      ) : null}
    </div>
  )
}

function Problems({ outcome, kind }: { outcome: Outcome; kind: ImportKind }) {
  const pages = usePages(outcome.problems, 10)
  if (!outcome.problems.length) return null
  return (
    <div className="grid gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">Atlanan satırlar</span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            downloadFile(
              `aktarim-sorunlari-${kind}.csv`,
              toCsv(
                ["Satır", "Durum", "Açıklama"],
                outcome.problems.map((p) => [
                  p.line,
                  p.status === "duplicate" ? "Zaten kayıtlı" : "Hatalı",
                  p.text,
                ]),
              ),
            )
          }
        >
          <Download /> Listeyi indir
        </Button>
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-20">Satır</TableHead>
            <TableHead>Açıklama</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {pages.rows.map((p) => (
            <TableRow key={`${p.line}-${p.text}`}>
              <TableCell className="tabular-nums">{p.line}</TableCell>
              <TableCell
                className={p.status === "failed" ? "text-destructive" : "text-muted-foreground"}
              >
                {p.text}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <ListPager {...pages} />
    </div>
  )
}
