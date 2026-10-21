"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { MailPlus, MoreHorizontal } from "lucide-react"
import { useState } from "react"
import { Controller, useForm, useWatch } from "react-hook-form"
import { toast } from "sonner"
import type { z } from "zod"
import { CLINIC_ROLES, type ClinicRole, inviteSchema } from "@clinic/contracts"
import { TextField } from "@/components/form-field"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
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
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useCan, useMe } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { initials, ROLE_LABELS } from "@/lib/format"
import type { Branch, Member } from "@/lib/types"

const ROLE_HINTS: Record<ClinicRole, string> = {
  owner: "Her şey, abonelik ve destek erişimi dahil",
  admin: "Klinik yönetimi, ekip ve tüm kayıtlar",
  doctor: "Kendi hastaları, klinik kayıtlar ve randevular",
  assistant: "Hasta kaydı, randevu ve tahsilat",
  accountant: "Finans ve raporlar; klinik kayıtları görmez",
}

/** Owner/admin see every branch; others are limited to the chosen ones. */
const ALL_BRANCH_ROLES: ClinicRole[] = ["owner", "admin"]

function BranchPicker({
  branches,
  value,
  onChange,
}: {
  branches: Branch[]
  value: string[]
  onChange: (ids: string[]) => void
}) {
  return (
    <FieldSet>
      <FieldLegend variant="label">Şubeler</FieldLegend>
      <FieldDescription>Boş bırakılırsa tüm şubelerde çalışır.</FieldDescription>
      <FieldGroup className="gap-2">
        {branches.map((b) => (
          <Field key={b.id} orientation="horizontal">
            <Checkbox
              id={`br-${b.id}`}
              checked={value.includes(b.id)}
              onCheckedChange={(on) =>
                onChange(on ? [...value, b.id] : value.filter((x) => x !== b.id))
              }
            />
            <FieldLabel htmlFor={`br-${b.id}`} className="font-normal">
              {b.name}
            </FieldLabel>
          </Field>
        ))}
      </FieldGroup>
    </FieldSet>
  )
}

function InviteDialog({
  open,
  onOpenChange,
  branches,
  isOwner,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  branches: Branch[]
  isOwner: boolean
}) {
  const form = useForm<z.input<typeof inviteSchema>, unknown, z.output<typeof inviteSchema>>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { role: "doctor", branchIds: [] },
  })
  const role = useWatch({ control: form.control, name: "role" })
  const invite = useMutation({
    mutationFn: (v: z.output<typeof inviteSchema>) => api.post("/invitations", v),
  })

  const submit = form.handleSubmit(async (v) => {
    try {
      await invite.mutateAsync({
        ...v,
        branchIds: ALL_BRANCH_ROLES.includes(v.role) ? [] : v.branchIds,
      })
      toast.success(`Davet ${v.email} adresine gönderildi`)
      form.reset()
      onOpenChange(false)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Ekibe davet et</DialogTitle>
          <DialogDescription>Davet bağlantısı 7 gün geçerlidir.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-5">
          <FieldGroup>
            <TextField
              label="E-posta"
              type="email"
              registration={form.register("email")}
              error={form.formState.errors.email}
            />
            <Controller
              control={form.control}
              name="role"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="inv-role">Rol</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger id="inv-role" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CLINIC_ROLES.filter((r) => isOwner || r !== "owner").map((r) => (
                        <SelectItem key={r} value={r}>
                          {ROLE_LABELS[r]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldDescription>{ROLE_HINTS[field.value]}</FieldDescription>
                </Field>
              )}
            />
            {!ALL_BRANCH_ROLES.includes(role) && branches.length > 1 ? (
              <Controller
                control={form.control}
                name="branchIds"
                render={({ field }) => (
                  <BranchPicker
                    branches={branches}
                    value={field.value ?? []}
                    onChange={field.onChange}
                  />
                )}
              />
            ) : null}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? <Spinner /> : null}
              Davet gönder
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function BranchesDialog({
  member,
  branches,
  onClose,
  onSave,
}: {
  member: Member | null
  branches: Branch[]
  onClose: () => void
  onSave: (ids: string[]) => Promise<void>
}) {
  const [ids, setIds] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [lastId, setLastId] = useState<string | null>(null)
  // Reset the selection whenever a different member is opened.
  if (member && member.id !== lastId) {
    setLastId(member.id)
    setIds(member.branchIds)
  }

  return (
    <Dialog open={!!member} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Şube yetkisi</DialogTitle>
          <DialogDescription>{member?.fullName}</DialogDescription>
        </DialogHeader>
        <BranchPicker branches={branches} value={ids} onChange={setIds} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await onSave(ids).finally(() => setBusy(false))
            }}
          >
            {busy ? <Spinner /> : null}
            Kaydet
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function Team() {
  const queryClient = useQueryClient()
  const { data: me } = useMe()
  const canManage = useCan("users.manage")
  const isOwner = me?.role === "owner"
  const [inviting, setInviting] = useState(false)
  const [branchMember, setBranchMember] = useState<Member | null>(null)

  const members = useQuery({ queryKey: ["members"], queryFn: () => api.get<Member[]>("/members") })
  const branches = useQuery({
    queryKey: ["branches"],
    queryFn: () => api.get<Branch[]>("/branches"),
  })
  const branchName = (id: string) => branches.data?.find((b) => b.id === id)?.name

  const update = useMutation({
    mutationFn: ({
      id,
      ...body
    }: {
      id: string
      role?: ClinicRole
      isActive?: boolean
      branchIds?: string[]
    }) => api.patch<Member>(`/members/${id}`, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members"] })
      toast.success("Ekip üyesi güncellendi")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <>
      <PageHeader
        title="Ekip"
        description="Klinikte çalışan kullanıcılar ve rolleri."
        actions={
          canManage ? (
            <Button onClick={() => setInviting(true)}>
              <MailPlus /> Davet et
            </Button>
          ) : null
        }
      />

      <Card className="gap-0 overflow-hidden py-0">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50">
              <TableHead className="pl-4">Kullanıcı</TableHead>
              <TableHead>Rol</TableHead>
              <TableHead className="hidden md:table-cell">Şubeler</TableHead>
              <TableHead className="hidden sm:table-cell">Durum</TableHead>
              {canManage ? <TableHead className="w-12 pr-4" /> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.isPending
              ? Array.from({ length: 3 }, (_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={5} className="px-4">
                      <Skeleton className="h-9" />
                    </TableCell>
                  </TableRow>
                ))
              : members.data?.map((m) => {
                  const self = m.userId === me?.user.id
                  // Only an owner may change another owner (API: OWNER_ONLY).
                  const editable = canManage && !self && (isOwner || m.role !== "owner")
                  return (
                    <TableRow key={m.id} className={m.isActive ? undefined : "opacity-60"}>
                      <TableCell className="pl-4">
                        <div className="flex items-center gap-3">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-medium text-accent-foreground">
                            {initials(m.fullName)}
                          </span>
                          <div className="grid min-w-0">
                            <span className="truncate font-medium">
                              {m.fullName}
                              {self ? (
                                <span className="font-normal text-muted-foreground"> (siz)</span>
                              ) : null}
                            </span>
                            <span className="truncate text-xs text-muted-foreground">
                              {m.email}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>{ROLE_LABELS[m.role]}</TableCell>
                      <TableCell className="hidden text-muted-foreground md:table-cell">
                        {ALL_BRANCH_ROLES.includes(m.role) || m.branchIds.length === 0
                          ? "Tüm şubeler"
                          : m.branchIds.map(branchName).filter(Boolean).join(", ")}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        {m.isActive ? (
                          <Badge variant="secondary">Aktif</Badge>
                        ) : (
                          <Badge variant="outline">Pasif</Badge>
                        )}
                      </TableCell>
                      {canManage ? (
                        <TableCell className="pr-4 text-right">
                          {editable ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" aria-label="İşlemler">
                                  <MoreHorizontal />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-56">
                                <DropdownMenuLabel className="text-xs text-muted-foreground">
                                  Rol
                                </DropdownMenuLabel>
                                <DropdownMenuRadioGroup
                                  value={m.role}
                                  onValueChange={(role) =>
                                    update.mutate({ id: m.id, role: role as ClinicRole })
                                  }
                                >
                                  {CLINIC_ROLES.filter((r) => isOwner || r !== "owner").map((r) => (
                                    <DropdownMenuRadioItem key={r} value={r}>
                                      {ROLE_LABELS[r]}
                                    </DropdownMenuRadioItem>
                                  ))}
                                </DropdownMenuRadioGroup>
                                <DropdownMenuSeparator />
                                {!ALL_BRANCH_ROLES.includes(m.role) &&
                                (branches.data?.length ?? 0) > 1 ? (
                                  <DropdownMenuItem onSelect={() => setBranchMember(m)}>
                                    Şube yetkisi…
                                  </DropdownMenuItem>
                                ) : null}
                                <DropdownMenuItem
                                  variant={m.isActive ? "destructive" : "default"}
                                  onSelect={() =>
                                    update.mutate({ id: m.id, isActive: !m.isActive })
                                  }
                                >
                                  {m.isActive ? "Pasif yap" : "Aktif yap"}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : null}
                        </TableCell>
                      ) : null}
                    </TableRow>
                  )
                })}
          </TableBody>
        </Table>
      </Card>

      <InviteDialog
        open={inviting}
        onOpenChange={setInviting}
        branches={branches.data?.filter((b) => b.isActive) ?? []}
        isOwner={isOwner}
      />
      <BranchesDialog
        member={branchMember}
        branches={branches.data?.filter((b) => b.isActive) ?? []}
        onClose={() => setBranchMember(null)}
        onSave={async (branchIds) => {
          if (!branchMember) return
          await update.mutateAsync({ id: branchMember.id, branchIds }).catch(() => undefined)
          setBranchMember(null)
        }}
      />
    </>
  )
}
