"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { animalSchema } from "@clinic/contracts"
import { FormActions } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldLabel, FieldSeparator } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import type { AnimalInfo, Patient } from "@/lib/types"
import { AnimalFields, type AnimalIn, type AnimalValues } from "./animal-fields"
import { ClientPicker, type PickedClient } from "./client-picker"

/** Only what changed, cleared optional fields as null (PATCH /patients/:id/animal). */
export type AnimalChange = Record<string, unknown>

function defaults(p: Patient, a: AnimalInfo): AnimalIn {
  const profile = a.profile
  return {
    name: p.firstName,
    species: profile?.species as AnimalIn["species"],
    breed: profile?.breed ?? undefined,
    color: profile?.color ?? undefined,
    gender: p.gender === "female" || p.gender === "male" ? p.gender : undefined,
    neutered: profile?.neutered ?? false,
    birthDate: p.birthDate ?? undefined,
    microchipNo: profile?.microchipNo ?? undefined,
    alerts: profile?.alerts ?? [],
    notes: p.notes ?? undefined,
  }
}

/** Edit sheet of an animal: its details, owner and "died" mark (K-045). */
export function AnimalEditForm({
  patient,
  animal,
  onSubmit,
  onCancel,
}: {
  patient: Patient
  animal: AnimalInfo
  onSubmit: (change: AnimalChange) => Promise<void>
  onCancel: () => void
}) {
  const form = useForm<AnimalIn, unknown, AnimalValues>({
    resolver: zodResolver(animalSchema),
    defaultValues: defaults(patient, animal),
  })
  // Reading dirtyFields during render subscribes to it (see PatientForm).
  const { isSubmitting, dirtyFields } = form.formState
  const [owner, setOwner] = useState<PickedClient | null>(animal.owner)
  const [deceased, setDeceased] = useState(!!animal.profile?.deceasedAt)

  const submit = form.handleSubmit(async (values) => {
    const change: AnimalChange = {}
    for (const k of Object.keys(dirtyFields) as (keyof AnimalValues)[])
      change[k] = values[k] ?? null
    // A new profile needs its species even when the field was not touched.
    if (!animal.profile) change.species = values.species
    if (owner && owner.id !== animal.owner?.id) change.clientId = owner.id
    if (deceased !== !!animal.profile?.deceasedAt) change.deceased = deceased
    await onSubmit(change)
  })

  return (
    <form onSubmit={submit} noValidate className="grid gap-6">
      <Field>
        <FieldLabel htmlFor="f-owner">Sahibi</FieldLabel>
        <ClientPicker id="f-owner" value={owner} onChange={setOwner} />
        <FieldDescription>
          Sahiplendirmede yeni sahibi seçin; soyadı ve telefonu hayvana geçer.
        </FieldDescription>
      </Field>
      <FieldSeparator />
      <AnimalFields form={form} />
      <FieldSeparator />
      <Field orientation="horizontal">
        <Checkbox
          id="f-deceased"
          checked={deceased}
          onCheckedChange={(v) => setDeceased(v === true)}
        />
        <FieldLabel htmlFor="f-deceased" className="font-normal">
          Vefat etti
        </FieldLabel>
      </Field>
      <FormActions>
        <Button type="button" variant="outline" onClick={onCancel}>
          Vazgeç
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Spinner /> : null}
          Kaydet
        </Button>
      </FormActions>
    </form>
  )
}
