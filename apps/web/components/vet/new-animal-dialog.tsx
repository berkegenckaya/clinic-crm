"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import { animalSchema, type ClientKind } from "@clinic/contracts"
import { FormActions } from "@/components/form-field"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldError, FieldLabel, FieldSeparator } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import type { Patient } from "@/lib/types"
import { CLIENT_KIND_LABELS, ownerName } from "@/lib/vet"
import { AnimalFields, type AnimalIn, type AnimalValues } from "./animal-fields"
import { ClientPicker, type PickedClient } from "./client-picker"

type NewOwner = {
  kind: ClientKind
  firstName: string
  lastName: string
  phone: string
  kvkkConsent: boolean
}
const emptyOwner: NewOwner = {
  kind: "person",
  firstName: "",
  lastName: "",
  phone: "",
  kvkkConsent: false,
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">
      {children}
    </h3>
  )
}

/**
 * New veterinary patient (K-045): owner on top (search, or a new one), the
 * animal below, saved together. Opened from the owner card with the owner
 * already chosen.
 */
export function NewAnimalDialog({
  open,
  onOpenChange,
  owner: fixedOwner,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  owner?: PickedClient
  /** Default: open the new animal's card. */
  onCreated?: (p: Patient) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Yeni hasta</DialogTitle>
          <DialogDescription>
            Sahibi seçin ya da yeni sahip ekleyin; hayvanın adı ve türü yeter.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <NewAnimalForm
            fixedOwner={fixedOwner}
            onCancel={() => onOpenChange(false)}
            onCreated={onCreated}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

function NewAnimalForm({
  fixedOwner,
  onCancel,
  onCreated,
}: {
  fixedOwner?: PickedClient
  onCancel: () => void
  onCreated?: (p: Patient) => void
}) {
  const router = useRouter()
  const queryClient = useQueryClient()
  const [client, setClient] = useState<PickedClient | null>(fixedOwner ?? null)
  const [newOwner, setNewOwner] = useState<NewOwner | null>(null)
  const [ownerError, setOwnerError] = useState<string | null>(null)
  const form = useForm<AnimalIn, unknown, AnimalValues>({
    resolver: zodResolver(animalSchema),
    defaultValues: { neutered: false, alerts: [] },
  })

  const setOwner = (patch: Partial<NewOwner>) => {
    setNewOwner({ ...(newOwner ?? emptyOwner), ...patch })
    setOwnerError(null)
  }

  /** The owner part of the request, or an error to show. */
  function ownerBody(): Record<string, unknown> | string {
    if (!newOwner) return client ? { clientId: client.id } : "Sahip seçin ya da yeni sahip ekleyin."
    const first = newOwner.firstName.trim()
    const last = newOwner.lastName.trim()
    if (!first)
      return newOwner.kind === "organization" ? "Kurum adını yazın." : "Sahibin adını yazın."
    if (newOwner.kind === "person" && !last) return "Sahibin soyadını yazın."
    return {
      client: {
        kind: newOwner.kind,
        firstName: first,
        ...(newOwner.kind === "person" ? { lastName: last } : {}),
        ...(newOwner.phone.trim() ? { phone: newOwner.phone.trim() } : {}),
        kvkkConsent: newOwner.kvkkConsent,
      },
    }
  }

  const submit = form.handleSubmit(async (values) => {
    const owner = ownerBody()
    if (typeof owner === "string") return setOwnerError(owner)
    try {
      const p = await api.post<Patient>("/animals", { ...values, ...owner })
      queryClient.invalidateQueries({ queryKey: ["patients"] })
      queryClient.invalidateQueries({ queryKey: ["clients"] })
      toast.success(`${p.firstName} kaydedildi · Dosya #${p.fileNo}`)
      if (onCreated) onCreated(p)
      else router.push(`/patients/${p.id}`)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  })

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <section className="grid gap-3">
        <SectionTitle>Sahip</SectionTitle>
        {newOwner ? (
          <div className="grid gap-3 rounded-lg border bg-muted/30 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={newOwner.kind}
                onValueChange={(v) => v && setOwner({ kind: v as ClientKind })}
              >
                {Object.entries(CLIENT_KIND_LABELS).map(([v, l]) => (
                  <ToggleGroupItem key={v} value={v} className="px-3">
                    {l}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setNewOwner(null)
                  setOwnerError(null)
                }}
              >
                Kayıtlı sahip seç
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                aria-label={newOwner.kind === "organization" ? "Kurum adı" : "Ad"}
                placeholder={newOwner.kind === "organization" ? "Kurum adı" : "Ad"}
                value={newOwner.firstName}
                onChange={(e) => setOwner({ firstName: e.target.value })}
                autoFocus
              />
              {newOwner.kind === "person" ? (
                <Input
                  aria-label="Soyad"
                  placeholder="Soyad"
                  value={newOwner.lastName}
                  onChange={(e) => setOwner({ lastName: e.target.value })}
                />
              ) : null}
              <Input
                aria-label="Telefon"
                type="tel"
                inputMode="tel"
                placeholder="Telefon · 0532 123 45 67"
                value={newOwner.phone}
                onChange={(e) => setOwner({ phone: e.target.value })}
              />
            </div>
            <Field orientation="horizontal">
              <Checkbox
                id="f-owner-kvkk"
                checked={newOwner.kvkkConsent}
                onCheckedChange={(v) => setOwner({ kvkkConsent: v === true })}
              />
              <FieldLabel htmlFor="f-owner-kvkk" className="font-normal">
                KVKK aydınlatma metni okundu, açık rıza alındı
              </FieldLabel>
            </Field>
          </div>
        ) : fixedOwner ? (
          <p className="text-sm font-medium">{ownerName(fixedOwner)}</p>
        ) : (
          <ClientPicker
            value={client}
            invalid={!!ownerError}
            onChange={(c) => {
              setClient(c)
              setOwnerError(null)
            }}
            onCreate={(typed) => {
              const [first = "", ...rest] = typed.split(/\s+/)
              setOwner({ firstName: first, lastName: rest.join(" ") })
            }}
          />
        )}
        {ownerError ? <FieldError>{ownerError}</FieldError> : null}
      </section>

      <FieldSeparator />

      <section className="grid gap-3">
        <SectionTitle>Hayvan</SectionTitle>
        <AnimalFields form={form} compact />
      </section>

      <FormActions>
        <Button type="button" variant="outline" onClick={onCancel}>
          Vazgeç
        </Button>
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? <Spinner /> : null}
          Kaydet
        </Button>
      </FormActions>
    </form>
  )
}
