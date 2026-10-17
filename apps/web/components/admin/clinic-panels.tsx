"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, Circle, MoreHorizontal, Pin, PinOff, Plus, Tag, Trash2, X } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import {
  CLINIC_FEATURES,
  type ClinicFeature,
  type ClinicNote,
  type ClinicRole,
  type MemberSupportAction,
  type PlatformClinicDetail,
  type PlatformMember,
  type UpdateClinicAccountInput,
} from "@clinic/contracts"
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { platformApi } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatDate, formatDateTime, formatNumber, ROLE_LABELS } from "@/lib/format"
import {
  canManageClinics,
  canSupportUsers,
  FEATURE_LABELS,
  MEMBER_ACTION_LABELS,
  monthName,
  relativeDays,
  usePlatformMe,
  usePlatformTags,
} from "@/lib/platform"
import { cn } from "@/lib/utils"

// Clinic detail panels added with K-034: tags, onboarding, AI quota, modules,
// team support actions and internal notes.

function useAccountUpdate(clinicId: string, done?: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: UpdateClinicAccountInput) =>
      platformApi.patch(`/platform/clinics/${clinicId}/account`, input),
    onSuccess: async () => {
      if (done) toast.success(done)
      await queryClient.invalidateQueries({ queryKey: ["platform"] })
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
}

// --- tags --------------------------------------------------------------------

/** Internal labels ("pilot", "VIP"); not shown to the clinic. Any platform role. */
export function ClinicTags({ clinic }: { clinic: PlatformClinicDetail }) {
  const save = useAccountUpdate(clinic.id)
  const all = usePlatformTags().data ?? []
  const [open, setOpen] = useState(false)
  const [text, setText] = useState("")
  const set = (tags: string[]) => save.mutate({ tags })
  const add = (t: string) => {
    const tag = t.trim()
    if (!tag) return
    if (!clinic.tags.some((x) => x.toLocaleLowerCase("tr") === tag.toLocaleLowerCase("tr")))
      set([...clinic.tags, tag])
    setText("")
  }
  const suggestions = all.filter(
    (t) =>
      !clinic.tags.includes(t) &&
      (!text || t.toLocaleLowerCase("tr").includes(text.toLocaleLowerCase("tr"))),
  )

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {clinic.tags.map((t) => (
        <Badge key={t} variant="secondary" className="gap-1 pr-1">
          {t}
          <button
            type="button"
            className="rounded-sm opacity-70 hover:opacity-100"
            aria-label={`${t} etiketini kaldır`}
            disabled={save.isPending}
            onClick={() => set(clinic.tags.filter((x) => x !== t))}
          >
            <X className="size-3" />
          </button>
        </Badge>
      ))}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="sm" className="h-6 px-2 text-xs text-muted-foreground">
            <Tag className="size-3" /> Etiket
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-64 p-3" align="start">
          <form
            className="grid gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              add(text)
            }}
          >
            <Input
              autoFocus
              value={text}
              maxLength={30}
              placeholder="Yeni etiket"
              aria-label="Etiket"
              onChange={(e) => setText(e.target.value)}
            />
            {suggestions.length ? (
              <div className="flex flex-wrap gap-1">
                {suggestions.slice(0, 12).map((t) => (
                  <Badge
                    key={t}
                    asChild
                    variant="outline"
                    className="cursor-pointer hover:bg-accent"
                  >
                    <button type="button" onClick={() => add(t)}>
                      {t}
                    </button>
                  </Badge>
                ))}
              </div>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Yalnız platform ekibi görür. Enter ile ekleyin.
            </p>
          </form>
        </PopoverContent>
      </Popover>
    </div>
  )
}

// --- onboarding ----------------------------------------------------------------

export function OnboardingCard({ clinic }: { clinic: PlatformClinicDetail }) {
  const o = clinic.onboarding
  const steps = [
    { label: "Kaydoldu", at: clinic.createdAt },
    { label: "Ekip daveti", at: o.invitedStaffAt },
    { label: "İlk hasta", at: o.firstPatientAt },
    { label: "İlk randevu", at: o.firstAppointmentAt },
    { label: "İlk tahsilat", at: o.firstPaymentAt },
  ]
  const done = steps.filter((s) => s.at).length
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>Başlangıç adımları</CardTitle>
        <CardDescription>
          {done} / {steps.length} tamam
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="grid gap-2 text-sm">
          {steps.map((s) => (
            <li key={s.label} className="flex items-center gap-2">
              {s.at ? (
                <Check className="size-4 text-chart-2" />
              ) : (
                <Circle className="size-4 text-muted-foreground/50" />
              )}
              <span className={cn("flex-1", !s.at && "text-muted-foreground")}>{s.label}</span>
              <span className="text-xs text-muted-foreground">{s.at ? formatDate(s.at) : "—"}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  )
}

// --- AI quota ----------------------------------------------------------------------

export function AiCard({ clinic }: { clinic: PlatformClinicDetail }) {
  const manage = canManageClinics(usePlatformMe().data)
  const off = clinic.disabledFeatures.includes("assistant")
  const a = clinic.ai
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          AI asistan
          <Badge variant={clinic.aiAssistant && !off ? "default" : "outline"}>
            {off ? "Platformca kapalı" : clinic.aiAssistant ? "Açık" : "Kapalı"}
          </Badge>
        </CardTitle>
        <CardDescription>{monthName(a.month)}</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        <UsageBar tokens={a.tokens} requests={a.requests} limit={a.limit} />
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Aylık sınır</dt>
          <dd className="tabular-nums">
            {a.monthlyTokens === null ? (
              <>
                {a.defaultTokens ? formatNumber(a.defaultTokens) : "Sınırsız"}
                <span className="text-muted-foreground"> · varsayılan</span>
              </>
            ) : a.monthlyTokens === 0 ? (
              "Sınırsız"
            ) : (
              formatNumber(a.monthlyTokens)
            )}
          </dd>
          <dt className="text-muted-foreground">Bu ay ek</dt>
          <dd className="tabular-nums">
            {a.bonusTokens ? `+${formatNumber(a.bonusTokens)}` : "—"}
          </dd>
        </dl>
        {manage ? <QuotaDialog clinic={clinic} /> : null}
      </CardContent>
    </Card>
  )
}

function UsageBar({
  tokens,
  requests,
  limit,
}: {
  tokens: number
  requests: number
  limit: number
}) {
  const pct = limit ? Math.min(100, Math.round((tokens / limit) * 100)) : 0
  return (
    <div className="grid gap-2 text-sm">
      <span className="text-muted-foreground tabular-nums">
        {formatNumber(tokens)}
        {limit ? ` / ${formatNumber(limit)}` : ""} token · {formatNumber(requests)} istek
      </span>
      {limit ? (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full bg-primary", pct >= 90 && "bg-destructive")}
            style={{ width: `${pct}%` }}
          />
        </div>
      ) : null}
    </div>
  )
}

const MILLION = 1_000_000
/** Token counts are entered in millions ("2,5" → 2 500 000). */
const parseMillions = (v: string) => {
  const n = Number(v.replace(",", "."))
  return Number.isFinite(n) && n >= 0 ? Math.round(n * MILLION) : null
}
const toMillions = (n: number) => String(n / MILLION).replace(".", ",")

function QuotaDialog({ clinic }: { clinic: PlatformClinicDetail }) {
  const a = clinic.ai
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<"default" | "custom">(
    a.monthlyTokens === null ? "default" : "custom",
  )
  const [limit, setLimit] = useState(toMillions(a.monthlyTokens ?? a.defaultTokens))
  const [bonus, setBonus] = useState(toMillions(a.bonusTokens))
  const save = useAccountUpdate(clinic.id, "AI kotası güncellendi")
  const limitTokens = parseMillions(limit)
  const bonusTokens = parseMillions(bonus)
  const valid = bonusTokens !== null && (mode === "default" || limitTokens !== null)

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        className="justify-self-start"
        onClick={() => setOpen(true)}
      >
        Kotayı düzenle
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>AI kotası</DialogTitle>
            <DialogDescription>
              Sınır dolunca asistan ay sonuna kadar durur. Değişiklik kliniğin kayıt izinde görünür.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Field>
              <FieldLabel>Aylık sınır</FieldLabel>
              <ToggleGroup
                type="single"
                variant="outline"
                value={mode}
                onValueChange={(v) => v && setMode(v as "default" | "custom")}
              >
                <ToggleGroupItem value="default">
                  Varsayılan ({a.defaultTokens ? `${toMillions(a.defaultTokens)} M` : "sınırsız"})
                </ToggleGroupItem>
                <ToggleGroupItem value="custom">Kliniğe özel</ToggleGroupItem>
              </ToggleGroup>
            </Field>
            {mode === "custom" ? (
              <Field>
                <FieldLabel htmlFor="q-limit">Aylık token (milyon)</FieldLabel>
                <Input
                  id="q-limit"
                  inputMode="decimal"
                  value={limit}
                  onChange={(e) => setLimit(e.target.value)}
                />
                <FieldDescription>0 = sınırsız.</FieldDescription>
              </Field>
            ) : null}
            <Field>
              <FieldLabel htmlFor="q-bonus">Bu ay için ek token (milyon)</FieldLabel>
              <Input
                id="q-bonus"
                inputMode="decimal"
                value={bonus}
                onChange={(e) => setBonus(e.target.value)}
              />
              <FieldDescription>
                Yalnız {monthName(a.month)} için geçerli; ay dönünce kendiliğinden düşer.
              </FieldDescription>
            </Field>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Vazgeç
            </Button>
            <Button
              disabled={!valid || save.isPending}
              onClick={() =>
                save.mutate(
                  {
                    aiMonthlyTokens: mode === "default" ? null : limitTokens!,
                    aiBonusTokens: bonusTokens!,
                  },
                  { onSuccess: () => setOpen(false) },
                )
              }
            >
              Kaydet
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

// --- modules -------------------------------------------------------------------

export function ModulesCard({ clinic }: { clinic: PlatformClinicDetail }) {
  const manage = canManageClinics(usePlatformMe().data)
  const save = useAccountUpdate(clinic.id)
  const off = new Set(clinic.disabledFeatures)
  const toggle = (f: ClinicFeature, on: boolean) => {
    const next = CLINIC_FEATURES.filter((x) => (x === f ? !on : off.has(x)))
    save.mutate(
      { disabledFeatures: next },
      {
        onSuccess: () => toast.success(`${FEATURE_LABELS[f].title} ${on ? "açıldı" : "kapatıldı"}`),
      },
    )
  }
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>Modüller</CardTitle>
        <CardDescription>
          Kapalı modül klinik panelinde görünmez ve API reddeder; veriler silinmez.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {CLINIC_FEATURES.map((f) => (
          <Field key={f} orientation="horizontal">
            <Switch
              id={`mod-${f}`}
              checked={!off.has(f)}
              disabled={!manage || save.isPending}
              onCheckedChange={(v) => toggle(f, v)}
            />
            <FieldContent>
              <FieldLabel htmlFor={`mod-${f}`}>{FEATURE_LABELS[f].title}</FieldLabel>
              <FieldDescription>{FEATURE_LABELS[f].hint}</FieldDescription>
            </FieldContent>
          </Field>
        ))}
        {!manage ? (
          <p className="text-xs text-muted-foreground">
            Modül ve kota değişikliği yalnız platform sahibi ve muhasebe rolündedir.
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}

// --- team --------------------------------------------------------------------------

export function TeamCard({ clinic }: { clinic: PlatformClinicDetail }) {
  const support = canSupportUsers(usePlatformMe().data)
  return (
    <Card className="gap-3">
      <CardHeader>
        <CardTitle>Ekip</CardTitle>
        <CardDescription>
          Klinik personeli; hasta bilgisi burada yer almaz.
          {support ? " Hesap işlemleri kliniğin kayıt izinde görünür." : ""}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-2 sm:px-6">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Ad</TableHead>
              <TableHead>Rol</TableHead>
              <TableHead className="hidden sm:table-cell">2FA</TableHead>
              <TableHead className="hidden md:table-cell">Son giriş</TableHead>
              <TableHead className="hidden lg:table-cell">Eklenme</TableHead>
              {support ? <TableHead className="w-0" /> : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {clinic.members.map((m) => (
              <TableRow key={m.membershipId} className={cn(!m.isActive && "opacity-60")}>
                <TableCell className="max-w-56">
                  <div className="grid">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate font-medium">{m.fullName}</span>
                      {m.locked ? (
                        <Badge variant="destructive" className="shrink-0 px-1.5 text-[11px]">
                          Kilitli
                        </Badge>
                      ) : null}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">{m.email}</span>
                  </div>
                </TableCell>
                <TableCell>
                  {ROLE_LABELS[m.role as ClinicRole] ?? m.role}
                  {!m.isActive ? (
                    <span className="text-xs text-muted-foreground"> · pasif</span>
                  ) : null}
                </TableCell>
                <TableCell className="hidden sm:table-cell">
                  {m.totpEnabled ? (
                    <Check className="size-4 text-chart-2" aria-label="Açık" />
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell className="hidden text-muted-foreground md:table-cell">
                  {m.lastSeenAt ? relativeDays(m.lastSeenAt) : "Hiç"}
                </TableCell>
                <TableCell className="hidden text-muted-foreground lg:table-cell">
                  {formatDate(m.createdAt)}
                </TableCell>
                {support ? (
                  <TableCell>
                    <MemberMenu clinicId={clinic.id} member={m} />
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  )
}

function MemberMenu({ clinicId, member }: { clinicId: string; member: PlatformMember }) {
  const queryClient = useQueryClient()
  const [pending, setPending] = useState<MemberSupportAction | null>(null)
  const run = useMutation({
    mutationFn: (action: MemberSupportAction) =>
      platformApi.post(`/platform/clinics/${clinicId}/members/${member.membershipId}/${action}`),
    onSuccess: async (_, action) => {
      toast.success(MEMBER_ACTION_LABELS[action].done)
      await queryClient.invalidateQueries({ queryKey: ["platform"] })
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const actions: MemberSupportAction[] = [
    "password-reset",
    ...(member.locked ? (["unlock"] as const) : []),
    "revoke-sessions",
    ...(member.totpEnabled ? (["reset-2fa"] as const) : []),
  ]
  const canOwn = member.isActive && member.role !== "owner"

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`${member.fullName} için işlemler`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-56">
          {actions.map((a) => (
            <DropdownMenuItem key={a} onSelect={() => setPending(a)}>
              {MEMBER_ACTION_LABELS[a].title}
            </DropdownMenuItem>
          ))}
          {canOwn ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setPending("make-owner")}>
                {MEMBER_ACTION_LABELS["make-owner"].title}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={!!pending} onOpenChange={(o) => !o && setPending(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending ? MEMBER_ACTION_LABELS[pending].title : ""} · {member.fullName}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {pending ? MEMBER_ACTION_LABELS[pending].confirm : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction onClick={() => pending && run.mutate(pending)}>
              Onayla
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

// --- notes ---------------------------------------------------------------------------

export function NotesPanel({ clinicId }: { clinicId: string }) {
  const me = usePlatformMe().data
  const queryClient = useQueryClient()
  const key = ["platform", "notes", clinicId]
  const notes = useQuery({
    queryKey: key,
    queryFn: () => platformApi.get<ClinicNote[]>(`/platform/clinics/${clinicId}/notes`),
  })
  const [body, setBody] = useState("")
  const [pinned, setPinned] = useState(false)
  const refresh = () => queryClient.invalidateQueries({ queryKey: key })
  const add = useMutation({
    mutationFn: () => platformApi.post(`/platform/clinics/${clinicId}/notes`, { body, pinned }),
    onSuccess: async () => {
      setBody("")
      setPinned(false)
      await refresh()
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const pin = useMutation({
    mutationFn: (n: ClinicNote) =>
      platformApi.patch(`/platform/clinics/${clinicId}/notes/${n.id}`, { pinned: !n.pinned }),
    onSuccess: refresh,
    onError: (e) => toast.error(errorMessage(e)),
  })
  const remove = useMutation({
    mutationFn: (id: string) => platformApi.delete(`/platform/clinics/${clinicId}/notes/${id}`),
    onSuccess: refresh,
    onError: (e) => toast.error(errorMessage(e)),
  })

  return (
    <div className="grid gap-4">
      <Card className="gap-3">
        <CardContent className="grid gap-3">
          <Textarea
            value={body}
            maxLength={4000}
            placeholder="Görüşme, anlaşma, takip… Klinik bu notları görmez. Hasta bilgisi yazmayın."
            aria-label="Not"
            onChange={(e) => setBody(e.target.value)}
          />
          <div className="flex items-center justify-between gap-2">
            <Field orientation="horizontal" className="w-auto">
              <Checkbox
                id="note-pin"
                checked={pinned}
                onCheckedChange={(v) => setPinned(v === true)}
              />
              <FieldLabel htmlFor="note-pin" className="font-normal">
                Üste sabitle
              </FieldLabel>
            </Field>
            <Button size="sm" disabled={!body.trim() || add.isPending} onClick={() => add.mutate()}>
              <Plus /> Not ekle
            </Button>
          </div>
        </CardContent>
      </Card>
      {notes.isPending ? (
        <Skeleton className="h-24" />
      ) : !notes.data?.length ? (
        <p className="text-sm text-muted-foreground">Henüz not yok.</p>
      ) : (
        <ul className="grid gap-2">
          {notes.data.map((n) => (
            <li
              key={n.id}
              className={cn(
                "rounded-lg border p-3 text-sm",
                n.pinned && "border-primary/40 bg-primary/5",
              )}
            >
              <div className="flex items-start gap-2">
                <p className="min-w-0 flex-1 whitespace-pre-wrap break-words">{n.body}</p>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={n.pinned ? "Sabitlemeyi kaldır" : "Üste sabitle"}
                  onClick={() => pin.mutate(n)}
                >
                  {n.pinned ? <PinOff /> : <Pin />}
                </Button>
                {n.authorId === me?.id || me?.role === "owner" ? (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Notu sil"
                    onClick={() => remove.mutate(n.id)}
                  >
                    <Trash2 />
                  </Button>
                ) : null}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {n.authorName ?? "Silinmiş kullanıcı"} · {formatDateTime(n.createdAt)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
