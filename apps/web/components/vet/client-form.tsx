"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm, useWatch } from "react-hook-form"
import type { z } from "zod"
import { clientSchema } from "@clinic/contracts"
import { emptyToUndefined, TextField } from "@/components/form-field"
import { phoneForInput } from "@/components/patient-form"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldError, FieldGroup, FieldLabel, FieldSeparator } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import type { Client } from "@/lib/types"
import { CLIENT_KIND_LABELS } from "@/lib/vet"

type In = z.input<typeof clientSchema>
export type ClientFormValues = z.output<typeof clientSchema>

export function clientDefaults(c: Client): In {
  return {
    kind: c.kind,
    firstName: c.firstName,
    lastName: c.lastName ?? undefined,
    phone: phoneForInput(c.phoneE164),
    email: c.email ?? undefined,
    address: c.address ?? undefined,
    notes: c.notes ?? undefined,
    kvkkConsent: !!c.kvkkConsentAt,
    marketingConsent: !!c.marketingConsentAt,
  }
}

/** Owner create/edit (K-045): a person, or an organisation such as a shelter. */
export function ClientForm({
  defaultValues,
  hasNationalId,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  defaultValues?: In
  hasNationalId?: boolean
  submitLabel: string
  onSubmit: (values: ClientFormValues, dirty: (keyof In)[]) => Promise<void>
  onCancel?: () => void
}) {
  const form = useForm<In, unknown, ClientFormValues>({
    resolver: zodResolver(clientSchema),
    defaultValues: defaultValues ?? { kind: "person", kvkkConsent: false, marketingConsent: false },
  })
  const { register, control, formState } = form
  // Reading dirtyFields during render subscribes to it (see PatientForm).
  const { errors, isSubmitting, dirtyFields } = formState
  const organization = useWatch({ control, name: "kind" }) === "organization"

  const submit = form.handleSubmit((values) =>
    onSubmit(values, Object.keys(dirtyFields) as (keyof In)[]),
  )

  return (
    <form onSubmit={submit} noValidate className="grid gap-6">
      <FieldGroup className="grid gap-4 sm:grid-cols-2">
        <Controller
          control={control}
          name="kind"
          render={({ field }) => (
            <Field className="sm:col-span-2">
              <FieldLabel>Sahip türü</FieldLabel>
              <ToggleGroup
                type="single"
                variant="outline"
                className="w-full sm:w-72"
                value={field.value ?? "person"}
                onValueChange={(v) => v && field.onChange(v)}
              >
                {Object.entries(CLIENT_KIND_LABELS).map(([v, l]) => (
                  <ToggleGroupItem key={v} value={v} className="flex-1">
                    {l}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Field>
          )}
        />
        <TextField
          label={organization ? "Kurum adı" : "Ad"}
          registration={register("firstName")}
          error={errors.firstName}
          autoComplete="off"
          placeholder={organization ? "Ör. Kadıköy Belediyesi Barınağı" : undefined}
        />
        {organization ? null : (
          <TextField
            label="Soyad"
            registration={register("lastName", emptyToUndefined)}
            error={errors.lastName}
            autoComplete="off"
          />
        )}
        <TextField
          label="Telefon"
          registration={register("phone", emptyToUndefined)}
          error={errors.phone}
          type="tel"
          inputMode="tel"
          placeholder="0532 123 45 67"
          description="Hatırlatmalar bu numaraya gider."
        />
        <TextField
          label="E-posta"
          registration={register("email", emptyToUndefined)}
          error={errors.email}
          type="email"
        />
        {organization ? null : (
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
        )}
        <Field data-invalid={!!errors.address} className="sm:col-span-2">
          <FieldLabel htmlFor="f-address">Adres</FieldLabel>
          <Textarea id="f-address" rows={2} {...register("address", emptyToUndefined)} />
          <FieldError errors={[errors.address]} />
        </Field>
        <Field data-invalid={!!errors.notes} className="sm:col-span-2">
          <FieldLabel htmlFor="f-notes">Notlar</FieldLabel>
          <Textarea id="f-notes" rows={2} {...register("notes", emptyToUndefined)} />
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
