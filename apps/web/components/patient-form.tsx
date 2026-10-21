"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import type { z } from "zod"
import { patientSchema } from "@clinic/contracts"
import { emptyToUndefined, TextField } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldError, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { GENDER_LABELS, SOURCE_LABELS } from "@/lib/format"
import type { Patient } from "@/lib/types"

type In = z.input<typeof patientSchema>
export type PatientFormValues = z.output<typeof patientSchema>

const NONE = "__none"

/** Stored E.164 → the national format people type ("0532 123 45 67"). */
export function phoneForInput(e164: string | null): string | undefined {
  if (!e164) return undefined
  const m = /^\+90(\d{10})$/.exec(e164)
  return m ? `0${m[1]}` : e164
}

export function patientDefaults(p: Patient): In {
  return {
    firstName: p.firstName,
    lastName: p.lastName,
    phone: phoneForInput(p.phoneE164),
    email: p.email ?? undefined,
    birthDate: p.birthDate ?? undefined,
    gender: p.gender ?? undefined,
    address: p.address ?? undefined,
    source: p.source ?? undefined,
    referredBy: p.referredBy ?? undefined,
    notes: p.notes ?? undefined,
    kvkkConsent: !!p.kvkkConsentAt,
    marketingConsent: !!p.marketingConsentAt,
  }
}

/**
 * Create/edit form. `onSubmit` gets validated values plus the names of the
 * fields the user changed (edit sends only those, cleared ones as null).
 */
export function PatientForm({
  defaultValues,
  hasNationalId,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  defaultValues?: In
  hasNationalId?: boolean
  submitLabel: string
  onSubmit: (values: PatientFormValues, dirty: (keyof In)[]) => Promise<void>
  onCancel?: () => void
}) {
  const form = useForm<In, unknown, PatientFormValues>({
    resolver: zodResolver(patientSchema),
    defaultValues: defaultValues ?? { kvkkConsent: false, marketingConsent: false },
  })
  const { register, control, formState } = form
  // Reading dirtyFields during render subscribes to it; react-hook-form does not
  // track it otherwise and the edit would send nothing.
  const { errors, isSubmitting, dirtyFields } = formState

  const submit = form.handleSubmit((values) =>
    onSubmit(values, Object.keys(dirtyFields) as (keyof In)[]),
  )

  return (
    <form onSubmit={submit} noValidate className="grid gap-6">
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Ad"
          registration={register("firstName")}
          error={errors.firstName}
          autoComplete="off"
        />
        <TextField
          label="Soyad"
          registration={register("lastName")}
          error={errors.lastName}
          autoComplete="off"
        />
        <TextField
          label="Telefon"
          registration={register("phone", emptyToUndefined)}
          error={errors.phone}
          type="tel"
          inputMode="tel"
          placeholder="0532 123 45 67"
        />
        <TextField
          label="E-posta"
          registration={register("email", emptyToUndefined)}
          error={errors.email}
          type="email"
        />
        <TextField
          label="Doğum tarihi"
          registration={register("birthDate", emptyToUndefined)}
          error={errors.birthDate}
          type="date"
        />
        <Controller
          control={control}
          name="gender"
          render={({ field }) => (
            <Field>
              <FieldLabel htmlFor="f-gender">Cinsiyet</FieldLabel>
              <Select
                value={field.value ?? NONE}
                onValueChange={(v) => field.onChange(v === NONE ? undefined : v)}
              >
                <SelectTrigger id="f-gender" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Belirtilmedi</SelectItem>
                  {Object.entries(GENDER_LABELS).map(([v, l]) => (
                    <SelectItem key={v} value={v}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
        />
        <TextField
          label="TC kimlik no"
          registration={register("nationalId", emptyToUndefined)}
          error={errors.nationalId}
          inputMode="numeric"
          maxLength={11}
          autoComplete="off"
          placeholder={hasNationalId ? "Kayıtlı · değiştirmek için yazın" : undefined}
          description="Şifreli saklanır, ekranda gösterilmez."
        />
        <Controller
          control={control}
          name="source"
          render={({ field }) => (
            <Field>
              <FieldLabel htmlFor="f-source">Bizi nereden buldu?</FieldLabel>
              <Select
                value={field.value ?? NONE}
                onValueChange={(v) => field.onChange(v === NONE ? undefined : v)}
              >
                <SelectTrigger id="f-source" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Belirtilmedi</SelectItem>
                  {Object.entries(SOURCE_LABELS).map(([v, l]) => (
                    <SelectItem key={v} value={v}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
        />
        <TextField
          label="Yönlendiren"
          registration={register("referredBy", emptyToUndefined)}
          error={errors.referredBy}
        />
        <Field data-invalid={!!errors.address} className="sm:col-span-2">
          <FieldLabel htmlFor="f-address">Adres</FieldLabel>
          <Textarea id="f-address" rows={2} {...register("address", emptyToUndefined)} />
          <FieldError errors={[errors.address]} />
        </Field>
        <Field data-invalid={!!errors.notes} className="sm:col-span-2">
          <FieldLabel htmlFor="f-notes">Notlar</FieldLabel>
          <Textarea id="f-notes" rows={3} {...register("notes", emptyToUndefined)} />
          <FieldError errors={[errors.notes]} />
        </Field>
      </FieldGroup>

      <FieldSeparator />

      <FieldGroup className="gap-3">
        {(
          [
            ["kvkkConsent", "KVKK aydınlatma metni okundu, açık rıza alındı"],
            ["marketingConsent", "SMS / e-posta ile kampanya ve hatırlatma almayı kabul ediyor"],
          ] as const
        ).map(([name, label]) => (
          <Controller
            key={name}
            control={control}
            name={name}
            render={({ field }) => (
              <Field orientation="horizontal">
                <Checkbox
                  id={`f-${name}`}
                  checked={!!field.value}
                  onCheckedChange={(v) => field.onChange(v === true)}
                />
                <FieldLabel htmlFor={`f-${name}`} className="font-normal">
                  {label}
                </FieldLabel>
              </Field>
            )}
          />
        ))}
      </FieldGroup>

      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="outline" onClick={onCancel}>
            Vazgeç
          </Button>
        ) : null}
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? <Spinner /> : null}
          {submitLabel}
        </Button>
      </div>
    </form>
  )
}
