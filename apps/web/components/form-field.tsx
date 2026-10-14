"use client"

import type { FieldError as RhfError, UseFormRegisterReturn } from "react-hook-form"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"

/** Labelled input wired to react-hook-form, with Turkish error text. */
export function TextField({
  label,
  registration,
  error,
  description,
  ...input
}: Omit<React.ComponentProps<typeof Input>, "name"> & {
  label: string
  registration: UseFormRegisterReturn
  error?: RhfError
  description?: string
}) {
  const id = `f-${registration.name}`
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input id={id} aria-invalid={!!error} {...input} {...registration} />
      {description && !error ? <FieldDescription>{description}</FieldDescription> : null}
      <FieldError errors={[error]} />
    </Field>
  )
}

/** Empty inputs become undefined so optional zod fields validate. */
export const emptyToUndefined = { setValueAs: (v: unknown) => (v === "" ? undefined : v) }
