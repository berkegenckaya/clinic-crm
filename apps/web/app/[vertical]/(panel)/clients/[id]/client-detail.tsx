"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  ArrowLeft,
  Building2,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  ShieldCheck,
  Trash2,
  UserX,
} from "lucide-react"
import Link from "next/link"
import { useParams, useRouter } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { BalanceText } from "@/components/finance/patient-account"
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
import { ClientAccount } from "@/components/vet/client-account"
import { ClientForm, clientDefaults } from "@/components/vet/client-form"
import { NewAnimalDialog } from "@/components/vet/new-animal-dialog"
import { SpeciesIcon } from "@/components/vet/species-icon"
import { useCan } from "@/hooks/use-me"
import { api, ApiError } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatDate, formatPhone, initials } from "@/lib/format"
import type { Client, ClientDetail as ClientDetailData } from "@/lib/types"
import { animalAge, ownerName, speciesLine } from "@/lib/vet"
import { cn } from "@/lib/utils"

const whatsapp = (e164: string) => `https://wa.me/${e164.replace(/\D/g, "")}`

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words whitespace-pre-line">{children || "—"}</dd>
    </div>
  )
}

/** Sahip kartı (K-045): the owner, their animals and the combined account. */
export function ClientDetail() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const queryClient = useQueryClient()
  const canWrite = useCan("patients.write")
  const canDelete = useCan("patients.delete")
  const canFinance = useCan("finance.collect")
  const [editing, setEditing] = useState(false)
  const [adding, setAdding] = useState(false)

  const key = ["clients", "detail", id]
  const client = useQuery({
    queryKey: key,
    queryFn: () => api.get<ClientDetailData>(`/clients/${id}`),
  })

  const remove = useMutation({
    mutationFn: () => api.delete(`/clients/${id}`),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: key })
      queryClient.invalidateQueries({ queryKey: ["clients"] })
      toast.success("Sahip kaydı silindi")
      router.replace("/clients")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  if (client.isError) {
    const notFound = client.error instanceof ApiError && [400, 404].includes(client.error.status)
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <UserX />
          </EmptyMedia>
          <EmptyTitle>{notFound ? "Sahip bulunamadı" : "Sahip yüklenemedi"}</EmptyTitle>
          <EmptyDescription>
            {notFound ? "Kayıt silinmiş ya da bu kliniğe ait değil." : errorMessage(client.error)}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" asChild>
            <Link href="/clients">
              <ArrowLeft /> Sahiplere dön
            </Link>
          </Button>
        </EmptyContent>
      </Empty>
    )
  }

  const c = client.data
  if (!c) {
    return (
      <div className="grid gap-6">
        <Skeleton className="h-20" />
        <Skeleton className="h-40" />
      </div>
    )
  }
  const name = ownerName(c)
  const organization = c.kind === "organization"

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" className="-ml-2 text-muted-foreground" asChild>
          <Link href="/clients">
            <ArrowLeft /> Sahipler
          </Link>
        </Button>
      </div>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-lg font-semibold text-primary-foreground">
          {organization ? <Building2 className="size-6" /> : initials(name)}
        </span>
        <div className="grid flex-1 gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight">{name}</h1>
            <span className="font-mono text-sm text-muted-foreground">#{c.fileNo}</span>
            {organization ? <Badge variant="secondary">Kurum</Badge> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {c.phoneE164 ? (
              <>
                <span className="tabular-nums">{formatPhone(c.phoneE164)}</span>
                <Button variant="outline" size="sm" className="h-7" asChild>
                  <a href={`tel:${c.phoneE164}`}>
                    <Phone /> Ara
                  </a>
                </Button>
                <Button variant="outline" size="sm" className="h-7" asChild>
                  <a href={whatsapp(c.phoneE164)} target="_blank" rel="noopener">
                    <MessageCircle /> WhatsApp
                  </a>
                </Button>
              </>
            ) : (
              <span>Telefon yok</span>
            )}
            {c.balance !== null ? (
              <span className="font-medium">
                · Toplam: <BalanceText balance={c.balance} />
              </span>
            ) : null}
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
                <Button
                  variant="outline"
                  className="text-destructive hover:text-destructive"
                  disabled={c.animals.length > 0}
                  title={c.animals.length ? "Kayıtlı hayvanı olan sahip silinemez" : undefined}
                >
                  <Trash2 /> Sil
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{name} silinsin mi?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Kayıt listelerden kaldırılır ve yasal saklama süresi boyunca arşivde tutulur.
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

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {c.animals.map((a) => (
          <Link
            key={a.id}
            href={`/patients/${a.id}`}
            className={cn(
              "flex items-center gap-3 rounded-xl border bg-card p-4 transition-colors hover:bg-accent/50",
              a.deceasedAt && "opacity-70",
            )}
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
              <SpeciesIcon species={a.species} className="size-5" />
            </span>
            <div className="grid min-w-0 flex-1">
              <span className="truncate font-medium">
                {a.name}
                {a.deceasedAt ? (
                  <span className="ml-2 text-xs font-normal text-muted-foreground">Vefat etti</span>
                ) : null}
              </span>
              <span className="truncate text-xs text-muted-foreground">
                {[speciesLine(a), a.birthDate ? animalAge(a.birthDate) : null]
                  .filter(Boolean)
                  .join(" · ") || `Dosya #${a.fileNo}`}
              </span>
              {a.balance ? (
                <span className="text-xs">
                  <BalanceText balance={a.balance} />
                </span>
              ) : null}
            </div>
          </Link>
        ))}
        {canWrite ? (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="flex min-h-[4.75rem] items-center justify-center gap-2 rounded-xl border border-dashed p-4 text-sm text-muted-foreground transition-colors hover:bg-accent/50 hover:text-foreground"
          >
            <Plus className="size-4" /> Hayvan ekle
          </button>
        ) : null}
      </section>

      <Tabs defaultValue="info">
        <TabsList>
          <TabsTrigger value="info">Bilgiler</TabsTrigger>
          {canFinance ? <TabsTrigger value="account">Hesap</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="info" className="mt-4 grid items-start gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>İletişim bilgileri</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-5 sm:grid-cols-2">
                <Info label="Telefon">{c.phoneE164 ? formatPhone(c.phoneE164) : null}</Info>
                <Info label="E-posta">
                  {c.email ? (
                    <a href={`mailto:${c.email}`} className="text-primary hover:underline">
                      {c.email}
                    </a>
                  ) : null}
                </Info>
                {organization ? null : (
                  <Info label="TC kimlik no">{c.hasNationalId ? "Kayıtlı (şifreli)" : null}</Info>
                )}
                <Info label="Adres">{c.address}</Info>
                <Info label="Notlar">{c.notes}</Info>
              </dl>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck className="size-4 text-primary" /> İzinler
              </CardTitle>
              <CardDescription>Kayıt: {formatDate(c.createdAt)}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm">
              <Info label="KVKK açık rıza">
                {c.kvkkConsentAt ? formatDate(c.kvkkConsentAt) : "Alınmadı"}
              </Info>
              <Info label="Ticari ileti izni">
                {c.marketingConsentAt ? formatDate(c.marketingConsentAt) : "Yok"}
              </Info>
            </CardContent>
          </Card>
        </TabsContent>
        {canFinance ? (
          <TabsContent value="account" className="mt-4">
            <ClientAccount clientId={c.id} ownerLabel={name} />
          </TabsContent>
        ) : null}
      </Tabs>

      <NewAnimalDialog
        open={adding}
        onOpenChange={setAdding}
        owner={{ ...c, petCount: c.animals.length }}
        onCreated={() => {
          setAdding(false)
          queryClient.invalidateQueries({ queryKey: key })
        }}
      />

      <Sheet open={editing} onOpenChange={setEditing}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>Sahip bilgilerini düzenle</SheetTitle>
            <SheetDescription>
              {name} · Dosya #{c.fileNo}
            </SheetDescription>
          </SheetHeader>
          {editing ? (
            <div className="px-4 pb-4">
              <ClientForm
                defaultValues={clientDefaults(c)}
                hasNationalId={c.hasNationalId}
                submitLabel="Kaydet"
                onCancel={() => setEditing(false)}
                onSubmit={async (values, dirty) => {
                  if (!dirty.length) return setEditing(false)
                  const body: Record<string, unknown> = { version: c.version }
                  for (const k of dirty) body[k] = values[k] ?? null
                  try {
                    await api.patch<Client>(`/clients/${c.id}`, body)
                    queryClient.invalidateQueries({ queryKey: ["clients"] })
                    // Name and phone are copied to the animals.
                    queryClient.invalidateQueries({ queryKey: ["patients"] })
                    toast.success("Sahip bilgileri güncellendi")
                    setEditing(false)
                  } catch (e) {
                    toast.error(errorMessage(e))
                    if (e instanceof ApiError && e.code === "VERSION_CONFLICT") client.refetch()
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
