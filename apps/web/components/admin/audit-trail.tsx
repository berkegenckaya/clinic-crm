"use client"

import { useInfiniteQuery } from "@tanstack/react-query"
import { History } from "lucide-react"
import Link from "next/link"
import type { PlatformAuditPage, PlatformAuditQuery } from "@clinic/contracts"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { platformApi, qs } from "@/lib/api"
import { actionLabel } from "@/lib/audit-labels"
import { formatDateTime } from "@/lib/format"

const ACTOR = {
  user: "Klinik",
  platform: "Platform",
  system: "Sistem",
  anonymous: "Anonim",
} as const

/** Non-sensitive meta worth showing (audit meta never holds PHI, K-008). */
function metaText(meta: Record<string, unknown>): string | null {
  if (typeof meta.reason === "string") return `Neden: ${meta.reason}`
  if (typeof meta.trialEndsAt === "string") return `Yeni bitiş: ${meta.trialEndsAt}`
  return null
}

type Filters = Pick<PlatformAuditQuery, "clinicId" | "actorType" | "platformOnly">

/** Audit trail across clinics (or one clinic), newest first, "Daha fazla" pages. */
export function AuditTrail({
  filters,
  showClinic = true,
}: {
  filters: Filters
  showClinic?: boolean
}) {
  const q = useInfiniteQuery({
    queryKey: ["platform", "audit", filters],
    queryFn: ({ pageParam }) =>
      platformApi.get<PlatformAuditPage>(
        `/platform/audit${qs({
          clinicId: filters.clinicId,
          actorType: filters.actorType,
          platformOnly: filters.platformOnly ? "true" : undefined,
          before: pageParam,
          limit: 30,
        })}`,
      ),
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (last) => last.next ?? undefined,
  })

  if (q.isPending) return <Skeleton className="h-64" />
  const rows = q.data?.pages.flatMap((p) => p.items) ?? []
  if (!rows.length)
    return (
      <Empty className="border">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <History />
          </EmptyMedia>
          <EmptyTitle>Kayıt yok</EmptyTitle>
          <EmptyDescription>Bu filtrelerle işlem kaydı bulunamadı.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    )

  return (
    <div className="grid gap-3">
      <ul className="divide-y rounded-lg border">
        {rows.map((e) => {
          const extra = metaText(e.meta)
          return (
            <li
              key={e.id}
              className="grid gap-1 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-4"
            >
              <time className="text-xs text-muted-foreground tabular-nums sm:pt-0.5">
                {formatDateTime(e.occurredAt)}
              </time>
              <div className="grid min-w-0 gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm">{actionLabel(e.action)}</span>
                  {e.actorType === "platform" ? (
                    <Badge variant="outline" className="h-5 px-1.5 text-[10px]">
                      Platform
                    </Badge>
                  ) : null}
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  {e.actorName ?? ACTOR[e.actorType]}
                  {showClinic && e.clinicId ? (
                    <>
                      {" · "}
                      <Link
                        href={`/admin/clinics/${e.clinicId}`}
                        className="underline-offset-4 hover:underline"
                      >
                        {e.clinicName ?? "Klinik"}
                      </Link>
                    </>
                  ) : null}
                  {extra ? ` · ${extra}` : ""}
                </p>
              </div>
            </li>
          )
        })}
      </ul>
      {q.hasNextPage ? (
        <Button
          variant="outline"
          className="justify-self-center"
          disabled={q.isFetchingNextPage}
          onClick={() => q.fetchNextPage()}
        >
          {q.isFetchingNextPage ? <Spinner /> : null} Daha fazla
        </Button>
      ) : null}
    </div>
  )
}
