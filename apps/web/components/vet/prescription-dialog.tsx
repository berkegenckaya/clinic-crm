"use client"

import type { Prescription, PrescriptionLine } from "@clinic/contracts"
import { Plus, X } from "lucide-react"
import { useId, useState } from "react"
import { Button } from "@/components/ui/button"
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
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { useCan } from "@/hooks/use-me"
import { useInventory } from "@/lib/inventory"
import { localToday } from "@/lib/vet"

export type PrescriptionBody = {
  visitId?: string
  issuedOn: string
  items: PrescriptionLine[]
  notes: string | null
}

type Draft = {
  key: number
  name: string
  dose: string
  frequency: string
  duration: string
  instructions: string
}

const FREQUENCIES = [
  "Günde 1",
  "Günde 2",
  "Günde 3",
  "8 saatte bir",
  "12 saatte bir",
  "Haftada 1",
  "Gerektiğinde",
]
const DURATIONS = ["3 gün", "5 gün", "7 gün", "10 gün", "14 gün", "1 ay", "Sürekli"]

let seq = 0
const draft = (l?: PrescriptionLine): Draft => ({
  key: ++seq,
  name: l?.name ?? "",
  dose: l?.dose ?? "",
  frequency: l?.frequency ?? "",
  duration: l?.duration ?? "",
  instructions: l?.instructions ?? "",
})

/**
 * "Reçete yaz" (V3a, K-051): medicines are typed or picked from stock by
 * name; a prescription is not taken out of stock (the owner fills it).
 */
export function PrescriptionDialog({
  editing,
  visitId,
  onClose,
  onSave,
}: {
  editing?: Prescription
  /** Written during this examination. */
  visitId?: string
  onClose: () => void
  onSave: (body: PrescriptionBody) => Promise<boolean>
}) {
  const uid = useId()
  const canStock = useCan("inventory.read")
  const stock = useInventory()
  const medicines = canStock
    ? (stock.data ?? []).filter(
        (i) => i.isActive && (i.category === "medicine" || i.category === "vaccine"),
      )
    : []
  const [issuedOn, setIssuedOn] = useState(editing?.issuedOn ?? localToday())
  const [lines, setLines] = useState<Draft[]>(() =>
    editing ? editing.items.map(draft) : [draft()],
  )
  const [notes, setNotes] = useState(editing?.notes ?? "")
  const [busy, setBusy] = useState(false)

  const set = (key: number, patch: Partial<Draft>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const filled = lines.filter((l) => l.name.trim())
  const invalid = !filled.length || !issuedOn || issuedOn > localToday()

  async function submit() {
    if (invalid) return
    setBusy(true)
    const ok = await onSave({
      ...(visitId ? { visitId } : {}),
      issuedOn,
      items: filled.map((l) => {
        const name = l.name.trim()
        return {
          name,
          inventoryItemId: medicines.find((i) => i.name === name)?.id ?? null,
          dose: l.dose.trim() || null,
          frequency: l.frequency.trim() || null,
          duration: l.duration.trim() || null,
          instructions: l.instructions.trim() || null,
        }
      }),
      notes: notes.trim() || null,
    })
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Reçeteyi düzenle" : "Reçete yaz"}</DialogTitle>
          <DialogDescription>
            İlaç adını yazın ya da stoktaki ürünlerden seçin. Reçete stoktan düşmez; klinikte
            verilen ilaç için “Uygulama yap”ı kullanın.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Field className="sm:max-w-48">
            <FieldLabel htmlFor={`${uid}-date`}>Tarih</FieldLabel>
            <Input
              id={`${uid}-date`}
              type="date"
              max={localToday()}
              value={issuedOn}
              onChange={(e) => setIssuedOn(e.target.value)}
            />
          </Field>
          <div className="grid gap-3">
            {lines.map((l, i) => (
              <div key={l.key} className="grid gap-3 rounded-md border p-3">
                <div className="flex items-end gap-2">
                  <Field className="flex-1">
                    <FieldLabel htmlFor={`${uid}-${l.key}-name`}>{i + 1}. ilaç</FieldLabel>
                    <Input
                      id={`${uid}-${l.key}-name`}
                      list={`${uid}-medicines`}
                      autoComplete="off"
                      maxLength={120}
                      placeholder="ör. Otomax damla"
                      value={l.name}
                      onChange={(e) => set(l.key, { name: e.target.value })}
                    />
                  </Field>
                  {lines.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="İlacı kaldır"
                      onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}
                    >
                      <X />
                    </Button>
                  ) : null}
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <Field>
                    <FieldLabel htmlFor={`${uid}-${l.key}-dose`}>Doz</FieldLabel>
                    <Input
                      id={`${uid}-${l.key}-dose`}
                      maxLength={60}
                      placeholder="3 damla"
                      value={l.dose}
                      onChange={(e) => set(l.key, { dose: e.target.value })}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`${uid}-${l.key}-freq`}>Sıklık</FieldLabel>
                    <Input
                      id={`${uid}-${l.key}-freq`}
                      list={`${uid}-frequencies`}
                      autoComplete="off"
                      maxLength={60}
                      value={l.frequency}
                      onChange={(e) => set(l.key, { frequency: e.target.value })}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor={`${uid}-${l.key}-dur`}>Süre</FieldLabel>
                    <Input
                      id={`${uid}-${l.key}-dur`}
                      list={`${uid}-durations`}
                      autoComplete="off"
                      maxLength={60}
                      value={l.duration}
                      onChange={(e) => set(l.key, { duration: e.target.value })}
                    />
                  </Field>
                </div>
                <Field>
                  <FieldLabel htmlFor={`${uid}-${l.key}-use`}>Kullanım notu</FieldLabel>
                  <Input
                    id={`${uid}-${l.key}-use`}
                    maxLength={300}
                    placeholder="ör. Sağ kulağa, tok karnına"
                    value={l.instructions}
                    onChange={(e) => set(l.key, { instructions: e.target.value })}
                  />
                </Field>
              </div>
            ))}
            {lines.length < 30 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="justify-self-start"
                onClick={() => setLines((ls) => [...ls, draft()])}
              >
                <Plus /> İlaç ekle
              </Button>
            ) : null}
          </div>
          <Field>
            <FieldLabel htmlFor={`${uid}-notes`}>Not</FieldLabel>
            <Textarea
              id={`${uid}-notes`}
              rows={2}
              maxLength={1000}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
            <FieldDescription>Reçetenin altına yazılır (ör. kontrol tarihi).</FieldDescription>
          </Field>
          <datalist id={`${uid}-medicines`}>
            {medicines.map((m) => (
              <option key={m.id} value={m.name} />
            ))}
          </datalist>
          <datalist id={`${uid}-frequencies`}>
            {FREQUENCIES.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
          <datalist id={`${uid}-durations`}>
            {DURATIONS.map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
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
