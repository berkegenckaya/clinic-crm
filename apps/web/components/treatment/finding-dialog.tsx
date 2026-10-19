"use client"

import { TOOTH_FINDING_KINDS, TOOTH_SURFACES, type ToothSurface } from "@clinic/contracts"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { FINDING_LABELS, SURFACE_FINDINGS, type Finding } from "@/lib/clinical"

const SURFACE_NAMES: Record<ToothSurface, string> = {
  M: "Mezial",
  O: "Okluzal / insizal",
  D: "Distal",
  B: "Bukkal / labial",
  L: "Lingual / palatinal",
}

export type FindingChange = {
  kind: Finding["kind"]
  surfaces: ToothSurface[]
  notes: string | null
}

/** Edits one finding: kind, surfaces and a note (instead of delete + add again). */
export function FindingDialog({
  finding,
  onClose,
  onSave,
  onDelete,
}: {
  finding: Finding | null
  onClose: () => void
  onSave: (f: Finding, change: FindingChange) => Promise<boolean>
  onDelete: (f: Finding) => void
}) {
  return (
    <Dialog open={!!finding} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{finding ? `${finding.tooth} numaralı diş` : "Bulgu"}</DialogTitle>
          <DialogDescription>Bulguyu düzeltin ya da not ekleyin.</DialogDescription>
        </DialogHeader>
        {finding ? (
          <FindingForm key={finding.id} finding={finding} onSave={onSave} onDelete={onDelete} />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function FindingForm({
  finding,
  onSave,
  onDelete,
}: {
  finding: Finding
  onSave: (f: Finding, change: FindingChange) => Promise<boolean>
  onDelete: (f: Finding) => void
}) {
  const [kind, setKind] = useState(finding.kind)
  const [surfaces, setSurfaces] = useState<string[]>(finding.surfaces)
  const [notes, setNotes] = useState(finding.notes ?? "")
  const [busy, setBusy] = useState(false)
  const withSurfaces = SURFACE_FINDINGS.has(kind)

  return (
    <form
      className="grid gap-5"
      onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        await onSave(finding, {
          kind,
          // Order as on the chart (M O D B L), not by click order.
          surfaces: withSurfaces ? TOOTH_SURFACES.filter((s) => surfaces.includes(s)) : [],
          notes: notes.trim() || null,
        })
        setBusy(false)
      }}
    >
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="f-kind">Bulgu</FieldLabel>
          <Select value={kind} onValueChange={(v) => setKind(v as Finding["kind"])}>
            <SelectTrigger id="f-kind" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TOOTH_FINDING_KINDS.map((k) => (
                <SelectItem key={k} value={k}>
                  {FINDING_LABELS[k]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {withSurfaces ? (
          <Field>
            <FieldLabel>Yüzeyler</FieldLabel>
            <ToggleGroup
              type="multiple"
              variant="outline"
              value={surfaces}
              onValueChange={setSurfaces}
              className="justify-start"
            >
              {TOOTH_SURFACES.map((s) => (
                <ToggleGroupItem key={s} value={s} title={SURFACE_NAMES[s]} className="w-10">
                  {s}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <FieldDescription>Boş bırakılırsa bütün diş için geçerlidir.</FieldDescription>
          </Field>
        ) : null}
        <Field>
          <FieldLabel htmlFor="f-notes">Not</FieldLabel>
          <Textarea
            id="f-notes"
            rows={2}
            value={notes}
            maxLength={1000}
            onChange={(e) => setNotes(e.target.value)}
          />
        </Field>
      </FieldGroup>
      <DialogFooter className="sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          className="text-destructive hover:text-destructive"
          onClick={() => onDelete(finding)}
        >
          Bulguyu sil
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? <Spinner /> : null}
          Kaydet
        </Button>
      </DialogFooter>
    </form>
  )
}
