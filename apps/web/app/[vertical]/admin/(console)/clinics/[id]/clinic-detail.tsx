"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeft, CalendarPlus, PauseCircle, PlayCircle } from "lucide-react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import type { PlatformClinicDetail } from "@clinic/contracts"
import { AuditTrail } from "@/components/admin/audit-trail"
import {
  AiCard,
  ClinicTags,
  ModulesCard,
  NotesPanel,
  OnboardingCard,
  TeamCard,
} from "@/components/admin/clinic-panels"
import { ClinicStatusBadge } from "@/components/admin/clinic-status"
import { PageSkeleton } from "@/components/panel/panel-shell"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ApiError, platformApi } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { daysUntil, formatDate, formatNumber } from "@/lib/format"
import { canManageClinics, relativeDays, usePlatformMe } from "@/lib/platform"

export function ClinicDetail() {
  const { id } = useParams<{ id: string }>()
  const me = usePlatformMe().data
  const clinic = useQuery({
    queryKey: ["platform", "clinic", id],
    queryFn: () => platformApi.get<PlatformClinicDetail>(`/platform/clinics/${id}`),
  })

  if (clinic.error instanceof ApiError && clinic.error.status === 404)
    return (
      <div className="grid gap-4">
        <BackLink />
        <p className="text-sm text-muted-foreground">Klinik bulunamadı.</p>
      </div>
    )
  if (!clinic.data) return <PageSkeleton />
  const c = clinic.data
  const manage = canManageClinics(me)

  return (
    <div className="grid gap-6">
      <div className="grid gap-3">
        <BackLink />
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{c.name}</h1>
              <ClinicStatusBadge status={c.status} />
            </div>
            <p className="text-sm text-muted-foreground">
              {c.ownerName ?? "Sahip yok"}
              {c.ownerEmail ? ` · ${c.ownerEmail}` : ""} · {formatDate(c.createdAt)} tarihinde
              kaydoldu
            </p>
            <ClinicTags clinic={c} />
          </div>
          {manage ? (
            <div className="flex flex-wrap gap-2">
              <TrialDialog clinic={c} />
              {c.status === "suspended" ? (
                <UnsuspendButton clinic={c} />
              ) : (
                <SuspendDialog clinic={c} />
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Deneme ve askı işlemleri yalnız platform sahibi ve muhasebe rolündedir.
            </p>
          )}
        </div>
        {c.status === "suspended" && c.suspendedReason ? (
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm">
            <span className="font-medium">Askıya alma nedeni:</span> {c.suspendedReason}
            {c.suspendedAt ? (
              <span className="text-muted-foreground"> · {formatDate(c.suspendedAt)}</span>
            ) : null}
          </p>
        ) : null}
      </div>

      <Tabs defaultValue="general" className="gap-4">
        <TabsList>
          <TabsTrigger value="general">Genel</TabsTrigger>
          <TabsTrigger value="team">Ekip</TabsTrigger>
          <TabsTrigger value="notes">Notlar</TabsTrigger>
          <TabsTrigger value="audit">Kayıt izi</TabsTrigger>
        </TabsList>
        <TabsContent value="general" className="grid gap-4">
          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="gap-3">
              <CardHeader>
                <CardTitle>Hesap</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
                  <dt className="text-muted-foreground">Deneme bitişi</dt>
                  <dd>
                    {c.trialEndsAt ? (
                      <>
                        {formatDate(c.trialEndsAt)}
                        {c.status === "trial" ? (
                          <span className="text-muted-foreground">
                            {" "}
                            · {daysUntil(c.trialEndsAt)} gün kaldı
                          </span>
                        ) : null}
                      </>
                    ) : (
                      "—"
                    )}
                  </dd>
                  <dt className="text-muted-foreground">Kısa ad</dt>
                  <dd className="truncate font-mono text-xs leading-5">{c.slug}</dd>
                  <dt className="text-muted-foreground">Saat dilimi</dt>
                  <dd>{c.timezone}</dd>
                  <dt className="text-muted-foreground">Aktif üye</dt>
                  <dd className="tabular-nums">{c.memberCount}</dd>
                  <dt className="text-muted-foreground">Son kullanım</dt>
                  <dd>{relativeDays(c.lastActivityAt)}</dd>
                  <dt className="text-muted-foreground">Son 30 gün</dt>
                  <dd className="tabular-nums">{formatNumber(c.events30d)} işlem</dd>
                </dl>
              </CardContent>
            </Card>
            <OnboardingCard clinic={c} />
            <AiCard clinic={c} />
          </div>
          <ModulesCard clinic={c} />
        </TabsContent>
        <TabsContent value="team">
          <TeamCard clinic={c} />
        </TabsContent>
        <TabsContent value="notes">
          <NotesPanel clinicId={c.id} />
        </TabsContent>
        <TabsContent value="audit">
          <AuditTrail filters={{ clinicId: c.id }} showClinic={false} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function BackLink() {
  return (
    <Link
      href="/admin/clinics"
      className="inline-flex items-center gap-1 justify-self-start text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft className="size-4" /> Klinikler
    </Link>
  )
}

/** Refreshes every platform view of clinics after a change. */
function useClinicChanged() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: ["platform"] })
}

const isoDay = (d: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" }).format(d)

function TrialDialog({ clinic }: { clinic: PlatformClinicDetail }) {
  const changed = useClinicChanged()
  const [open, setOpen] = useState(false)
  // From the current end when it is still ahead, otherwise from today.
  const base =
    clinic.trialEndsAt && new Date(clinic.trialEndsAt) > new Date()
      ? new Date(clinic.trialEndsAt)
      : new Date()
  const plus = (days: number) => isoDay(new Date(base.getTime() + days * 86_400_000))
  const [day, setDay] = useState(plus(14))
  const save = useMutation({
    mutationFn: () =>
      platformApi.post(`/platform/clinics/${clinic.id}/trial`, { trialEndsAt: day }),
    onSuccess: async () => {
      toast.success("Deneme süresi güncellendi")
      setOpen(false)
      await changed()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <CalendarPlus /> Denemeyi uzat
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Deneme süresini uzat</DialogTitle>
            <DialogDescription>
              Klinik deneme durumuna geçer; askıdaki klinik askıda kalır. İşlem kliniğin kayıt
              izinde görünür.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <div className="flex flex-wrap gap-2">
              {[7, 14, 30].map((d) => (
                <Button key={d} size="sm" variant="secondary" onClick={() => setDay(plus(d))}>
                  +{d} gün
                </Button>
              ))}
            </div>
            <Field>
              <FieldLabel htmlFor="trial-end">Yeni bitiş tarihi</FieldLabel>
              <Input
                id="trial-end"
                type="date"
                value={day}
                min={isoDay(new Date())}
                onChange={(e) => setDay(e.target.value)}
              />
              <FieldDescription>O günün sonuna kadar (İstanbul saati).</FieldDescription>
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Vazgeç
            </Button>
            <Button disabled={!day || save.isPending} onClick={() => save.mutate()}>
              Kaydet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function SuspendDialog({ clinic }: { clinic: PlatformClinicDetail }) {
  const changed = useClinicChanged()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const save = useMutation({
    mutationFn: () => platformApi.post(`/platform/clinics/${clinic.id}/suspend`, { reason }),
    onSuccess: async () => {
      toast.success("Klinik askıya alındı")
      setOpen(false)
      setReason("")
      await changed()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <>
      <Button variant="outline" className="text-destructive" onClick={() => setOpen(true)}>
        <PauseCircle /> Askıya al
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{clinic.name} askıya alınsın mı?</DialogTitle>
            <DialogDescription>
              Kliniğin tüm kullanıcıları hemen erişimini kaybeder; veriler silinmez. Neden kliniğin
              kayıt izinde görünür.
            </DialogDescription>
          </DialogHeader>
          <Field>
            <FieldLabel htmlFor="suspend-reason">Neden</FieldLabel>
            <Textarea
              id="suspend-reason"
              value={reason}
              maxLength={500}
              placeholder="Örn. ödeme alınamadı"
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Vazgeç
            </Button>
            <Button
              variant="destructive"
              disabled={reason.trim().length < 3 || save.isPending}
              onClick={() => save.mutate()}
            >
              Askıya al
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function UnsuspendButton({ clinic }: { clinic: PlatformClinicDetail }) {
  const changed = useClinicChanged()
  const [open, setOpen] = useState(false)
  const save = useMutation({
    mutationFn: () => platformApi.post(`/platform/clinics/${clinic.id}/unsuspend`),
    onSuccess: async () => {
      toast.success("Klinik yeniden açıldı")
      await changed()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlayCircle /> Askıdan çıkar
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Klinik yeniden açılsın mı?</AlertDialogTitle>
            <AlertDialogDescription>
              Kullanıcılar hemen giriş yapabilir. Deneme süresi bitmediyse klinik deneme durumuna
              döner.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction onClick={() => save.mutate()}>Askıdan çıkar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
