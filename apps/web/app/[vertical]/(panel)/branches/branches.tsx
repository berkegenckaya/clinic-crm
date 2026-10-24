"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  Armchair,
  Building2,
  DoorOpen,
  MapPin,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
} from "lucide-react"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import { z } from "zod"
import { branchSchema } from "@clinic/contracts"
import { emptyToUndefined, TextField } from "@/components/form-field"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { useUnitTerm, useVertical } from "@/components/vertical-provider"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatPhone } from "@/lib/format"
import type { Branch, Unit } from "@/lib/types"

const branchForm = branchSchema.pick({ name: true, phone: true, address: true })
const unitForm = z.object({ name: z.string().trim().min(1, "Ad gerekli").max(120) })

type BranchDialogState = { mode: "create" } | { mode: "edit"; branch: Branch } | null
type UnitDialogState = { mode: "create"; branchId: string } | { mode: "edit"; unit: Unit } | null

function BranchDialog({ state, onClose }: { state: BranchDialogState; onClose: () => void }) {
  const queryClient = useQueryClient()
  const editing = state?.mode === "edit" ? state.branch : null
  const form = useForm<z.input<typeof branchForm>, unknown, z.output<typeof branchForm>>({
    resolver: zodResolver(branchForm),
    values: {
      name: editing?.name ?? "",
      phone: editing?.phoneE164 ?? undefined,
      address: editing?.address ?? undefined,
    },
  })
  const { errors, isSubmitting } = form.formState

  const submit = form.handleSubmit(async (v) => {
    try {
      if (editing) await api.patch(`/branches/${editing.id}`, v)
      else await api.post("/branches", v)
      await queryClient.invalidateQueries({ queryKey: ["branches"] })
      toast.success(editing ? "Şube güncellendi" : "Şube eklendi")
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  })

  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{editing ? "Şubeyi düzenle" : "Yeni şube"}</DialogTitle>
          <DialogDescription>Randevu ve hasta kayıtları şubeye göre ayrılır.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-5">
          <FieldGroup>
            <TextField label="Şube adı" registration={form.register("name")} error={errors.name} />
            <TextField
              label="Telefon"
              type="tel"
              placeholder="0212 123 45 67"
              registration={form.register("phone", emptyToUndefined)}
              error={errors.phone}
            />
            <Field data-invalid={!!errors.address}>
              <FieldLabel htmlFor="br-address">Adres</FieldLabel>
              <Textarea id="br-address" rows={2} {...form.register("address", emptyToUndefined)} />
              <FieldError errors={[errors.address]} />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? <Spinner /> : null}
              Kaydet
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function UnitDialog({ state, onClose }: { state: UnitDialogState; onClose: () => void }) {
  const queryClient = useQueryClient()
  const vet = useVertical() === "vet"
  const term = useUnitTerm()
  const editing = state?.mode === "edit" ? state.unit : null
  const form = useForm<z.input<typeof unitForm>, unknown, z.output<typeof unitForm>>({
    resolver: zodResolver(unitForm),
    values: { name: editing?.name ?? "" },
  })

  const submit = form.handleSubmit(async (v) => {
    try {
      if (editing) await api.patch(`/units/${editing.id}`, v)
      else if (state?.mode === "create")
        await api.post("/units", { branchId: state.branchId, name: v.name })
      await queryClient.invalidateQueries({ queryKey: ["units"] })
      toast.success(`${term.one} ${editing ? "güncellendi" : "eklendi"}`)
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  })

  return (
    <Dialog open={!!state} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>
            {editing ? (vet ? "Odayı düzenle" : "Üniti düzenle") : `Yeni ${term.lower}`}
          </DialogTitle>
          <DialogDescription>
            {vet
              ? "Her muayene odası randevu takviminde bir sütundur."
              : "Ünit, randevu takviminde bir sütundur (koltuk / oda)."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-5">
          <TextField
            label={`${term.one} adı`}
            placeholder={vet ? "Muayene 1" : "Ünit 1"}
            registration={form.register("name")}
            error={form.formState.errors.name}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? <Spinner /> : null}
              Kaydet
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function Branches() {
  const queryClient = useQueryClient()
  const vet = useVertical() === "vet"
  const term = useUnitTerm()
  const canManage = useCan("branches.manage")
  const [branchDialog, setBranchDialog] = useState<BranchDialogState>(null)
  const [unitDialog, setUnitDialog] = useState<UnitDialogState>(null)

  const branches = useQuery({
    queryKey: ["branches"],
    queryFn: () => api.get<Branch[]>("/branches"),
  })
  const units = useQuery({ queryKey: ["units"], queryFn: () => api.get<Unit[]>("/units") })

  const toggle = useMutation({
    mutationFn: ({
      kind,
      id,
      isActive,
    }: {
      kind: "branches" | "units"
      id: string
      isActive: boolean
    }) => api.patch(`/${kind}/${id}`, { isActive }),
    onSuccess: (_, v) => queryClient.invalidateQueries({ queryKey: [v.kind] }),
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <>
      <PageHeader
        title={`Şubeler ve ${term.manyLower}`}
        description={
          vet
            ? "Kliniğinizin şubeleri ve her şubedeki muayene odaları."
            : "Kliniğinizin şubeleri ve her şubedeki tedavi üniteleri."
        }
        actions={
          canManage ? (
            <Button onClick={() => setBranchDialog({ mode: "create" })}>
              <Plus /> Yeni şube
            </Button>
          ) : null
        }
      />

      <div className="grid gap-4 lg:grid-cols-2">
        {branches.isPending
          ? Array.from({ length: 2 }, (_, i) => <Skeleton key={i} className="h-56" />)
          : branches.data?.map((b) => {
              const branchUnits = units.data?.filter((u) => u.branchId === b.id) ?? []
              return (
                <Card key={b.id} className={b.isActive ? undefined : "opacity-70"}>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Building2 className="size-4 text-primary" />
                      {b.name}
                      {!b.isActive ? <Badge variant="outline">Pasif</Badge> : null}
                    </CardTitle>
                    <CardDescription className="grid gap-1 pt-1">
                      <span className="flex items-center gap-1.5">
                        <Phone className="size-3.5" /> {formatPhone(b.phoneE164)}
                      </span>
                      <span className="flex items-start gap-1.5">
                        <MapPin className="mt-0.5 size-3.5 shrink-0" />{" "}
                        {b.address || "Adres girilmedi"}
                      </span>
                    </CardDescription>
                    {canManage ? (
                      <CardAction>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label="Şube işlemleri">
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onSelect={() => setBranchDialog({ mode: "edit", branch: b })}
                            >
                              <Pencil /> Düzenle
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              variant={b.isActive ? "destructive" : "default"}
                              onSelect={() =>
                                toggle.mutate({ kind: "branches", id: b.id, isActive: !b.isActive })
                              }
                            >
                              {b.isActive ? "Pasif yap" : "Aktif yap"}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </CardAction>
                    ) : null}
                  </CardHeader>
                  <CardContent className="grid gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium">{term.many}</span>
                      {canManage && b.isActive ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setUnitDialog({ mode: "create", branchId: b.id })}
                        >
                          <Plus /> {term.one} ekle
                        </Button>
                      ) : null}
                    </div>
                    {branchUnits.length === 0 ? (
                      <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
                        Henüz {term.lower} yok. Randevu takvimi için en az bir {term.lower} ekleyin.
                      </p>
                    ) : (
                      <ul className="grid gap-1.5 sm:grid-cols-2">
                        {branchUnits.map((u) => (
                          <li
                            key={u.id}
                            className="flex items-center gap-2 rounded-lg border bg-muted/30 py-1.5 pr-1 pl-3 text-sm"
                          >
                            {vet ? (
                              <DoorOpen className="size-4 text-muted-foreground" />
                            ) : (
                              <Armchair className="size-4 text-muted-foreground" />
                            )}
                            <span
                              className={
                                u.isActive ? "flex-1" : "flex-1 text-muted-foreground line-through"
                              }
                            >
                              {u.name}
                            </span>
                            {canManage ? (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={`${term.one} işlemleri`}
                                  >
                                    <MoreHorizontal />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem
                                    onSelect={() => setUnitDialog({ mode: "edit", unit: u })}
                                  >
                                    <Pencil /> Yeniden adlandır
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    variant={u.isActive ? "destructive" : "default"}
                                    onSelect={() =>
                                      toggle.mutate({
                                        kind: "units",
                                        id: u.id,
                                        isActive: !u.isActive,
                                      })
                                    }
                                  >
                                    {u.isActive ? "Pasif yap" : "Aktif yap"}
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    )}
                  </CardContent>
                </Card>
              )
            })}
      </div>

      <BranchDialog state={branchDialog} onClose={() => setBranchDialog(null)} />
      <UnitDialog state={unitDialog} onClose={() => setUnitDialog(null)} />
    </>
  )
}
