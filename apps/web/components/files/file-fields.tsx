"use client"

import type { PatientFileKind } from "@clinic/contracts"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { FILE_GROUPS, FILE_KIND_LABELS, parseTeeth } from "@/lib/files"

export function KindSelect({
  value,
  onChange,
  id,
}: {
  value: PatientFileKind
  onChange: (k: PatientFileKind) => void
  id?: string
}) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as PatientFileKind)}>
      <SelectTrigger id={id} className="w-full" aria-label="Tür">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {FILE_GROUPS.map((g) => (
          <SelectGroup key={g.id}>
            <SelectLabel>{g.label}</SelectLabel>
            {g.kinds.map((k) => (
              <SelectItem key={k} value={k}>
                {FILE_KIND_LABELS[k]}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Free text "16 26" with live validation; FDI numbers. */
export function TeethField({
  id,
  value,
  onChange,
}: {
  id: string
  value: string
  onChange: (v: string) => void
}) {
  const invalid = !!value.trim() && !parseTeeth(value)
  return (
    <Field data-invalid={invalid}>
      <FieldLabel htmlFor={id}>Dişler</FieldLabel>
      <Input
        id={id}
        inputMode="numeric"
        placeholder="Örn. 36 37"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={invalid}
      />
      <FieldDescription>
        {invalid ? "FDI numarası girin (11–48, süt dişi 51–85)." : "İsteğe bağlı, boşlukla ayırın."}
      </FieldDescription>
    </Field>
  )
}
