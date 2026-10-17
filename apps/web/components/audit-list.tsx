"use client"

import { useQuery } from "@tanstack/react-query"
import { History } from "lucide-react"
import { ListPager, usePages } from "@/components/list-pager"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { api, qs } from "@/lib/api"
import { formatDateTime } from "@/lib/format"
import { actionLabel } from "@/lib/audit-labels"
import type { AuditEntry, Member } from "@/lib/types"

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
            <p className="text-sm">{actionLabel(e.action)}</p>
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
