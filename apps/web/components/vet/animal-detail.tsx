"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  ArrowLeft,
  ArrowUpRight,
  MessageCircle,
  Pencil,
  Phone,
  Stethoscope,
  Trash2,
  TriangleAlert,
  UserX,
} from "lucide-react"
import Link from "next/link"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { AuditList } from "@/components/audit-list"
import { AccountOverview, BalanceBadge, PatientAccount } from "@/components/finance/patient-account"
import { PatientFiles } from "@/components/files/patient-files"
import { PatientAppointments } from "@/components/patient-appointments"
import { AppointmentOverview } from "@/components/patient-overview"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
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
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useCan } from "@/hooks/use-me"
import { api, ApiError, qs } from "@/lib/api"
import { formatMoney, itemNet, type PlanItem } from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import { formatDate, formatPhone } from "@/lib/format"
import type { AnimalInfo, Patient } from "@/lib/types"
import { animalAge, ANIMAL_GENDER_LABELS, ownerName, speciesLine } from "@/lib/vet"
import { AnimalEditForm, type AnimalChange } from "./animal-edit-form"
import { AnimalServices } from "./animal-services"
import { AnimalVaccinations, VaccinationsOverview } from "./animal-vaccinations"
import { SpeciesIcon } from "./species-icon"

const whatsapp = (e164: string) => `https://wa.me/${e164.replace(/\D/g, "")}`

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words whitespace-pre-line">{children || "—"}</dd>
    </div>
  )
}

/** "Dişi, kısırlaştırılmış" */
function sexText(p: Patient, neutered: boolean | undefined) {
  const sex = p.gender === "female" || p.gender === "male" ? ANIMAL_GENDER_LABELS[p.gender] : null
  const n = neutered ? "kısırlaştırılmış" : null
  return [sex, n].filter(Boolean).join(", ") || null
}

/** Recent services on the "Bilgiler" tab. */
function ServicesOverview({ patientId, onOpen }: { patientId: string; onOpen: () => void }) {
  const done = useQuery({
    queryKey: ["clinical", patientId, "services"],
    queryFn: () =>
      api.get<PlanItem[]>(`/treatment-plan-items${qs({ patientId, status: "done", limit: 500 })}`),
  })
  const items = [...(done.data ?? [])].sort((a, b) =>
    (b.doneAt ?? "").localeCompare(a.doneAt ?? ""),
  )
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Stethoscope className="size-4 text-primary" /> Hizmetler
        </CardTitle>
        <CardDescription>
          {done.data ? (items.length ? `${items.length} kayıt` : "Henüz hizmet yok") : "…"}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" onClick={onOpen} className="text-muted-foreground">
            Tümü
          </Button>
        </CardAction>
      </CardHeader>
      {items.length ? (
        <CardContent className="grid gap-2 text-sm">
          {items.slice(0, 5).map((i) => (
            <div key={i.id} className="flex justify-between gap-3">
              <span className="truncate">
                <span className="text-muted-foreground tabular-nums">{formatDate(i.doneAt)}</span> ·{" "}
                {i.name}
              </span>
              <span className="shrink-0 tabular-nums">{formatMoney(itemNet(i))}</span>
            </div>
          ))}
        </CardContent>
      ) : null}
    </Card>
  )
}

/** Veterinary patient card (K-045). */
export function AnimalDetail() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const queryClient = useQueryClient()
  const canWrite = useCan("patients.write")
  const canDelete = useCan("patients.delete")
  const canAudit = useCan("audit.read")
  const canAppointments = useCan("appointments.read")
  const canClinical = useCan("clinical.read")
  const canFinance = useCan("finance.collect")
  const [editing, setEditing] = useState(false)
  const [tab, setTab] = useState(useSearchParams().get("tab") ?? "info")

  const key = ["patients", "detail", id]
  const animalKey = ["patients", "animal", id]
  const patient = useQuery({ queryKey: key, queryFn: () => api.get<Patient>(`/patients/${id}`) })
  const animal = useQuery({
    queryKey: animalKey,
    queryFn: () => api.get<AnimalInfo>(`/patients/${id}/animal`),
  })

  const remove = useMutation({
    mutationFn: () => api.delete(`/patients/${id}`),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: key })
      queryClient.invalidateQueries({ queryKey: ["patients"] })
      queryClient.invalidateQueries({ queryKey: ["clients"] })
      toast.success("Hasta kaydı silindi")
      router.replace("/patients")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  async function save(change: AnimalChange) {
    const p = patient.data!
    if (!Object.keys(change).length) return setEditing(false)
    try {
      const updated = await api.patch<Patient>(`/patients/${p.id}/animal`, {
        ...change,
        version: p.version,
      })
      queryClient.setQueryData(key, updated)
      queryClient.invalidateQueries({ queryKey: animalKey })
      queryClient.invalidateQueries({ queryKey: ["patients", "list"] })
      queryClient.invalidateQueries({ queryKey: ["clients"] })
      queryClient.invalidateQueries({ queryKey: ["audit"] })
      toast.success("Hasta bilgileri güncellendi")
      setEditing(false)
    } catch (e) {
      toast.error(errorMessage(e))
      if (e instanceof ApiError && e.code === "VERSION_CONFLICT") patient.refetch()
    }
  }

  const error = patient.error ?? animal.error
  if (error) {
    const notFound = error instanceof ApiError && [400, 404].includes(error.status)
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <UserX />
          </EmptyMedia>
          <EmptyTitle>{notFound ? "Hasta bulunamadı" : "Hasta yüklenemedi"}</EmptyTitle>
          <EmptyDescription>
            {notFound ? "Kayıt silinmiş ya da bu kliniğe ait değil." : errorMessage(error)}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" asChild>
            <Link href="/patients">
              <ArrowLeft /> Hastalara dön
            </Link>
          </Button>
        </EmptyContent>
      </Empty>
    )
  }

  const p = patient.data
  const a = animal.data
  if (!p || !a) {
    return (
      <div className="grid gap-6">
        <Skeleton className="h-24" />
        <Skeleton className="h-80" />
      </div>
    )
  }
  const profile = a.profile
  const owner = a.owner
  const facts = [
    profile ? speciesLine(profile) : null,
    sexText(p, profile?.neutered),
    p.birthDate ? animalAge(p.birthDate) : null,
  ].filter(Boolean)

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" className="-ml-2 text-muted-foreground" asChild>
          <Link href="/patients">
            <ArrowLeft /> Hastalar
          </Link>
        </Button>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
          <SpeciesIcon species={profile?.species} className="size-7" />
        </span>
        <div className="grid flex-1 gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{p.firstName}</h1>
            <span className="font-mono text-sm text-muted-foreground">#{p.fileNo}</span>
            {profile?.deceasedAt ? <Badge variant="secondary">Vefat etti</Badge> : null}
            {canFinance ? <BalanceBadge patientId={p.id} /> : null}
          </div>
          {facts.length ? (
            <p className="text-sm text-muted-foreground">{facts.join(" · ")}</p>
          ) : null}
          {profile?.alerts.length ? (
            <div className="flex flex-wrap gap-1.5">
              {profile.alerts.map((x) => (
                <Badge
                  key={x}
                  variant="outline"
                  className="gap-1 border-chart-3/50 bg-chart-3/10 text-chart-3"
                >
                  <TriangleAlert className="size-3" /> {x}
                </Badge>
              ))}
            </div>
          ) : null}
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <span className="text-muted-foreground">Sahibi:</span>
            {owner ? (
              <>
                <Link
                  href={`/clients/${owner.id}`}
                  className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline"
                >
                  {ownerName(owner)} <ArrowUpRight className="size-3.5" />
                </Link>
                {owner.phoneE164 ? (
                  <>
                    <span className="text-muted-foreground tabular-nums">
                      {formatPhone(owner.phoneE164)}
                    </span>
                    <Button variant="outline" size="sm" className="h-7" asChild>
                      <a href={`tel:${owner.phoneE164}`}>
                        <Phone /> Ara
                      </a>
                    </Button>
                    <Button variant="outline" size="sm" className="h-7" asChild>
                      <a href={whatsapp(owner.phoneE164)} target="_blank" rel="noopener">
                        <MessageCircle /> WhatsApp
                      </a>
                    </Button>
                  </>
                ) : null}
              </>
            ) : (
              <span className="text-muted-foreground">Atanmadı</span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canWrite ? (
            <Button variant="outline" onClick={() => setEditing(true)}>
              <Pencil /> Düzenle
            </Button>
          ) : null}
          {canDelete ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline" className="text-destructive hover:text-destructive">
                  <Trash2 /> Sil
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{p.firstName} silinsin mi?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Kayıt listelerden kaldırılır. Yasal saklama süresi boyunca arşivde tutulur ve bu
                    süre sonunda kalıcı olarak silinir.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Vazgeç</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-destructive text-white hover:bg-destructive/90"
                    onClick={() => remove.mutate()}
                  >
                    Sil
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList>
            <TabsTrigger value="info">Bilgiler</TabsTrigger>
            {canClinical ? <TabsTrigger value="vaccines">Aşılar</TabsTrigger> : null}
            {canClinical ? <TabsTrigger value="services">Hizmetler</TabsTrigger> : null}
            {canClinical ? <TabsTrigger value="files">Dosyalar</TabsTrigger> : null}
            {canAppointments ? <TabsTrigger value="appointments">Randevular</TabsTrigger> : null}
            {canFinance ? <TabsTrigger value="finance">Finans</TabsTrigger> : null}
            {canAudit ? <TabsTrigger value="history">İşlem geçmişi</TabsTrigger> : null}
          </TabsList>
        </div>
        <TabsContent value="info" className="mt-4 grid items-start gap-4 lg:grid-cols-3">
          <div className="grid gap-4 lg:col-span-2">
            {profile ? null : (
              <Card className="border-chart-3/50">
                <CardHeader>
                  <CardTitle>Hayvan bilgileri eksik</CardTitle>
                  <CardDescription>
                    Bu kayıt türü ve sahibi olmadan açılmış (ör. içe aktarma). Düzenle ile
                    tamamlayın.
                  </CardDescription>
                </CardHeader>
              </Card>
            )}
            <Card>
              <CardHeader>
                <CardTitle>Hayvan bilgileri</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="grid gap-5 sm:grid-cols-2">
                  <Info label="Tür ve ırk">{profile ? speciesLine(profile) : null}</Info>
                  <Info label="Renk">{profile?.color}</Info>
                  <Info label="Cinsiyet">{sexText(p, profile?.neutered)}</Info>
                  <Info label="Doğum tarihi">
                    {p.birthDate ? `${formatDate(p.birthDate)} (${animalAge(p.birthDate)})` : null}
                  </Info>
                  <Info label="Mikroçip no">
                    {profile?.microchipNo ? (
                      <span className="font-mono">{profile.microchipNo}</span>
                    ) : null}
                  </Info>
                  <Info label="Kayıt tarihi">{formatDate(p.createdAt)}</Info>
                </dl>
              </CardContent>
            </Card>
            {canClinical ? (
              <VaccinationsOverview patientId={p.id} onOpen={() => setTab("vaccines")} />
            ) : null}
            {canClinical ? (
              <ServicesOverview patientId={p.id} onOpen={() => setTab("services")} />
            ) : null}
          </div>
          <div className="grid content-start gap-4">
            {canFinance ? (
              <AccountOverview patientId={p.id} onOpen={() => setTab("finance")} />
            ) : null}
            {canAppointments ? (
              <AppointmentOverview patientId={p.id} onOpen={() => setTab("appointments")} />
            ) : null}
            <Card>
              <CardHeader>
                <CardTitle>Notlar</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm whitespace-pre-line text-muted-foreground">
                  {p.notes || "Not yok."}
                </p>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
        {canClinical ? (
          <TabsContent value="vaccines" className="mt-4">
            <AnimalVaccinations patientId={p.id} species={profile?.species ?? null} />
          </TabsContent>
        ) : null}
        {canClinical ? (
          <TabsContent value="services" className="mt-4">
            <AnimalServices patientId={p.id} species={profile?.species ?? null} />
          </TabsContent>
        ) : null}
        {canClinical ? (
          <TabsContent value="files" className="mt-4">
            <PatientFiles patientId={p.id} />
          </TabsContent>
        ) : null}
        {canAppointments ? (
          <TabsContent value="appointments" className="mt-4">
            <Card>
              <CardContent>
                <PatientAppointments patientId={p.id} />
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}
        {canFinance ? (
          <TabsContent value="finance" className="mt-4">
            <PatientAccount
              patientId={p.id}
              patientName={owner ? `${p.firstName} (${ownerName(owner)})` : p.firstName}
            />
          </TabsContent>
        ) : null}
        {canAudit ? (
          <TabsContent value="history" className="mt-4">
            <Card>
              <CardContent>
                <AuditList patientId={p.id} />
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}
      </Tabs>

      <Sheet open={editing} onOpenChange={setEditing}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>Hasta bilgilerini düzenle</SheetTitle>
            <SheetDescription>
              {p.firstName} · Dosya #{p.fileNo}
            </SheetDescription>
          </SheetHeader>
          {editing ? (
            <div className="px-4 pb-4">
              <AnimalEditForm
                patient={p}
                animal={a}
                onSubmit={save}
                onCancel={() => setEditing(false)}
              />
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  )
}
