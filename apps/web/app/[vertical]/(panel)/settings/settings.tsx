"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { LifeBuoy, Sparkles } from "lucide-react"
import { useSearchParams } from "next/navigation"
import { useState } from "react"
import { toast } from "sonner"
import { AuditList } from "@/components/audit-list"
import { PageHeader } from "@/components/page-header"
import { CatalogSettings } from "@/components/treatment/catalog-settings"
import { ReminderSettings } from "@/components/messaging/reminder-settings"
import { useVertical } from "@/components/vertical-provider"
import { ExamFeeSettings } from "@/components/vet/exam-fee-settings"
import { LabPanelSettings } from "@/components/vet/lab-panel-settings"
import { VaccineSettings } from "@/components/vet/vaccine-settings"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { ImportWizard } from "@/components/import/import-wizard"
import { SmsSettings } from "@/components/messaging/sms-settings"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { useAssistantStatus } from "@/lib/assistant"
import { errorMessage } from "@/lib/errors"
import { formatDateTime, formatNumber } from "@/lib/format"
import { cn } from "@/lib/utils"
import type { Clinic, SupportGrant } from "@/lib/types"

function ClinicForm({ clinic, canEdit }: { clinic: Clinic; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(clinic.name)
  const [scope, setScope] = useState(clinic.settings.doctorPatientScope ?? "all")
  const [slot, setSlot] = useState(String(clinic.settings.slotMinutes ?? 15))
  const [timezone, setTimezone] = useState(clinic.timezone)
  const save = useMutation({
    mutationFn: () =>
      api.patch<Clinic>("/clinic", {
        name: name.trim(),
        timezone,
        settings: { doctorPatientScope: scope, slotMinutes: Number(slot) },
      }),
    onSuccess: (c) => {
      queryClient.setQueryData(["clinic"], c)
      queryClient.invalidateQueries({ queryKey: ["me"] })
      toast.success("Klinik ayarları kaydedildi")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>Klinik bilgileri</CardTitle>
        <CardDescription>Ad, takvim ve hekim erişimi.</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (name.trim()) save.mutate()
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="c-name">Klinik adı</FieldLabel>
              <Input
                id="c-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={!canEdit}
                maxLength={120}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="c-tz">Saat dilimi</FieldLabel>
              <Select value={timezone} onValueChange={setTimezone} disabled={!canEdit}>
                <SelectTrigger id="c-tz" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(TIME_ZONES.some((z) => z.id === timezone)
                    ? TIME_ZONES
                    : [...TIME_ZONES, { id: timezone, label: timezone }]
                  ).map((z) => (
                    <SelectItem key={z.id} value={z.id}>
                      {z.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>
                Takvim ve randevu saatleri bu saat dilimine göre gösterilir; bilgisayarın saat ayarı
                farklı olsa da değişmez.
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="c-scope">Hekimler hangi hastaları görür?</FieldLabel>
              <Select
                value={scope}
                onValueChange={(v) => setScope(v as "all" | "own")}
                disabled={!canEdit}
              >
                <SelectTrigger id="c-scope" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Kliniğin tüm hastaları</SelectItem>
                  <SelectItem value="own">Yalnız kendi hastaları</SelectItem>
                </SelectContent>
              </Select>
              <FieldDescription>
                Kendi hastası: hekimin kaydettiği, randevusu ya da tedavi planı olan hastalar.
                Takvimde diğer randevular yalnız &ldquo;Dolu&rdquo; olarak görünür. Yönetici ve
                klinik sahibi her zaman tüm hastaları görür.
              </FieldDescription>
            </Field>
            <Field>
              <FieldLabel htmlFor="c-slot">Takvim aralığı</FieldLabel>
              <Select value={slot} onValueChange={setSlot} disabled={!canEdit}>
                <SelectTrigger id="c-slot" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {["10", "15", "20", "30"].map((m) => (
                    <SelectItem key={m} value={m}>
                      {m} dakika
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldDescription>Randevu takviminde her satırın süresi.</FieldDescription>
            </Field>
          </FieldGroup>
          {canEdit ? (
            <div>
              <Button type="submit" disabled={save.isPending || !name.trim()}>
                {save.isPending ? <Spinner /> : null}
                Kaydet
              </Button>
            </div>
          ) : null}
        </form>
      </CardContent>
    </Card>
  )
}

const TIME_ZONES = [
  { id: "Europe/Istanbul", label: "Türkiye (İstanbul, UTC+3)" },
  { id: "Asia/Nicosia", label: "Kıbrıs (Lefkoşa)" },
  { id: "Asia/Baku", label: "Azerbaycan (Bakü, UTC+4)" },
  { id: "Europe/Berlin", label: "Almanya (Berlin)" },
  { id: "Europe/Amsterdam", label: "Hollanda (Amsterdam)" },
  { id: "Europe/London", label: "Birleşik Krallık (Londra)" },
  { id: "Asia/Dubai", label: "BAE (Dubai, UTC+4)" },
]

/** AI assistant on/off (K-026): off by default because data goes to the model provider. */
function AssistantSettings({ clinic, canEdit }: { clinic: Clinic; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const on = !!clinic.settings.aiAssistant
  const allowed = useAssistantStatus().data?.allowed ?? true
  const save = useMutation({
    mutationFn: (aiAssistant: boolean) =>
      api.patch<Clinic>("/clinic", { settings: { aiAssistant } }),
    onSuccess: (c) => {
      queryClient.setQueryData(["clinic"], c)
      queryClient.invalidateQueries({ queryKey: ["assistant-status"] })
      toast.success(c.settings.aiAssistant ? "AI asistan açıldı" : "AI asistan kapatıldı")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4" /> AI asistan
        </CardTitle>
        <CardDescription>
          Ekip, sağ alttaki asistana soru sorabilir ve günlük işlemleri (hasta, randevu, tedavi,
          anamnez, tahsilat) yaptırabilir. Her değişiklik kullanıcının onayından sonra kaydedilir;
          herkes yalnız yetkisi olan veriyi görür ve değiştirir.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {!allowed ? (
          <p className="rounded-lg border bg-muted/50 px-3 py-2 text-sm">
            AI asistan hesabınızda kullanıma kapalı. Açılması için bizimle iletişime geçin.
          </p>
        ) : null}
        <Field orientation="horizontal">
          <Switch
            id="c-ai"
            checked={on && allowed}
            disabled={!canEdit || !allowed || save.isPending}
            onCheckedChange={(v) => save.mutate(v)}
          />
          <FieldLabel htmlFor="c-ai">Asistanı bu klinikte aç</FieldLabel>
        </Field>
        <p className="text-sm text-muted-foreground">
          Sorular ve araç sonuçlarının özeti (sayılar, tutarlar, saatler) cevap üretmek için
          OpenAI&apos;ye gönderilir ve orada saklanmaz. Hasta listeleri ekranda gösterilir, modele
          gönderilmez; yalnız adıyla aranan hastanın adı ve dosya numarası gönderilir. Sohbet
          kaydedilmez.
        </p>
        {on ? <AssistantUsageMeter /> : null}
      </CardContent>
    </Card>
  )
}

/** This month's model usage against the clinic's limit (K-029). */
function AssistantUsageMeter() {
  const usage = useAssistantStatus().data?.usage
  if (!usage) return null
  const pct = usage.limit ? Math.min(100, (usage.tokens / usage.limit) * 100) : 0
  return (
    <div className="grid gap-2 rounded-lg border p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">Bu ayki kullanım</span>
        <span className="text-muted-foreground tabular-nums">
          {formatNumber(usage.tokens)}
          {usage.limit ? ` / ${formatNumber(usage.limit)}` : ""} token ·{" "}
          {formatNumber(usage.requests)} istek
        </span>
      </div>
      {usage.limit ? (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full bg-primary", pct >= 90 && "bg-destructive")}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Önbellekten okunan tokenlar onda biri olarak sayılır. Sınır dolunca asistan ay sonuna kadar
        durur; brifing ve diğer sayfalar çalışmaya devam eder.
      </p>
    </div>
  )
}

function SupportAccess() {
  const queryClient = useQueryClient()
  const [hours, setHours] = useState("24")
  const [reason, setReason] = useState("")
  const grants = useQuery({
    queryKey: ["support-grants"],
    queryFn: () => api.get<SupportGrant[]>("/support-grants"),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["support-grants"] })
  const grant = useMutation({
    mutationFn: () =>
      api.post("/support-grants", {
        hours: Number(hours),
        scope: "read",
        reason: reason.trim() || undefined,
      }),
    onSuccess: () => {
      setReason("")
      refresh()
      toast.success("Destek erişimi verildi")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const revoke = useMutation({
    mutationFn: (id: string) => api.delete(`/support-grants/${id}`),
    onSuccess: () => {
      refresh()
      toast.success("Destek erişimi kaldırıldı")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const active = (g: SupportGrant) => !g.revokedAt && new Date(g.expiresAt) > new Date()

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <LifeBuoy className="size-4 text-primary" /> Destek erişimi
        </CardTitle>
        <CardDescription>
          Destek ekibimiz hasta verilerinizi yalnız sizin verdiğiniz süreli izinle, salt okunur
          görebilir. Her erişim kayıt geçmişine yazılır.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <div className="grid gap-3 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
          <Field>
            <FieldLabel htmlFor="s-hours">Süre</FieldLabel>
            <Select value={hours} onValueChange={setHours}>
              <SelectTrigger id="s-hours" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {["1", "4", "24", "72"].map((h) => (
                  <SelectItem key={h} value={h}>
                    {h} saat
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="s-reason">Neden (isteğe bağlı)</FieldLabel>
            <Input
              id="s-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={500}
            />
          </Field>
          <Button onClick={() => grant.mutate()} disabled={grant.isPending}>
            {grant.isPending ? <Spinner /> : null}
            İzin ver
          </Button>
        </div>
        {grants.isPending ? (
          <Skeleton className="h-16" />
        ) : grants.data?.length ? (
          <ul className="divide-y rounded-lg border">
            {grants.data.map((g) => (
              <li key={g.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
                <div className="grid flex-1 gap-0.5">
                  <span>{g.reason || "Neden belirtilmedi"}</span>
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(g.createdAt)} → {formatDateTime(g.expiresAt)}
                  </span>
                </div>
                {active(g) ? (
                  <>
                    <Badge variant="secondary">Aktif</Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => revoke.mutate(g.id)}
                      disabled={revoke.isPending}
                    >
                      Kaldır
                    </Button>
                  </>
                ) : (
                  <Badge variant="outline">{g.revokedAt ? "Kaldırıldı" : "Süresi doldu"}</Badge>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Şimdiye kadar destek erişimi verilmedi.</p>
        )}
      </CardContent>
    </Card>
  )
}

export function Settings() {
  const canEdit = useCan("clinic.settings.manage")
  const canSupport = useCan("support.grant")
  const canAudit = useCan("audit.read")
  const canCatalog = useCan("clinical.read")
  const vet = useVertical() === "vet"
  const tab = useSearchParams().get("tab") ?? "general"
  const clinic = useQuery({ queryKey: ["clinic"], queryFn: () => api.get<Clinic>("/clinic") })

  return (
    <>
      <PageHeader
        title="Klinik ayarları"
        description="Klinik bilgileri, tedavi kataloğu, SMS hesabı, destek erişimi ve kayıt geçmişi."
      />
      <Tabs defaultValue={tab} className="max-w-4xl">
        {/* Six tabs do not fit a phone: the strip scrolls instead of the page. */}
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList>
            <TabsTrigger value="general">Genel</TabsTrigger>
            {canCatalog ? (
              <TabsTrigger value="catalog">
                {vet ? "Hizmet kataloğu" : "Tedavi kataloğu"}
              </TabsTrigger>
            ) : null}
            {vet && canCatalog ? <TabsTrigger value="vaccines">Aşılar</TabsTrigger> : null}
            {vet && canCatalog ? <TabsTrigger value="labs">Tahliller</TabsTrigger> : null}
            {canEdit ? <TabsTrigger value="import">İçe aktarma</TabsTrigger> : null}
            {canEdit ? <TabsTrigger value="sms">SMS</TabsTrigger> : null}
            {canSupport ? <TabsTrigger value="support">Destek erişimi</TabsTrigger> : null}
            {canAudit ? <TabsTrigger value="audit">Kayıt geçmişi</TabsTrigger> : null}
          </TabsList>
        </div>
        <TabsContent value="general" className="mt-4">
          {clinic.data ? (
            <div className="grid gap-4">
              <ClinicForm clinic={clinic.data} canEdit={canEdit} />
              <AssistantSettings clinic={clinic.data} canEdit={canEdit} />
              <ReminderSettings clinic={clinic.data} canEdit={canEdit} />
            </div>
          ) : (
            <Skeleton className="h-64" />
          )}
        </TabsContent>
        {canCatalog ? (
          <TabsContent value="catalog" className="mt-4 grid gap-4">
            {vet && clinic.data ? <ExamFeeSettings clinic={clinic.data} /> : null}
            <CatalogSettings />
          </TabsContent>
        ) : null}
        {vet && canCatalog ? (
          <TabsContent value="vaccines" className="mt-4">
            {clinic.data ? <VaccineSettings clinic={clinic.data} /> : <Skeleton className="h-64" />}
          </TabsContent>
        ) : null}
        {vet && canCatalog ? (
          <TabsContent value="labs" className="mt-4">
            <LabPanelSettings />
          </TabsContent>
        ) : null}
        {canEdit ? (
          <TabsContent value="import" className="mt-4">
            <ImportWizard />
          </TabsContent>
        ) : null}
        {canEdit ? (
          <TabsContent value="sms" className="mt-4">
            <SmsSettings />
          </TabsContent>
        ) : null}
        {canSupport ? (
          <TabsContent value="support" className="mt-4">
            <SupportAccess />
          </TabsContent>
        ) : null}
        {canAudit ? (
          <TabsContent value="audit" className="mt-4">
            <Card>
              <CardContent>
                <AuditList />
              </CardContent>
            </Card>
          </TabsContent>
        ) : null}
      </Tabs>
    </>
  )
}
