"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { EXAM_CATALOG_NAME } from "@clinic/contracts"
import { useId } from "react"
import { toast } from "sonner"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { formatMoney, type CatalogItem } from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import type { Clinic } from "@/lib/types"

const NONE = "none"

/** Klinik ayarları → Hizmet kataloğu (vet): the service a new examination charges (K-051). */
export function ExamFeeSettings({ clinic }: { clinic: Clinic }) {
  const uid = useId()
  const queryClient = useQueryClient()
  const canEdit = useCan("clinic.settings.manage")
  const catalog = useQuery({
    queryKey: ["treatment-catalog"],
    queryFn: () => api.get<CatalogItem[]>("/treatment-catalog"),
  })
  const active = (catalog.data ?? []).filter((c) => c.isActive)
  const setting = clinic.settings.examCatalogId
  const value =
    setting === null
      ? NONE
      : (setting ?? active.find((c) => c.name === EXAM_CATALOG_NAME)?.id ?? NONE)
  const save = useMutation({
    mutationFn: (v: string) =>
      api.patch<Clinic>("/clinic", { settings: { examCatalogId: v === NONE ? null : v } }),
    onSuccess: (c) => {
      queryClient.setQueryData(["clinic"], c)
      toast.success("Muayene ücreti kaydedildi")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <Card>
      <CardHeader>
        <CardTitle>Muayene ücreti</CardTitle>
        <CardDescription>
          Yeni muayene kaydedilince bu hizmet Hizmetler&apos;e yapıldı olarak eklenir (muayene
          penceresinde kaldırılabilir). Fiyatı aşağıdaki katalogdan gelir.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Field className="sm:max-w-sm">
          <FieldLabel htmlFor={`${uid}-exam`}>Hizmet</FieldLabel>
          <Select
            value={catalog.data ? value : undefined}
            onValueChange={(v) => save.mutate(v)}
            disabled={!canEdit || save.isPending}
          >
            <SelectTrigger id={`${uid}-exam`} className="w-full">
              <SelectValue placeholder="Yükleniyor…" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>Ücret yazılmasın</SelectItem>
              <SelectSeparator />
              {active.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                  {c.price != null ? ` · ${formatMoney(c.price)}` : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </CardContent>
    </Card>
  )
}
