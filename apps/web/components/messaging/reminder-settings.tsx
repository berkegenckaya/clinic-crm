"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import { reminderRule } from "@clinic/contracts"
import { useId, useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { useVertical } from "@/components/vertical-provider"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import type { Clinic } from "@/lib/types"

const inRange = (v: number, max: number) => Number.isInteger(v) && v >= 1 && v <= max

/** Repeat rule for unanswered reminders (V2.1), shared by every "come back" list. */
export function ReminderSettings({ clinic, canEdit }: { clinic: Clinic; canEdit: boolean }) {
  const queryClient = useQueryClient()
  const vertical = useVertical()
  const uid = useId()
  const saved = reminderRule(clinic.settings)
  const [days, setDays] = useState(String(saved.repeatDays))
  const [max, setMax] = useState(String(saved.maxCount))
  const d = Number(days)
  const m = Number(max)
  const valid = inRange(d, 60) && inRange(m, 5)
  const save = useMutation({
    mutationFn: () =>
      api.patch<Clinic>("/clinic", {
        settings: { reminderRepeatDays: d, reminderMaxCount: m },
      }),
    onSuccess: (c) => {
      queryClient.setQueryData(["clinic"], c)
      queryClient.invalidateQueries({ queryKey: ["messages"] })
      queryClient.invalidateQueries({ queryKey: ["vaccinations"] })
      toast.success("Tekrar hatırlatma kuralı kaydedildi")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  return (
    <Card>
      <CardHeader>
        <CardTitle>Tekrar hatırlatma</CardTitle>
        <CardDescription>
          Hatırlatma gönderilip randevu alınmazsa, bu kadar gün sonra kişi yeniden &quot;tekrar
          hatırlat&quot; olarak listelenir. En çok hatırlatma sayısına ulaşınca &quot;dönüş
          yok&quot; sayılır. {vertical === "vet" ? "Aşılar, " : ""}Gelmeyenler ve Kontrol zamanı
          listelerinde geçerlidir.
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
            <FieldLabel htmlFor={`${uid}-days`}>Kaç gün sonra</FieldLabel>
            <Input
              id={`${uid}-days`}
              type="number"
              min={1}
              max={60}
              value={days}
              disabled={!canEdit}
              aria-invalid={!inRange(d, 60)}
              onChange={(e) => setDays(e.target.value)}
            />
          </Field>
          <Field className="w-32">
            <FieldLabel htmlFor={`${uid}-max`}>En çok kaç kez</FieldLabel>
            <Input
              id={`${uid}-max`}
              type="number"
              min={1}
              max={5}
              value={max}
              disabled={!canEdit}
              aria-invalid={!inRange(m, 5)}
              onChange={(e) => setMax(e.target.value)}
            />
          </Field>
          {canEdit ? (
            <Button
              type="submit"
              variant="outline"
              disabled={
                !valid || (d === saved.repeatDays && m === saved.maxCount) || save.isPending
              }
            >
              {save.isPending ? <Spinner /> : null} Kaydet
            </Button>
          ) : null}
        </form>
      </CardContent>
    </Card>
  )
}
