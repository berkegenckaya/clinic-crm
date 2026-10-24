"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  SPECIES,
  VACCINE_KINDS,
  type Species,
  type VaccineKind,
  type VaccineType,
} from "@clinic/contracts"
import { Pencil, Plus, Trash2 } from "lucide-react"
import { useId, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { formatMoney, type CatalogItem } from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import type { Clinic } from "@/lib/types"
import { scheduleText, SPECIES_LABELS, speciesList, VACCINE_KIND_LABELS } from "@/lib/vet"
import { PackageSettings } from "./package-settings"
import { VACCINE_TYPES_KEY } from "./vaccination-dialog"

const ALL_KEY = [...VACCINE_TYPES_KEY, "all"]
const NONE = "__none"
const DEFAULT_REMINDER_DAYS = 7

/**
 * Klinik ayarları → "Aşılar" (vet, K-046): reminder lead time, the list of
 * vaccines and other applications (K-050) and the packages sold.
 */
export function VaccineSettings({ clinic }: { clinic: Clinic }) {
  const canEdit = useCan("clinic.settings.manage")
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState<VaccineType | "new" | null>(null)
  const types = useQuery({
    queryKey: ALL_KEY,
    queryFn: () => api.get<VaccineType[]>("/vaccine-types?includeInactive=true"),
  })
  const catalog = useQuery({
    queryKey: ["treatment-catalog"],
    queryFn: () => api.get<CatalogItem[]>("/treatment-catalog"),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: VACCINE_TYPES_KEY })
  const toggle = useMutation({
    mutationFn: (t: VaccineType) => api.patch(`/vaccine-types/${t.id}`, { isActive: !t.isActive }),
    onSuccess: refresh,
    onError: (e) => toast.error(errorMessage(e)),
  })
  const catalogName = (id: string | null) => catalog.data?.find((c) => c.id === id)?.name

  return (
    <div className="grid gap-4">
      <ReminderDays clinic={clinic} canEdit={canEdit} />
      <Card>
        <CardHeader>
          <CardTitle>Aşı ve uygulama listesi</CardTitle>
          <CardDescription>
            Seri ve tekrar aralıkları sonraki doz tarihini belirler. Bağlı hizmet, uygulama
            yapılınca hesaba yansıyan fiyattır (Hizmet kataloğu). Stoktaki ürünler Stok → ürün
            kartından bir türe bağlanır.
          </CardDescription>
          {canEdit ? (
            <CardAction>
              <Button size="sm" onClick={() => setEditing("new")}>
                <Plus /> Ekle
              </Button>
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {types.isPending ? (
            <Skeleton className="h-48" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Ad</TableHead>
                  <TableHead className="hidden sm:table-cell">Takvim</TableHead>
                  <TableHead className="hidden md:table-cell">Bağlı hizmet</TableHead>
                  <TableHead className="w-16">Aktif</TableHead>
                  {canEdit ? <TableHead className="w-10" /> : null}
                </TableRow>
              </TableHeader>
              <TableBody>
                {(types.data ?? []).map((t) => (
                  <TableRow key={t.id} className={t.isActive ? undefined : "text-muted-foreground"}>
                    <TableCell className="whitespace-normal">
                      <span className="font-medium">{t.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {VACCINE_KIND_LABELS[t.kind]} · {speciesList(t.species)}
                      </span>
                      <span className="block text-xs text-muted-foreground sm:hidden">
                        {scheduleText(t)}
                      </span>
                    </TableCell>
                    <TableCell className="hidden whitespace-normal sm:table-cell">
                      {scheduleText(t)}
                    </TableCell>
                    <TableCell className="hidden whitespace-normal md:table-cell">
                      {t.catalogId ? (
                        <>
                          {catalogName(t.catalogId) ?? "—"}
                          <span className="block text-xs text-muted-foreground tabular-nums">
                            {t.price != null ? formatMoney(t.price) : "Fiyat yok"}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">Ücretlendirilmez</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Switch
                        checked={t.isActive}
                        disabled={!canEdit || toggle.isPending}
                        onCheckedChange={() => toggle.mutate(t)}
                        aria-label={`${t.name} aktif`}
                      />
                    </TableCell>
                    {canEdit ? (
                      <TableCell>
                        <Button
                          size="icon"
                          variant="ghost"
                          aria-label={`${t.name} düzenle`}
                          onClick={() => setEditing(t)}
                        >
                          <Pencil />
                        </Button>
                      </TableCell>
                    ) : null}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      <PackageSettings canEdit={canEdit} catalog={(catalog.data ?? []).filter((c) => c.isActive)} />
      {editing ? (
        <VaccineTypeDialog
          key={editing === "new" ? "new" : editing.id}
          type={editing === "new" ? null : editing}
          catalog={(catalog.data ?? []).filter((c) => c.isActive)}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      ) : null}
    </div>
  )
}

function ReminderDays({ clinic, canEdit }: { clinic: Clinic; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const uid = useId()
  const saved = clinic.settings.vaccineReminderDays ?? DEFAULT_REMINDER_DAYS
  const [days, setDays] = useState(String(saved))
  const n = Number(days)
  const valid = Number.isInteger(n) && n >= 1 && n <= 30
  const save = useMutation({
    mutationFn: () => api.patch<Clinic>("/clinic", { settings: { vaccineReminderDays: n } }),
    onSuccess: (c) => {
      queryClient.setQueryData(["clinic"], c)
      queryClient.invalidateQueries({ queryKey: ["messages"] })
      toast.success("Hatırlatma süresi kaydedildi")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <Card>
      <CardHeader>
        <CardTitle>Aşı hatırlatması</CardTitle>
        <CardDescription>
          Sonraki doza bu kadar gün kala hayvan İletişim → Hatırlatmalar → &quot;Aşı zamanı&quot;
          listesine düşer; 60 güne kadar gecikenler de listede kalır.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid) save.mutate()
          }}
        >
          <Field className="w-32">
            <FieldLabel htmlFor={`${uid}-days`}>Kaç gün önce</FieldLabel>
            <Input
              id={`${uid}-days`}
              type="number"
              min={1}
              max={30}
              value={days}
              disabled={!canEdit}
              aria-invalid={!valid}
              onChange={(e) => setDays(e.target.value)}
            />
          </Field>
          {canEdit ? (
            <Button
              type="submit"
              variant="outline"
              disabled={!valid || n === saved || save.isPending}
            >
              {save.isPending ? <Spinner /> : null} Kaydet
            </Button>
          ) : null}
        </form>
      </CardContent>
    </Card>
  )
}

const optionalDays = (v: string) => (v.trim() === "" ? null : Number(v))
const validDays = (v: number | null, max: number) =>
  v === null || (Number.isInteger(v) && v >= 1 && v <= max)

function VaccineTypeDialog({
  type,
  catalog,
  onClose,
  onSaved,
}: {
  type: VaccineType | null
  catalog: CatalogItem[]
  onClose: () => void
  onSaved: () => void
}) {
  const uid = useId()
  const [name, setName] = useState(type?.name ?? "")
  const [kind, setKind] = useState<VaccineKind>(type?.kind ?? "vaccine")
  const [species, setSpecies] = useState<Species[]>(type?.species ?? [])
  const [doses, setDoses] = useState(String(type?.seriesDoses ?? 1))
  const [interval, setIntervalText] = useState(String(type?.seriesIntervalDays ?? 21))
  const [booster, setBooster] = useState(type ? String(type.boosterDays ?? "") : "365")
  const [catalogId, setCatalogId] = useState(type?.catalogId ?? NONE)
  const [busy, setBusy] = useState(false)
  const seriesDoses = Number(doses)
  const intervalDays = optionalDays(interval)
  const boosterDays = optionalDays(booster)
  const valid =
    !!name.trim() &&
    (seriesDoses === 1 || (intervalDays !== null && validDays(intervalDays, 365))) &&
    validDays(boosterDays, 1825)

  async function run(fn: () => Promise<unknown>, ok: string) {
    setBusy(true)
    try {
      await fn()
      toast.success(ok)
      onSaved()
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  const body = {
    name: name.trim(),
    kind,
    species,
    seriesDoses,
    seriesIntervalDays: seriesDoses > 1 ? intervalDays : null,
    boosterDays,
    catalogId: catalogId === NONE ? null : catalogId,
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{type ? "Uygulamayı düzenle" : "Aşı / uygulama ekle"}</DialogTitle>
          <DialogDescription>
            Değişiklik yeni kayıtlara uygulanır; geçmiş kayıtların tarihleri değişmez.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor={`${uid}-name`}>Ad</FieldLabel>
            <Input
              id={`${uid}-name`}
              value={name}
              maxLength={120}
              placeholder="Örn. Karma (kedi), Ağrı kesici"
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={`${uid}-kind`}>Tür</FieldLabel>
            <Select value={kind} onValueChange={(v) => setKind(v as VaccineKind)}>
              <SelectTrigger id={`${uid}-kind`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VACCINE_KINDS.map((k) => (
                  <SelectItem key={k} value={k}>
                    {VACCINE_KIND_LABELS[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldDescription>İlaç ve işlemler aşı karnesine yazılmaz.</FieldDescription>
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel>Hayvan türleri</FieldLabel>
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {SPECIES.map((s) => (
                <label key={s} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={species.includes(s)}
                    onCheckedChange={(c) =>
                      setSpecies((cur) => (c === true ? [...cur, s] : cur.filter((x) => x !== s)))
                    }
                  />
                  {SPECIES_LABELS[s]}
                </label>
              ))}
            </div>
            <FieldDescription>Hiçbiri seçilmezse tüm türlerde önerilir.</FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor={`${uid}-doses`}>İlk seri</FieldLabel>
            <Select value={doses} onValueChange={setDoses}>
              <SelectTrigger id={`${uid}-doses`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n === 1 ? "Tek doz" : `${n} doz`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {seriesDoses > 1 ? (
            <Field>
              <FieldLabel htmlFor={`${uid}-interval`}>Doz aralığı (gün)</FieldLabel>
              <Input
                id={`${uid}-interval`}
                type="number"
                min={1}
                max={365}
                value={interval}
                aria-invalid={intervalDays === null || !validDays(intervalDays, 365)}
                onChange={(e) => setIntervalText(e.target.value)}
              />
            </Field>
          ) : null}
          <Field className={seriesDoses > 1 ? "sm:col-span-2" : undefined}>
            <FieldLabel htmlFor={`${uid}-booster`}>Tekrar aralığı (gün)</FieldLabel>
            <Input
              id={`${uid}-booster`}
              type="number"
              min={1}
              max={1825}
              placeholder="Tekrar yok"
              value={booster}
              aria-invalid={!validDays(boosterDays, 1825)}
              onChange={(e) => setBooster(e.target.value)}
            />
            <FieldDescription>
              {seriesDoses > 1 ? "Seri bitince" : "Her dozdan sonra"}; boş bırakılırsa hatırlatma
              yapılmaz.
            </FieldDescription>
          </Field>
          <Field className="sm:col-span-2">
            <FieldLabel htmlFor={`${uid}-catalog`}>Bağlı hizmet</FieldLabel>
            <Select value={catalogId} onValueChange={setCatalogId}>
              <SelectTrigger id={`${uid}-catalog`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Ücretlendirilmez</SelectItem>
                {catalog.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                    {c.price != null ? ` · ${formatMoney(c.price)}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </div>
        <DialogFooter className="sm:justify-between">
          {type ? (
            <Button
              variant="ghost"
              className="text-destructive hover:text-destructive"
              disabled={busy}
              onClick={() => run(() => api.delete(`/vaccine-types/${type.id}`), "Silindi")}
            >
              <Trash2 /> Sil
            </Button>
          ) : (
            <span />
          )}
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose}>
              Vazgeç
            </Button>
            <Button
              disabled={!valid || busy}
              onClick={() =>
                run(
                  () =>
                    type
                      ? api.patch(`/vaccine-types/${type.id}`, body)
                      : api.post("/vaccine-types", body),
                  type ? "Güncellendi" : "Eklendi",
                )
              }
            >
              {busy ? <Spinner /> : null} Kaydet
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
