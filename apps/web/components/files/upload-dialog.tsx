"use client"

import type { PatientFileKind } from "@clinic/contracts"
import { CheckCircle2, CircleAlert, X } from "lucide-react"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { errorMessage } from "@/lib/errors"
import {
  fileProblem,
  formatBytes,
  guessKind,
  parseTeeth,
  uploadPatientFile,
  useRefreshFiles,
} from "@/lib/files"
import { cn } from "@/lib/utils"
import { KindSelect, TeethField } from "./file-fields"

type Pending = {
  key: string
  file: File
  kind: PatientFileKind
  title: string
  teeth: string
  problem: string | null
  state: "waiting" | "uploading" | "done" | "error"
  progress: number
  error?: string
}

const todayLocal = () => new Intl.DateTimeFormat("en-CA").format(new Date())

export const toPending = (files: File[]): Pending[] =>
  files.map((file, i) => ({
    key: `${Date.now()}-${i}`,
    file,
    kind: guessKind(file),
    title: file.name.replace(/\.[^.]+$/, ""),
    teeth: "",
    problem: fileProblem(file),
    state: "waiting",
    progress: 0,
  }))

/** Chosen or dropped files: type, title and teeth per file, one date for all. */
export function UploadDialog({
  patientId,
  initial,
  defaultTeeth,
  onClose,
}: {
  patientId: string
  initial: Pending[]
  /** Pre-filled when uploading from a selected tooth. */
  defaultTeeth?: number[]
  onClose: () => void
}) {
  const refresh = useRefreshFiles(patientId)
  const [items, setItems] = useState(() =>
    initial.map((p) => ({ ...p, teeth: defaultTeeth?.join(" ") ?? p.teeth })),
  )
  const [takenOn, setTakenOn] = useState(todayLocal)
  const [busy, setBusy] = useState(false)
  const set = (key: string, patch: Partial<Pending>) =>
    setItems((list) => list.map((p) => (p.key === key ? { ...p, ...patch } : p)))

  const ready = items.filter((p) => !p.problem && p.state !== "done")
  const invalid = ready.some((p) => p.teeth.trim() && !parseTeeth(p.teeth))
  const finished = items.length > 0 && items.every((p) => p.problem || p.state === "done")

  async function start() {
    setBusy(true)
    let ok = 0
    for (const p of ready) {
      set(p.key, { state: "uploading", progress: 0, error: undefined })
      try {
        await uploadPatientFile(
          patientId,
          p.file,
          {
            kind: p.kind,
            title: p.title.trim() || undefined,
            teeth: parseTeeth(p.teeth) ?? [],
            takenOn,
          },
          (progress) => set(p.key, { progress }),
        )
        set(p.key, { state: "done", progress: 1 })
        ok++
      } catch (e) {
        set(p.key, { state: "error", error: errorMessage(e) })
      }
    }
    setBusy(false)
    if (ok) {
      refresh()
      toast.success(ok === 1 ? "Dosya yüklendi" : `${ok} dosya yüklendi`)
    }
  }

  // Closes by itself when everything went up.
  const allDone = finished && !busy && items.every((p) => p.problem === null)
  useEffect(() => {
    if (allDone) onClose()
  }, [allDone, onClose])

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Dosya yükle</DialogTitle>
          <DialogDescription>
            Türü dosya adından tahmin edildi; gerekirse değiştirin.
          </DialogDescription>
        </DialogHeader>
        <Field className="max-w-48">
          <FieldLabel htmlFor="file-date">Çekim tarihi</FieldLabel>
          <Input
            id="file-date"
            type="date"
            value={takenOn}
            max={todayLocal()}
            onChange={(e) => setTakenOn(e.target.value)}
            disabled={busy}
          />
        </Field>
        <ul className="grid gap-3">
          {items.map((p) => (
            <li
              key={p.key}
              className={cn(
                "grid gap-3 rounded-lg border p-3",
                p.state === "error" && "border-destructive/50",
              )}
            >
              <div className="flex items-start gap-2">
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <span className="truncate text-sm font-medium">{p.file.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatBytes(p.file.size)}
                    {p.problem ? <span className="text-destructive"> · {p.problem}</span> : null}
                    {p.error ? <span className="text-destructive"> · {p.error}</span> : null}
                  </span>
                </div>
                {p.state === "done" ? (
                  <CheckCircle2 className="size-5 text-chart-2" aria-label="Yüklendi" />
                ) : p.state === "uploading" ? (
                  <Spinner />
                ) : p.state === "error" ? (
                  <CircleAlert className="size-5 text-destructive" aria-hidden />
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-7"
                    aria-label="Listeden çıkar"
                    disabled={busy}
                    onClick={() => setItems((l) => l.filter((x) => x.key !== p.key))}
                  >
                    <X />
                  </Button>
                )}
              </div>
              {p.state === "uploading" ? (
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-[width]"
                    style={{ width: `${Math.round(p.progress * 100)}%` }}
                  />
                </div>
              ) : null}
              {!p.problem && p.state !== "done" ? (
                <div className="grid gap-3 sm:grid-cols-[1fr_1fr_8rem]">
                  <Field>
                    <FieldLabel htmlFor={`kind-${p.key}`}>Tür</FieldLabel>
                    <KindSelect
                      id={`kind-${p.key}`}
                      value={p.kind}
                      onChange={(kind) => set(p.key, { kind })}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`title-${p.key}`}>Başlık</FieldLabel>
                    <Input
                      id={`title-${p.key}`}
                      maxLength={200}
                      value={p.title}
                      disabled={busy}
                      onChange={(e) => set(p.key, { title: e.target.value })}
                    />
                  </Field>
                  <TeethField
                    id={`teeth-${p.key}`}
                    value={p.teeth}
                    onChange={(teeth) => set(p.key, { teeth })}
                  />
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            {finished ? "Kapat" : "Vazgeç"}
          </Button>
          <Button onClick={start} disabled={busy || !ready.length || invalid}>
            {busy ? <Spinner /> : null}
            {ready.length > 1 ? `${ready.length} dosyayı yükle` : "Yükle"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export type { Pending }
