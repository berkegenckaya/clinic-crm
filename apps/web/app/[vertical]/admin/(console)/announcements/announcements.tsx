"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Check, ChevronsUpDown, Megaphone, Plus, X } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import type { AnnouncementLevel, PlatformAnnouncement, PlatformClinicRow } from "@clinic/contracts"
import { ANNOUNCEMENT_LEVELS } from "@clinic/contracts"
import { PageHeader } from "@/components/page-header"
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
import { Card, CardContent } from "@/components/ui/card"
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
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
import { formatDateTime } from "@/lib/format"
import { ANNOUNCEMENT_LEVEL_LABELS, canSupportUsers, usePlatformMe } from "@/lib/platform"

const STATE: Record<
  PlatformAnnouncement["state"],
  { label: string; variant: "default" | "secondary" | "outline" }
> = {
  live: { label: "Yayında", variant: "default" },
  scheduled: { label: "Planlandı", variant: "secondary" },
  ended: { label: "Bitti", variant: "outline" },
}

/** Banners shown in the clinic panel (K-034). */
export function AnnouncementsPage() {
  const me = usePlatformMe().data
  const canEdit = canSupportUsers(me)
  const list = useQuery({
    queryKey: ["platform", "announcements"],
    queryFn: () => platformApi.get<PlatformAnnouncement[]>("/platform/announcements"),
  })

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Duyurular"
        description="Klinik panelinin üstünde bant olarak görünür. Kullanıcı kapatabilir; bitiş zamanında kendiliğinden kalkar."
        actions={canEdit ? <NewAnnouncement /> : null}
      />
      {list.isPending ? (
        <Skeleton className="h-60" />
      ) : !list.data?.length ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Megaphone />
            </EmptyMedia>
            <EmptyTitle>Henüz duyuru yok</EmptyTitle>
            <EmptyDescription>
              Bakım, yeni özellik ya da önemli bir bilgi için duyuru oluşturun.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Card className="py-2">
          <CardContent className="px-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Duyuru</TableHead>
                  <TableHead>Durum</TableHead>
                  <TableHead className="hidden md:table-cell">Hedef</TableHead>
                  <TableHead className="hidden lg:table-cell">Yayın</TableHead>
                  <TableHead className="w-0" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.map((a) => (
                  <TableRow key={a.id} className={a.state === "ended" ? "opacity-60" : undefined}>
                    <TableCell className="max-w-80">
                      <div className="grid">
                        <span className="truncate font-medium">{a.title}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {ANNOUNCEMENT_LEVEL_LABELS[a.level]}
                          {a.createdByName ? ` · ${a.createdByName}` : ""}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={STATE[a.state].variant}>{STATE[a.state].label}</Badge>
                    </TableCell>
                    <TableCell className="hidden max-w-56 md:table-cell">
                      <span className="block truncate text-muted-foreground">
                        {a.clinicIds ? a.clinicNames.join(", ") : "Tüm klinikler"}
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground lg:table-cell">
                      {formatDateTime(a.startsAt)}
                      {a.endsAt ? ` – ${formatDateTime(a.endsAt)}` : " · süresiz"}
                    </TableCell>
                    <TableCell>
                      {canEdit && a.state !== "ended" ? <EndButton announcement={a} /> : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function EndButton({ announcement }: { announcement: PlatformAnnouncement }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const end = useMutation({
    mutationFn: () => platformApi.post(`/platform/announcements/${announcement.id}/end`),
    onSuccess: async () => {
      toast.success("Duyuru kaldırıldı")
      await queryClient.invalidateQueries({ queryKey: ["platform", "announcements"] })
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        Bitir
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Duyuru şimdi kaldırılsın mı?</AlertDialogTitle>
            <AlertDialogDescription>
              “{announcement.title}” kliniklerin panelinden hemen kalkar; kayıt listede kalır.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction onClick={() => end.mutate()}>Bitir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

/** "2026-10-18T14:30" (local input) → ISO with offset. */
const toIso = (local: string) => (local ? new Date(local).toISOString() : undefined)

function NewAnnouncement() {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState("")
  const [body, setBody] = useState("")
  const [level, setLevel] = useState<AnnouncementLevel>("info")
  const [audience, setAudience] = useState<"all" | "some">("all")
  const [clinicIds, setClinicIds] = useState<string[]>([])
  const [startsAt, setStartsAt] = useState("")
  const [endsAt, setEndsAt] = useState("")

  const reset = () => {
    setTitle("")
    setBody("")
    setLevel("info")
    setAudience("all")
    setClinicIds([])
    setStartsAt("")
    setEndsAt("")
  }
  const save = useMutation({
    mutationFn: () =>
      platformApi.post("/platform/announcements", {
        title,
        body: body.trim() || undefined,
        level,
        clinicIds: audience === "some" ? clinicIds : null,
        startsAt: toIso(startsAt),
        endsAt: toIso(endsAt),
      }),
    onSuccess: async () => {
      toast.success("Duyuru oluşturuldu")
      setOpen(false)
      reset()
      await queryClient.invalidateQueries({ queryKey: ["platform", "announcements"] })
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const valid = title.trim().length >= 3 && (audience === "all" || clinicIds.length > 0)

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus /> Yeni duyuru
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Yeni duyuru</DialogTitle>
            <DialogDescription>
              Klinik panelinin üstünde görünür. Hasta bilgisi yazmayın.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4">
            <Field>
              <FieldLabel htmlFor="an-title">Başlık</FieldLabel>
              <Input
                id="an-title"
                value={title}
                maxLength={120}
                placeholder="Örn. Bu gece 23:00–23:30 arası bakım"
                onChange={(e) => setTitle(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="an-body">Açıklama (isteğe bağlı)</FieldLabel>
              <Textarea
                id="an-body"
                value={body}
                maxLength={1000}
                onChange={(e) => setBody(e.target.value)}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel>Tür</FieldLabel>
                <Select value={level} onValueChange={(v) => setLevel(v as AnnouncementLevel)}>
                  <SelectTrigger aria-label="Tür">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ANNOUNCEMENT_LEVELS.map((l) => (
                      <SelectItem key={l} value={l}>
                        {ANNOUNCEMENT_LEVEL_LABELS[l]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Kime</FieldLabel>
                <ToggleGroup
                  type="single"
                  variant="outline"
                  value={audience}
                  onValueChange={(v) => v && setAudience(v as "all" | "some")}
                >
                  <ToggleGroupItem value="all">Tümü</ToggleGroupItem>
                  <ToggleGroupItem value="some">Seçili klinikler</ToggleGroupItem>
                </ToggleGroup>
              </Field>
            </div>
            {audience === "some" ? (
              <ClinicMultiPicker value={clinicIds} onChange={setClinicIds} />
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="an-start">Başlangıç</FieldLabel>
                <Input
                  id="an-start"
                  type="datetime-local"
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                />
                <FieldDescription>Boş: hemen</FieldDescription>
              </Field>
              <Field>
                <FieldLabel htmlFor="an-end">Bitiş</FieldLabel>
                <Input
                  id="an-end"
                  type="datetime-local"
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                />
                <FieldDescription>Boş: elle bitirilene kadar</FieldDescription>
              </Field>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Vazgeç
            </Button>
            <Button disabled={!valid || save.isPending} onClick={() => save.mutate()}>
              Yayınla
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

function ClinicMultiPicker({
  value,
  onChange,
}: {
  value: string[]
  onChange: (ids: string[]) => void
}) {
  const [open, setOpen] = useState(false)
  const clinics = useQuery({
    queryKey: ["platform", "clinics"],
    queryFn: () => platformApi.get<PlatformClinicRow[]>("/platform/clinics"),
  })
  const byId = new Map((clinics.data ?? []).map((c) => [c.id, c]))
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id])

  return (
    <Field>
      <FieldLabel>Klinikler</FieldLabel>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="justify-between font-normal">
            {value.length ? `${value.length} klinik seçildi` : "Klinik seçin"}
            <ChevronsUpDown className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) p-0" align="start">
          <Command>
            <CommandInput placeholder="Klinik ya da etiket ara" />
            <CommandList>
              <CommandEmpty>Klinik bulunamadı.</CommandEmpty>
              {(clinics.data ?? []).map((c) => (
                <CommandItem
                  key={c.id}
                  value={`${c.name} ${c.tags.join(" ")} ${c.id}`}
                  onSelect={() => toggle(c.id)}
                >
                  <Check className={value.includes(c.id) ? "opacity-100" : "opacity-0"} />
                  <span className="truncate">{c.name}</span>
                  {c.tags.length ? (
                    <span className="ml-auto truncate text-xs text-muted-foreground">
                      {c.tags.join(", ")}
                    </span>
                  ) : null}
                </CommandItem>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {value.length ? (
        <div className="flex flex-wrap gap-1.5">
          {value.map((id) => (
            <Badge key={id} variant="secondary" className="gap-1 pr-1">
              {byId.get(id)?.name ?? "Klinik"}
              <button
                type="button"
                className="rounded-sm opacity-70 hover:opacity-100"
                aria-label="Kaldır"
                onClick={() => toggle(id)}
              >
                <X className="size-3" />
              </button>
            </Badge>
          ))}
        </div>
      ) : null}
    </Field>
  )
}
