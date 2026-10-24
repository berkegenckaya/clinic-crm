"use client"

import { useQuery } from "@tanstack/react-query"
import { addCalendarDays, type PatientPackage, type Species } from "@clinic/contracts"
import { Check, Circle, MoreHorizontal, Package, XCircle } from "lucide-react"
import { useId, useState } from "react"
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
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { formatMoney } from "@/lib/clinical"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"
import { daysFromToday, dueText, localToday, PACKAGE_STATUS_LABELS } from "@/lib/vet"
import { packageSummary, usePackageTemplates } from "./package-settings"

export const packagesKey = (patientId: string) => ["patient-packages", patientId]

export function usePatientPackages(patientId: string) {
  return useQuery({
    queryKey: packagesKey(patientId),
    queryFn: () => api.get<PatientPackage[]>(`/patients/${patientId}/packages`),
  })
}

/** Hayvan kartı → Aşılar: one sold package with its items ticked off (K-050). */
export function PackageCard({
  pkg,
  onCancel,
}: {
  pkg: PatientPackage
  /** Shown for an active package when the member may cancel it. */
  onCancel?: () => void
}) {
  const given = pkg.items.filter((i) => i.vaccinationId).length
  const active = pkg.status === "active"
  return (
    <Card className={cn(!active && "text-muted-foreground")}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          <Package className="size-4 text-primary" /> {pkg.name}
          <Badge variant={active ? "secondary" : "outline"} className="font-normal">
            {PACKAGE_STATUS_LABELS[pkg.status]}
          </Badge>
        </CardTitle>
        <CardDescription className="tabular-nums">
          {formatMoney(pkg.price)} · {given}/{pkg.items.length} yapıldı · başlangıç{" "}
          {formatDate(pkg.startedOn)}
          {pkg.status === "cancelled" ? ` · hesapta kalan ${formatMoney(pkg.kept)}` : ""}
        </CardDescription>
        {active && onCancel ? (
          <CardAction>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" aria-label="Paket işlemleri">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem variant="destructive" onSelect={onCancel}>
                  <XCircle /> Paketi iptal et
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent>
        <ul className="grid gap-1.5 text-sm">
          {pkg.items.map((i) => {
            const n = daysFromToday(i.dueOn)
            return (
              <li key={i.id} className="flex items-center gap-2">
                {i.vaccinationId ? (
                  <Check className="size-4 shrink-0 text-chart-2" aria-label="Yapıldı" />
                ) : (
                  <Circle className="size-4 shrink-0 text-muted-foreground" aria-label="Bekliyor" />
                )}
                <span className={cn("flex-1 truncate", i.vaccinationId && "text-muted-foreground")}>
                  {i.name}
                </span>
                <span
                  className={cn(
                    "shrink-0 text-xs tabular-nums",
                    !i.vaccinationId && active && n < 0
                      ? "text-destructive"
                      : "text-muted-foreground",
                  )}
                >
                  {i.givenOn
                    ? `yapıldı ${formatDate(i.givenOn)}`
                    : active
                      ? `${formatDate(i.dueOn)} · ${dueText(i.dueOn)}`
                      : formatDate(i.dueOn)}
                </span>
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}

/** Paket sat: template and start date; the price is charged once. */
export function SellPackageDialog({
  species,
  onClose,
  onSell,
}: {
  species: Species | null
  onClose: () => void
  onSell: (body: { templateId: string; startedOn: string }) => Promise<boolean>
}) {
  const uid = useId()
  const templates = usePackageTemplates()
  const offered = (templates.data ?? []).filter(
    (t) => !species || !t.species.length || t.species.includes(species),
  )
  const [templateId, setTemplateId] = useState("")
  const [startedOn, setStartedOn] = useState(localToday())
  const [busy, setBusy] = useState(false)
  const template = offered.find((t) => t.id === templateId)
  const lastDay = template
    ? addCalendarDays(
        startedOn || localToday(),
        Math.max(0, ...template.items.map((i) => i.offsetDays)),
      )
    : null

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Paket sat</DialogTitle>
          <DialogDescription>
            Paket fiyatı Hizmetler&apos;e tek kalem olarak yazılır; uygulamalar yapıldıkça paketten
            düşer.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <Field>
            <FieldLabel htmlFor={`${uid}-tpl`}>Paket</FieldLabel>
            <Select value={templateId} onValueChange={setTemplateId}>
              <SelectTrigger id={`${uid}-tpl`} className="w-full">
                <SelectValue placeholder={templates.isPending ? "Yükleniyor…" : "Paket seçin"} />
              </SelectTrigger>
              <SelectContent>
                {offered.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                    {t.price != null ? ` · ${formatMoney(t.price)}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {templates.data && !offered.length ? (
              <FieldDescription>
                Bu tür için paket yok. Klinik ayarları → Aşılar → Paketler&apos;den ekleyin.
              </FieldDescription>
            ) : null}
          </Field>
          <Field>
            <FieldLabel htmlFor={`${uid}-start`}>Başlangıç</FieldLabel>
            <Input
              id={`${uid}-start`}
              type="date"
              value={startedOn}
              onChange={(e) => setStartedOn(e.target.value)}
            />
          </Field>
          {template ? (
            <div className="grid gap-1 rounded-md border p-3 text-sm">
              <span className="font-medium">
                {packageSummary(template.items)}
                {lastDay ? ` · son ${formatDate(lastDay)}` : ""}
              </span>
              <span className="text-muted-foreground">
                {template.items
                  .map((i) => `${i.name} (${formatDate(addCalendarDays(startedOn, i.offsetDays))})`)
                  .join(", ")}
              </span>
            </div>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Vazgeç
          </Button>
          <Button
            disabled={!template || !startedOn || busy}
            onClick={async () => {
              setBusy(true)
              const ok = await onSell({ templateId, startedOn })
              setBusy(false)
              if (ok) onClose()
            }}
          >
            {busy ? <Spinner /> : null} Sat
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Confirms a cancellation with what stays on the account. */
export function CancelPackageDialog({
  pkg,
  onClose,
  onConfirm,
}: {
  pkg: PatientPackage | null
  onClose: () => void
  onConfirm: (pkg: PatientPackage) => void
}) {
  const given = pkg?.items.filter((i) => i.vaccinationId) ?? []
  const kept = given.reduce((sum, i) => sum + i.share, 0)
  return (
    <AlertDialog open={!!pkg} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>“{pkg?.name}” iptal edilsin mi?</AlertDialogTitle>
          <AlertDialogDescription>
            {given.length
              ? `Yapılan ${given.length} uygulamanın payı (${formatMoney(kept)}) hesapta kalır, kalan ${formatMoney((pkg?.price ?? 0) - kept)} düşülür.`
              : `Henüz uygulama yapılmadı; ${formatMoney(pkg?.price ?? 0)} hesaptan düşülür.`}{" "}
            Fazla ödeme varsa hesapta alacak olarak görünür. Kalan uygulamalar hatırlatılmaz.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Vazgeç</AlertDialogCancel>
          <AlertDialogAction
            className="bg-destructive text-white hover:bg-destructive/90"
            onClick={() => pkg && onConfirm(pkg)}
          >
            İptal et
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Whether the member can sell packages (and any are set up). */
export function useCanSellPackages() {
  const canWrite = useCan("clinical.write")
  const templates = usePackageTemplates()
  return canWrite && !!templates.data?.length
}
