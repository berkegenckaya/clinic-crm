"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  ArrowLeft,
  Download,
  FileText,
  History,
  Pencil,
  ShieldCheck,
  Trash2,
  UserX,
} from "lucide-react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { AnamnesisAlerts, PatientAnamnesis } from "@/components/anamnesis/patient-anamnesis"
import { PatientSummaryCard } from "@/components/assistant/patient-summary"
import { AuditList } from "@/components/audit-list"
import { AccountOverview, BalanceBadge, PatientAccount } from "@/components/finance/patient-account"
import { PatientFiles } from "@/components/files/patient-files"
import { PatientAppointments } from "@/components/patient-appointments"
import { PatientForm, patientDefaults } from "@/components/patient-form"
import {
  AnamnesisOverview,
  AppointmentOverview,
  TreatmentOverview,
} from "@/components/patient-overview"
import { PatientTreatment } from "@/components/treatment/patient-treatment"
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
import { useVertical } from "@/components/vertical-provider"
import { api, ApiError } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatDate, formatPhone, GENDER_LABELS, initials, SOURCE_LABELS } from "@/lib/format"
import type { Patient } from "@/lib/types"

function age(birthDate: string): number {
  const b = new Date(birthDate)
  const now = new Date()
  return (
    now.getFullYear() -
    b.getFullYear() -
    (now < new Date(now.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0)
  )
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words whitespace-pre-line">{children || "—"}</dd>
    </div>
  )
}

// The vet card (K-045) is its own chunk: dental browsers never load it.
const AnimalDetail = dynamic(() =>
  import("@/components/vet/animal-detail").then((m) => m.AnimalDetail),
)

export function PatientDetail() {
  return useVertical() === "vet" ? <AnimalDetail /> : <DentalPatientDetail />
}

function DentalPatientDetail() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const queryClient = useQueryClient()
  const canWrite = useCan("patients.write")
  const canDelete = useCan("patients.delete")
  const canAudit = useCan("audit.read")
  const canAppointments = useCan("appointments.read")
  const canClinical = useCan("clinical.read")
  const canChart = canClinical
  const canFinance = useCan("finance.collect")
  const [editing, setEditing] = useState(false)
  const [tab, setTab] = useState(useSearchParams().get("tab") ?? "info")

  const key = ["patients", "detail", id]
  const patient = useQuery({ queryKey: key, queryFn: () => api.get<Patient>(`/patients/${id}`) })

  const remove = useMutation({
    mutationFn: () => api.delete(`/patients/${id}`),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: key })
      queryClient.invalidateQueries({ queryKey: ["patients"] })
      toast.success("Hasta kaydı silindi")
      router.replace("/patients")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  if (patient.isError) {
    const notFound = patient.error instanceof ApiError && [400, 404].includes(patient.error.status)
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <UserX />
          </EmptyMedia>
          <EmptyTitle>{notFound ? "Hasta bulunamadı" : "Hasta yüklenemedi"}</EmptyTitle>
          <EmptyDescription>
            {notFound ? "Kayıt silinmiş ya da bu kliniğe ait değil." : errorMessage(patient.error)}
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
  if (!p) {
    return (
      <div className="grid gap-6">
        <Skeleton className="h-20" />
        <Skeleton className="h-80" />
      </div>
    )
  }
  const fullName = `${p.firstName} ${p.lastName}`

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" className="-ml-2 text-muted-foreground" asChild>
          <Link href="/patients">
            <ArrowLeft /> Hastalar
          </Link>
        </Button>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-semibold text-primary-foreground">
          {initials(fullName)}
        </span>
        <div className="grid flex-1 gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{fullName}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="font-mono">Dosya #{p.fileNo}</span>
            {p.birthDate ? <span>· {age(p.birthDate)} yaş</span> : null}
            {p.kvkkConsentAt ? (
              <Badge variant="secondary" className="gap-1">
                <ShieldCheck className="size-3" /> KVKK onayı
              </Badge>
            ) : (
              <Badge variant="outline" className="border-chart-3/50 text-chart-3">
                KVKK onayı yok
              </Badge>
            )}
            {canFinance ? <BalanceBadge patientId={p.id} /> : null}
            {canChart ? <AnamnesisAlerts patientId={p.id} /> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {canChart ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline">
                  <Download /> Dışa aktar
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem asChild>
                  <a href={`/print/patients/${p.id}?doc=file`} target="_blank" rel="noopener">
                    <FileText /> Hasta dosyası (PDF)
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <a href={`/print/patients/${p.id}?doc=history`} target="_blank" rel="noopener">
                    <History /> Yapılan tedaviler (PDF)
                  </a>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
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
                  <AlertDialogTitle>{fullName} silinsin mi?</AlertDialogTitle>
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
        {/* Seven tabs do not fit a phone: the strip scrolls instead of the page. */}
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList>
            <TabsTrigger value="info">Bilgiler</TabsTrigger>
            {canChart ? <TabsTrigger value="anamnesis">Anamnez</TabsTrigger> : null}
            {canChart ? <TabsTrigger value="treatment">Tedavi</TabsTrigger> : null}
            {canClinical ? <TabsTrigger value="files">Dosyalar</TabsTrigger> : null}
            {canAppointments ? <TabsTrigger value="appointments">Randevular</TabsTrigger> : null}
            {canFinance ? <TabsTrigger value="finance">Finans</TabsTrigger> : null}
            {canAudit ? <TabsTrigger value="history">İşlem geçmişi</TabsTrigger> : null}
          </TabsList>
        </div>
        <TabsContent value="info" className="mt-4 grid items-start gap-4 lg:grid-cols-3">
          <div className="grid gap-4 lg:col-span-2">
            <PatientSummaryCard patientId={p.id} />
            <Card>
              <CardHeader>
                <CardTitle>Kişisel bilgiler</CardTitle>
              </CardHeader>
              <CardContent>
                <dl className="grid gap-5 sm:grid-cols-2">
                  <Info label="Telefon">
                    {p.phoneE164 ? (
                      <a href={`tel:${p.phoneE164}`} className="text-primary hover:underline">
                        {formatPhone(p.phoneE164)}
                      </a>
                    ) : null}
                  </Info>
                  <Info label="E-posta">
                    {p.email ? (
                      <a href={`mailto:${p.email}`} className="text-primary hover:underline">
                        {p.email}
                      </a>
                    ) : null}
                  </Info>
                  <Info label="Doğum tarihi">{p.birthDate ? formatDate(p.birthDate) : null}</Info>
                  <Info label="Cinsiyet">{p.gender ? GENDER_LABELS[p.gender] : null}</Info>
                  <Info label="TC kimlik no">{p.hasNationalId ? "Kayıtlı (şifreli)" : null}</Info>
                  <Info label="Bizi nereden buldu?">
                    {p.source ? (SOURCE_LABELS[p.source] ?? p.source) : null}
                  </Info>
                  <Info label="Yönlendiren">{p.referredBy}</Info>
                  <Info label="Adres">{p.address}</Info>
                </dl>
              </CardContent>
            </Card>
            {canChart ? (
              <TreatmentOverview patientId={p.id} onOpen={() => setTab("treatment")} />
            ) : null}
          </div>
          <div className="grid content-start gap-4">
            {canChart ? (
              <AnamnesisOverview patientId={p.id} onOpen={() => setTab("anamnesis")} />
            ) : null}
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
            <Card>
              <CardHeader>
                <CardTitle>İzinler</CardTitle>
                <CardDescription>Kayıt: {formatDate(p.createdAt)}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 text-sm">
                <Info label="KVKK açık rıza">
                  {p.kvkkConsentAt ? formatDate(p.kvkkConsentAt) : "Alınmadı"}
                </Info>
                <Info label="Ticari ileti izni">
                  {p.marketingConsentAt ? formatDate(p.marketingConsentAt) : "Yok"}
                </Info>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
        {canChart ? (
          <TabsContent value="anamnesis" className="mt-4">
            <PatientAnamnesis patientId={p.id} />
          </TabsContent>
        ) : null}
        {canChart ? (
          <TabsContent value="treatment" className="mt-4">
            <PatientTreatment patientId={p.id} />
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
            <PatientAccount patientId={p.id} patientName={fullName} />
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
              {fullName} · Dosya #{p.fileNo}
            </SheetDescription>
          </SheetHeader>
          {editing ? (
            <div className="px-4 pb-4">
              <PatientForm
                defaultValues={patientDefaults(p)}
                hasNationalId={p.hasNationalId}
                submitLabel="Kaydet"
                onCancel={() => setEditing(false)}
                onSubmit={async (values, dirty) => {
                  if (!dirty.length) return setEditing(false)
                  // Only changed fields; a cleared optional field is sent as null.
                  const body: Record<string, unknown> = { version: p.version }
                  for (const k of dirty) body[k] = values[k] ?? null
                  try {
                    const updated = await api.patch<Patient>(`/patients/${p.id}`, body)
                    queryClient.setQueryData(key, updated)
                    queryClient.invalidateQueries({ queryKey: ["patients", "list"] })
                    queryClient.invalidateQueries({ queryKey: ["audit"] })
                    toast.success("Hasta bilgileri güncellendi")
                    setEditing(false)
                  } catch (e) {
                    toast.error(errorMessage(e))
                    if (e instanceof ApiError && e.code === "VERSION_CONFLICT") patient.refetch()
                  }
                }}
              />
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  )
}
