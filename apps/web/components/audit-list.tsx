"use client"

import { useQuery } from "@tanstack/react-query"
import { History } from "lucide-react"
import { ListPager, usePages } from "@/components/list-pager"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { api, qs } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import type { AuditEntry, Member } from "@/lib/types"

const ACTION_LABELS: Record<string, string> = {
  "clinic.signup": "Klinik hesabı oluşturuldu",
  "clinic.update": "Klinik bilgileri güncellendi",
  "branch.create": "Şube eklendi",
  "branch.update": "Şube güncellendi",
  "unit.create": "Ünit eklendi",
  "unit.update": "Ünit güncellendi",
  "member.update": "Ekip üyesi güncellendi",
  "invitation.create": "Davet gönderildi",
  "invitation.accept": "Davet kabul edildi",
  "patient.create": "Hasta kaydı oluşturuldu",
  "patient.update": "Hasta bilgileri güncellendi",
  "patient.view": "Hasta kartı görüntülendi",
  "patient.delete": "Hasta kaydı silindi",
  "appointment.create": "Randevu oluşturuldu",
  "appointment.update": "Randevu güncellendi",
  "appointment.delete": "Randevu silindi",
  "finding.create": "Diş bulgusu eklendi",
  "finding.update": "Diş bulgusu güncellendi",
  "finding.delete": "Diş bulgusu silindi",
  "treatment_plan.create": "Tedavi planı oluşturuldu",
  "treatment_plan.update": "Tedavi planı güncellendi",
  "treatment_plan.delete": "Tedavi planı silindi",
  "treatment_plan.items_add": "Plana tedavi eklendi",
  "treatment_plan.item_update": "Plan kalemi güncellendi",
  "treatment_plan.item_delete": "Plan kalemi silindi",
  "catalog.create": "Kataloğa tedavi eklendi",
  "catalog.update": "Katalog güncellendi",
  "catalog.delete": "Katalogdan tedavi silindi",
  "catalog.load_defaults": "Varsayılan tedavi kataloğu yüklendi",
  "treatment_plan.discount": "Plana indirim uygulandı",
  "payment.create": "Tahsilat alındı",
  "payment.refund": "İade yapıldı",
  "payment.cancel": "Tahsilat / iade iptal edildi",
  "installment_plan.create": "Taksit planı oluşturuldu",
  "installment_plan.cancel": "Taksit planı kaldırıldı",
  "expense.create": "Gider eklendi",
  "expense.update": "Gider güncellendi",
  "expense.delete": "Gider silindi",
  "commission.update": "Hakediş oranı değişti",
  "patient.export": "Belge yazdırıldı / dışa aktarıldı",
  "list.export": "Liste Excel'e aktarıldı",
  "anamnesis.view": "Anamnez görüntülendi",
  "anamnesis.record": "Anamnez kaydedildi",
  "support.grant": "Destek erişimi verildi",
  "support.revoke": "Destek erişimi kaldırıldı",
  "support.patients_list": "Destek ekibi hasta listesini görüntüledi",
  "user.locked": "Hesap hatalı girişler nedeniyle kilitlendi",
  "user.password_reset": "Şifre sıfırlandı",
  "user.totp_enabled": "İki adımlı doğrulama açıldı",
}

const ACTOR_LABELS = { platform: "Destek ekibi", system: "Sistem", anonymous: "Anonim" } as const

/** Audit trail of the clinic, or of one patient. Requires audit.read. */
export function AuditList({ patientId }: { patientId?: string }) {
  const audit = useQuery({
    queryKey: ["audit", patientId ?? "all"],
    queryFn: () => api.get<AuditEntry[]>(`/audit${qs({ patientId })}`),
  })
  const members = useQuery({ queryKey: ["members"], queryFn: () => api.get<Member[]>("/members") })
  const nameOf = (e: AuditEntry) =>
    e.actorType === "user"
      ? (members.data?.find((m) => m.userId === e.actorId)?.fullName ?? "Kullanıcı")
      : ACTOR_LABELS[e.actorType]
  const pager = usePages(audit.data, 15)

  if (audit.isPending) {
    return (
      <div className="grid gap-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-12" />
        ))}
      </div>
    )
  }
  if (!audit.data?.length) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <History />
          </EmptyMedia>
          <EmptyTitle>Kayıt yok</EmptyTitle>
          <EmptyDescription>Henüz kayıtlı bir işlem bulunmuyor.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )
  }

  return (
    <div>
      <ol className="relative grid gap-4 border-l pl-5">
        {pager.rows.map((e) => (
          <li key={`${e.id}-${e.occurredAt}`} className="relative">
            <span className="absolute top-1.5 -left-[1.6rem] size-2.5 rounded-full border-2 border-background bg-primary" />
            <p className="text-sm">{ACTION_LABELS[e.action] ?? e.action}</p>
            <p className="text-xs text-muted-foreground">
              {nameOf(e)} · {formatDateTime(e.occurredAt)}
            </p>
          </li>
        ))}
      </ol>
      <ListPager {...pager} />
    </div>
  )
}
