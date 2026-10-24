"use client"

import { ChevronDown } from "lucide-react"
import { useState } from "react"
import type { FieldError as RhfError, UseFormRegisterReturn } from "react-hook-form"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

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

/**
 * Optional fields behind a "Diğer bilgiler" toggle, so a new record needs only
 * the essentials (K-053). Stays mounted while closed; opens itself when a field
 * inside has an error.
 */
export function MoreFields({
  hint,
  invalid,
  children,
}: {
  /** What is inside, e.g. "e-posta, doğum tarihi, adres…". */
  hint: string
  invalid?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const shown = open || !!invalid
  return (
    <div className="grid gap-4">
      <button
        type="button"
        aria-expanded={shown}
        onClick={() => setOpen(!shown)}
        className="flex items-center gap-2 justify-self-start whitespace-nowrap rounded-md text-sm font-medium text-primary hover:underline"
      >
        <ChevronDown className={cn("size-4 transition-transform", shown && "rotate-180")} />
        Diğer bilgiler
        {shown ? null : (
          <span className="hidden font-normal text-muted-foreground sm:inline">· {hint}</span>
        )}
      </button>
      <div hidden={!shown}>{children}</div>
    </div>
  )
}

/**
 * Form buttons pinned to the bottom of a scrolling dialog or sheet, so Save is
 * always in reach (K-053). Bleeds into the container's 1rem padding.
 */
export function FormActions({
  className,
  children,
}: {
  className?: string
  children: React.ReactNode
}) {
  return (
    <div
      className={cn(
        "sticky bottom-0 z-10 -mx-4 -mb-4 flex justify-end gap-2 border-t bg-popover px-4 py-3",
        className,
      )}
    >
      {children}
    </div>
  )
}
