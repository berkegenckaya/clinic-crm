"use client"

import { useQueryClient } from "@tanstack/react-query"
import {
  labFlag,
  type LabExtraction,
  type LabPanel,
  type LabParam,
  type LabResult,
  type LabValue,
  type Species,
} from "@clinic/contracts"
import { FileText, Plus, Sparkles, Upload, X } from "lucide-react"
import { useId, useMemo, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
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
import { api } from "@/lib/api"
import { useAssistantStatus } from "@/lib/assistant"
import { formatMoney } from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import { uploadPatientFile } from "@/lib/files"
import { formatDate } from "@/lib/format"
import {
  LAB_PANELS_KEY,
  labValueText,
  limitInput,
  parseLabInput,
  parseLimit,
  refText,
  useLabPanels,
} from "@/lib/labs"
import { cn } from "@/lib/utils"
import { localToday } from "@/lib/vet"
import { useVisits } from "./animal-visits"

export type LabResultBody = {
  panelId?: string | null
  panelName: string
  takenOn: string
  lab: string | null
  visitId?: string | null
  values: LabValue[]
  fileId?: string | null
  notes: string | null
  charge?: boolean
}

type Row = {
  key: number
  code: string
  name: string
  unit: string
  low: string
  high: string
  input: string
  /** Added by hand or read from the document outside the panel: name is editable. */
  custom: boolean
}

const NONE = "__none"
let seq = 0
const row = (p: Partial<LabValue> & { custom?: boolean } = {}): Row => ({
  key: ++seq,
  code: p.code ?? "",
  name: p.name ?? "",
  unit: p.unit ?? "",
  low: limitInput(p.refLow ?? null),
  high: limitInput(p.refHigh ?? null),
  input:
    p.value !== undefined || p.text !== undefined
      ? labValueText({ value: p.value ?? null, text: p.text ?? null })
      : "",
  custom: p.custom ?? false,
})

/** The panel's parameters, keeping what was already typed for the same code. */
function panelRows(params: LabParam[], current: Row[]): Row[] {
  const typed = new Map(current.map((r) => [r.code.toUpperCase(), r]))
  return params.map((p) => {
    const t = typed.get(p.code.toUpperCase())
    return { ...row(p), input: t?.input ?? "" }
  })
}

/** What the AI read, laid over the panel: panel order first, then extras. */
function readRows(reading: LabExtraction, panel: LabPanel | null): Row[] {
  const read = new Map(reading.values.map((v) => [v.code.toUpperCase(), v]))
  const fromPanel = (panel?.params ?? []).map((p) => {
    const v = read.get(p.code.toUpperCase())
    read.delete(p.code.toUpperCase())
    return v ? row(v) : row(p)
  })
  const extras = [...read.values()].map((v) => row({ ...v, custom: true }))
  return [...fromPanel, ...extras]
}

type Reading =
  | { state: "idle" }
  | { state: "uploading" }
  | { state: "reading" }
  | { state: "read"; count: number }
  | { state: "attached"; reason: string | null }

/**
 * "Tahlil ekle" (V3b, K-052): drop the lab's PDF or a photo of the printout;
 * the AI reads it into the rows below, and nothing is saved until the vet
 * checks the values. Without the assistant the document is only attached.
 */
export function LabResultDialog({
  patientId,
  species,
  editing,
  visitId,
  onClose,
  onSave,
}: {
  patientId: string
  species: Species | null
  editing?: LabResult
  /** Taken during this examination. */
  visitId?: string
  onClose: () => void
  onSave: (body: LabResultBody) => Promise<boolean>
}) {
  const uid = useId()
  const queryClient = useQueryClient()
  const assistant = useAssistantStatus()
  const panels = (useLabPanels().data ?? []).filter(
    (p) => !p.species.length || (species && p.species.includes(species)),
  )
  const visits = useVisits(patientId)
  const [panelId, setPanelId] = useState(editing ? (editing.panelId ?? NONE) : "")
  const [panelName, setPanelName] = useState(editing?.panelName ?? "")
  const [takenOn, setTakenOn] = useState(editing?.takenOn ?? localToday())
  const [lab, setLab] = useState(editing?.lab ?? "")
  const [visit, setVisit] = useState(editing ? (editing.visitId ?? NONE) : (visitId ?? NONE))
  // null until edited: the default panel's rows are shown.
  const [rows, setRows] = useState<Row[] | null>(() =>
    editing ? editing.values.map((v) => row(v)) : null,
  )
  const [notes, setNotes] = useState(editing?.notes ?? "")
  const [file, setFile] = useState(editing?.file ?? null)
  const [charge, setCharge] = useState(true)
  const [reading, setReading] = useState<Reading>({ state: "idle" })
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)

  // Until the member picks one, the first panel that fits the animal.
  const effectivePanel = panelId || (editing ? NONE : (panels[0]?.id ?? NONE))
  const panel = panels.find((p) => p.id === effectivePanel) ?? null
  // Stable keys until the member edits them, so a refetch never steals focus.
  const derived = useMemo(
    () => (panel ? panelRows(panel.params, []) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [panel?.id],
  )
  const shownRows = rows ?? derived

  const set = (key: number, patch: Partial<Row>) =>
    setRows(() => shownRows.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  function choosePanel(id: string) {
    setPanelId(id)
    const p = panels.find((x) => x.id === id)
    if (p) {
      setPanelName(p.name)
      setRows(panelRows(p.params, shownRows))
    } else setRows(shownRows)
  }

  async function onFile(f: File | undefined) {
    if (!f) return
    setReading({ state: "uploading" })
    try {
      const uploaded = await uploadPatientFile(patientId, f, { kind: "lab", teeth: [], takenOn })
      setFile({ id: uploaded.id, fileName: uploaded.fileName, mimeType: uploaded.mimeType })
      if (!assistant.data?.enabled || !assistant.data.configured) {
        setReading({ state: "attached", reason: null })
        return
      }
      setReading({ state: "reading" })
      const r = await api.post<LabExtraction>(`/patients/${patientId}/lab-results/extract`, {
        fileId: uploaded.id,
      })
      // The panels may still have been loading when the file was dropped.
      const loaded = await queryClient.ensureQueryData({
        queryKey: LAB_PANELS_KEY,
        queryFn: () => api.get<LabPanel[]>("/lab-panels"),
      })
      const p = loaded.find((x) => x.id === r.panelId) ?? null
      setPanelId(p?.id ?? NONE)
      setPanelName(p?.name ?? r.panelName ?? "")
      if (r.takenOn) setTakenOn(r.takenOn)
      if (r.lab) setLab(r.lab)
      setRows(readRows(r, p))
      setReading(
        r.values.length
          ? { state: "read", count: r.values.length }
          : { state: "attached", reason: "Belgede değer bulunamadı." },
      )
    } catch (e) {
      setReading({ state: "attached", reason: errorMessage(e) })
    }
  }

  const filled = shownRows.filter((r) => r.input.trim())
  const badRow = (r: Row) =>
    (r.custom && !r.name.trim()) ||
    Number.isNaN(parseLimit(r.low)) ||
    Number.isNaN(parseLimit(r.high))
  const name = (panel?.name ?? panelName).trim()
  const working = reading.state === "uploading" || reading.state === "reading"
  const invalid =
    !filled.length || filled.some(badRow) || !name || !takenOn || takenOn > localToday() || working

  async function submit() {
    if (invalid) return
    setBusy(true)
    const ok = await onSave({
      panelId: panel?.id ?? null,
      panelName: name,
      takenOn,
      lab: lab.trim() || null,
      visitId: visit === NONE ? null : visit,
      values: filled.map((r) => {
        const label = r.name.trim()
        return {
          code: (r.code.trim() || label).slice(0, 20),
          name: label.slice(0, 80),
          unit: r.unit.trim() || null,
          refLow: parseLimit(r.low),
          refHigh: parseLimit(r.high),
          ...parseLabInput(r.input),
        }
      }),
      fileId: file?.id ?? null,
      notes: notes.trim() || null,
      ...(editing ? {} : { charge: !!panel?.catalogId && charge }),
    })
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Tahlili düzenle" : "Tahlil ekle"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Değerleri ve referans aralıklarını düzeltebilirsiniz."
              : "Laboratuvarın PDF'ini ya da sonucun fotoğrafını bırakın; değerler aşağıya dolar. Kontrol edip kaydedin."}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          {!editing ? (
            <label
              htmlFor={`${uid}-file`}
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragging(false)
                if (!working) void onFile(e.dataTransfer.files[0])
              }}
              className={cn(
                "flex cursor-pointer flex-col items-center gap-1 rounded-lg border border-dashed px-4 py-5 text-center text-sm transition-colors",
                dragging ? "border-primary bg-primary/5" : "hover:bg-muted/50",
                working && "pointer-events-none opacity-70",
              )}
            >
              {working ? (
                <>
                  <Spinner className="size-5" />
                  <span className="font-medium">
                    {reading.state === "uploading" ? "Yükleniyor…" : "Belge okunuyor…"}
                  </span>
                  <span className="text-xs text-muted-foreground">Birkaç saniye sürebilir.</span>
                </>
              ) : file ? (
                <>
                  <FileText className="size-5 text-primary" />
                  <span className="max-w-full truncate font-medium">{file.fileName}</span>
                  <span className="text-xs text-muted-foreground">
                    Başka bir belge seçmek için tıklayın
                  </span>
                </>
              ) : (
                <>
                  <Upload className="size-5 text-muted-foreground" />
                  <span className="font-medium">Tahlil belgesini sürükleyin ya da seçin</span>
                  <span className="text-xs text-muted-foreground">
                    PDF veya fotoğraf · telefonda fotoğraf çekebilirsiniz
                  </span>
                </>
              )}
              <input
                id={`${uid}-file`}
                type="file"
                accept="application/pdf,image/*"
                className="sr-only"
                onChange={(e) => {
                  void onFile(e.target.files?.[0])
                  e.target.value = ""
                }}
              />
            </label>
          ) : file ? (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <FileText className="size-4" /> {file.fileName}
            </p>
          ) : null}

          {reading.state === "read" ? (
            <Alert>
              <Sparkles />
              <AlertDescription>
                AI {reading.count} değer okudu. Değerleri ve aralıkları belgeyle karşılaştırıp
                kaydedin.
              </AlertDescription>
            </Alert>
          ) : reading.state === "attached" ? (
            <Alert>
              <FileText />
              <AlertDescription>
                {reading.reason ??
                  "Belge eklendi. AI asistan kapalı olduğu için değerler okunmadı; aşağıya girin (Klinik ayarları → Genel → AI asistan)."}
              </AlertDescription>
            </Alert>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-3">
            <Field>
              <FieldLabel htmlFor={`${uid}-panel`}>Panel</FieldLabel>
              <Select value={effectivePanel} onValueChange={choosePanel}>
                <SelectTrigger id={`${uid}-panel`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {panels.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.name}
                    </SelectItem>
                  ))}
                  <SelectItem value={NONE}>Diğer (panelsiz)</SelectItem>
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor={`${uid}-date`}>Tarih</FieldLabel>
              <Input
                id={`${uid}-date`}
                type="date"
                max={localToday()}
                value={takenOn}
                onChange={(e) => setTakenOn(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor={`${uid}-lab`}>Laboratuvar</FieldLabel>
              <Input
                id={`${uid}-lab`}
                maxLength={120}
                placeholder="Klinik içi"
                value={lab}
                onChange={(e) => setLab(e.target.value)}
              />
            </Field>
            {!panel ? (
              <Field className="sm:col-span-2">
                <FieldLabel htmlFor={`${uid}-name`}>Tahlil adı</FieldLabel>
                <Input
                  id={`${uid}-name`}
                  maxLength={120}
                  placeholder="ör. T4, SDMA"
                  value={panelName}
                  onChange={(e) => setPanelName(e.target.value)}
                />
              </Field>
            ) : null}
            <Field className={panel ? "sm:col-span-3" : undefined}>
              <FieldLabel htmlFor={`${uid}-visit`}>Muayene</FieldLabel>
              <Select value={visit} onValueChange={setVisit}>
                <SelectTrigger id={`${uid}-visit`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Muayeneye bağlı değil</SelectItem>
                  {(visits.data ?? []).map((v) => (
                    <SelectItem key={v.id} value={v.id}>
                      {formatDate(v.visitedAt)} · {v.diagnosis ?? "Tanı girilmedi"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          <div className="grid gap-1">
            <div className="hidden grid-cols-[minmax(0,1fr)_6rem_5rem_9.5rem_2rem] gap-2 px-1 text-xs text-muted-foreground sm:grid">
              <span>Parametre</span>
              <span>Sonuç</span>
              <span>Birim</span>
              <span>Referans</span>
              <span />
            </div>
            {shownRows.map((r) => {
              const parsed = parseLabInput(r.input)
              const flag = labFlag({
                value: parsed.value,
                refLow: Number.isNaN(parseLimit(r.low)) ? null : parseLimit(r.low),
                refHigh: Number.isNaN(parseLimit(r.high)) ? null : parseLimit(r.high),
              })
              return (
                <div
                  key={r.key}
                  className="grid grid-cols-[minmax(0,1fr)_6rem_2rem] items-center gap-2 rounded-md px-1 py-0.5 sm:grid-cols-[minmax(0,1fr)_6rem_5rem_9.5rem_2rem]"
                >
                  {r.custom ? (
                    <Input
                      aria-label="Parametre adı"
                      maxLength={80}
                      placeholder="Parametre"
                      value={r.name}
                      onChange={(e) => set(r.key, { name: e.target.value })}
                      className="h-8"
                    />
                  ) : (
                    <span className="min-w-0 text-sm">
                      <span className="block truncate">{r.name}</span>
                      <span className="block truncate text-xs text-muted-foreground sm:hidden">
                        {[
                          r.code,
                          r.unit,
                          refText({ refLow: parseLimit(r.low), refHigh: parseLimit(r.high) }),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  )}
                  <div className="relative">
                    <Input
                      aria-label={`${r.name || "Parametre"} sonucu`}
                      inputMode="decimal"
                      maxLength={60}
                      value={r.input}
                      onChange={(e) => set(r.key, { input: e.target.value })}
                      className={cn(
                        "h-8 pr-6 tabular-nums",
                        flag && "border-destructive/60 text-destructive",
                      )}
                    />
                    {flag ? (
                      <span
                        className="absolute top-1/2 right-2 -translate-y-1/2 text-xs text-destructive"
                        aria-label={flag === "high" ? "Yüksek" : "Düşük"}
                      >
                        {flag === "high" ? "▲" : "▼"}
                      </span>
                    ) : null}
                  </div>
                  <Input
                    aria-label="Birim"
                    maxLength={20}
                    value={r.unit}
                    onChange={(e) => set(r.key, { unit: e.target.value })}
                    className="hidden h-8 sm:block"
                  />
                  <div className="hidden items-center gap-1 sm:flex">
                    <Input
                      aria-label="Referans alt sınır"
                      inputMode="decimal"
                      value={r.low}
                      aria-invalid={Number.isNaN(parseLimit(r.low))}
                      onChange={(e) => set(r.key, { low: e.target.value })}
                      className="h-8 px-2 tabular-nums"
                    />
                    <span className="text-muted-foreground">–</span>
                    <Input
                      aria-label="Referans üst sınır"
                      inputMode="decimal"
                      value={r.high}
                      aria-invalid={Number.isNaN(parseLimit(r.high))}
                      onChange={(e) => set(r.key, { high: e.target.value })}
                      className="h-8 px-2 tabular-nums"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8"
                    aria-label="Satırı kaldır"
                    onClick={() => setRows(shownRows.filter((x) => x.key !== r.key))}
                  >
                    <X />
                  </Button>
                </div>
              )
            })}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={shownRows.length >= 100}
                onClick={() => setRows([...shownRows, row({ custom: true })])}
              >
                <Plus /> Parametre ekle
              </Button>
              <span className="text-xs text-muted-foreground">
                Boş bırakılan satırlar kaydedilmez. Sayı olmayan sonuçlar (Negatif, +2) yazı olarak
                kalır.
              </span>
            </div>
          </div>

          <Field>
            <FieldLabel htmlFor={`${uid}-notes`}>Not</FieldLabel>
            <Textarea
              id={`${uid}-notes`}
              rows={2}
              maxLength={2000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </Field>
          {!editing && panel?.catalogId ? (
            <Field orientation="horizontal">
              <Checkbox
                id={`${uid}-charge`}
                checked={charge}
                onCheckedChange={(c) => setCharge(c === true)}
              />
              <div className="grid gap-0.5">
                <FieldLabel htmlFor={`${uid}-charge`}>Ücretlendir</FieldLabel>
                <FieldDescription>
                  {panel.price != null
                    ? `${panel.catalogName} · Hizmetlere ${formatMoney(panel.price)} olarak eklenir. Dış laboratuvar için kaldırın.`
                    : `${panel.catalogName} · fiyatı yok; ₺0 olarak eklenir.`}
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
