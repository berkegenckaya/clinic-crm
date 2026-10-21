"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ChevronsUpDown, UserPlus } from "lucide-react"
import dynamic from "next/dynamic"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Spinner } from "@/components/ui/spinner"
import { useCan } from "@/hooks/use-me"
import { api, qs } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatPhone } from "@/lib/format"
import type { Page, Patient, PatientListItem } from "@/lib/types"
import { cn } from "@/lib/utils"
import { ownerName, SPECIES_LABELS } from "@/lib/vet"
import { useVertical } from "@/components/vertical-provider"

export type PickedPatient = Pick<
  PatientListItem,
  "id" | "fileNo" | "firstName" | "lastName" | "phoneE164" | "animal" | "owner"
>

// The vet form (owner + animal, K-045) loads only in vet clinics.
const NewAnimalDialog = dynamic(() =>
  import("@/components/vet/new-animal-dialog").then((m) => m.NewAnimalDialog),
)

/** Vet: "Pamuk (Kedi) — Ahmet Yılmaz"; dental: "Ayşe Yılmaz". */
function patientLabel(p: PickedPatient, vet: boolean) {
  if (!vet) return `${p.firstName} ${p.lastName}`
  const species = p.animal ? ` (${SPECIES_LABELS[p.animal.species]})` : ""
  return `${p.firstName}${species}${p.owner ? ` — ${ownerName(p.owner)}` : ""}`
}

/** Searchable patient select; can register a new patient (name + phone) inline. */
export function PatientPicker({
  value,
  onChange,
  id,
  invalid,
}: {
  value: PickedPatient | null
  onChange: (p: PickedPatient) => void
  id?: string
  invalid?: boolean
}) {
  const queryClient = useQueryClient()
  const canCreate = useCan("patients.write")
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState("")
  const [search, setSearch] = useState("")
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState({ firstName: "", lastName: "", phone: "" })
  const [busy, setBusy] = useState(false)
  const vet = useVertical() === "vet"
  const [animalDialog, setAnimalDialog] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setSearch(q.trim()), 250)
    return () => clearTimeout(t)
  }, [q])

  const results = useQuery({
    queryKey: ["patients", "list", search, 20],
    queryFn: () => api.get<Page<PatientListItem>>(`/patients${qs({ q: search, limit: 20 })}`),
    enabled: open,
  })

  const pick = (p: PickedPatient) => {
    onChange(p)
    setOpen(false)
    setCreating(false)
  }

  const startCreate = () => {
    if (vet) {
      setOpen(false)
      return setAnimalDialog(true)
    }
    const [first = "", ...rest] = q.trim().split(/\s+/)
    setDraft({ firstName: first, lastName: rest.join(" "), phone: "" })
    setCreating(true)
  }

  const create = async () => {
    setBusy(true)
    try {
      const p = await api.post<Patient>("/patients", {
        firstName: draft.firstName.trim(),
        lastName: draft.lastName.trim(),
        phone: draft.phone.trim() || undefined,
      })
      queryClient.invalidateQueries({ queryKey: ["patients"] })
      toast.success(`${p.firstName} ${p.lastName} kaydedildi · Dosya #${p.fileNo}`)
      pick(p)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {vet ? (
        <NewAnimalDialog
          open={animalDialog}
          onOpenChange={setAnimalDialog}
          onCreated={(p) => {
            setAnimalDialog(false)
            pick(p)
          }}
        />
      ) : null}
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o)
          if (!o) setCreating(false)
        }}
      >
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-invalid={invalid}
            className={cn("w-full justify-between font-normal", !value && "text-muted-foreground")}
          >
            <span className="truncate">
              {value ? `${patientLabel(value, vet)} · #${value.fileNo}` : "Hasta seçin…"}
            </span>
            <ChevronsUpDown className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) min-w-72 p-0" align="start">
          {creating ? (
            <form
              className="grid gap-2 p-3"
              onSubmit={(e) => {
                e.preventDefault()
                if (draft.firstName.trim() && draft.lastName.trim()) void create()
              }}
            >
              <p className="text-sm font-medium">Yeni hasta</p>
              <div className="grid grid-cols-2 gap-2">
                <Input
                  autoFocus
                  placeholder="Ad"
                  value={draft.firstName}
                  onChange={(e) => setDraft({ ...draft, firstName: e.target.value })}
                />
                <Input
                  placeholder="Soyad"
                  value={draft.lastName}
                  onChange={(e) => setDraft({ ...draft, lastName: e.target.value })}
                />
              </div>
              <Input
                type="tel"
                placeholder="Telefon (isteğe bağlı)"
                value={draft.phone}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
              />
              <div className="flex justify-end gap-2 pt-1">
                <Button type="button" variant="ghost" size="sm" onClick={() => setCreating(false)}>
                  Geri
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={busy || !draft.firstName.trim() || !draft.lastName.trim()}
                >
                  {busy ? <Spinner /> : null}
                  Kaydet ve seç
                </Button>
              </div>
            </form>
          ) : (
            <Command shouldFilter={false}>
              <CommandInput
                placeholder={vet ? "Hayvan, sahip veya telefon…" : "Ad, soyad veya telefon…"}
                value={q}
                onValueChange={setQ}
              />
              <CommandList>
                {results.isFetching && !results.data ? (
                  <div className="flex justify-center py-6">
                    <Spinner className="text-muted-foreground" />
                  </div>
                ) : results.data?.items.length === 0 ? (
                  <p className="py-5 text-center text-sm text-muted-foreground">
                    Hasta bulunamadı.
                  </p>
                ) : null}
                {results.data?.items.length ? (
                  <CommandGroup>
                    {results.data.items.map((p) => (
                      <CommandItem key={p.id} value={p.id} onSelect={() => pick(p)}>
                        <div className="grid flex-1">
                          <span>{patientLabel(p, vet)}</span>
                          <span className="text-xs text-muted-foreground">
                            #{p.fileNo} · {formatPhone(p.phoneE164)}
                          </span>
                        </div>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                ) : null}
                {canCreate ? (
                  <>
                    <CommandSeparator />
                    <CommandGroup forceMount>
                      <CommandItem value="__create" onSelect={startCreate} forceMount>
                        <UserPlus />
                        {q.trim() && !vet
                          ? `“${q.trim()}” adıyla yeni hasta`
                          : "Yeni hasta oluştur"}
                      </CommandItem>
                    </CommandGroup>
                  </>
                ) : null}
              </CommandList>
            </Command>
          )}
        </PopoverContent>
      </Popover>
    </>
  )
}
