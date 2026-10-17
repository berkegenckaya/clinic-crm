"use client"

import { ChevronRight, LifeBuoy } from "lucide-react"
import Link from "next/link"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { formatDateTime } from "@/lib/format"
import { timeLeft, useActiveGrants } from "@/lib/platform"

export function SupportGrants() {
  const grants = useActiveGrants()
  return (
    <div className="grid gap-6">
      <PageHeader
        title="Destek erişimi"
        description="Klinik sahibinin verdiği süreli izinler. İzin olmadan hasta verisi görülemez; her görüntüleme kliniğin kayıt izine yazılır."
      />
      {grants.isPending ? (
        <Skeleton className="h-40" />
      ) : !grants.data?.length ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <LifeBuoy />
            </EmptyMedia>
            <EmptyTitle>Geçerli izin yok</EmptyTitle>
            <EmptyDescription>
              Klinik sahibi Klinik ayarları → Güvenlik bölümünden süreli destek erişimi verdiğinde
              burada görünür.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Card className="py-2">
          <CardContent className="px-2">
            <ul className="divide-y">
              {grants.data.map((g) => (
                <li key={g.id}>
                  <Link
                    href={`/admin/support/${g.clinicId}`}
                    className="flex items-center gap-3 rounded-md px-3 py-3 hover:bg-muted/50"
                  >
                    <div className="grid min-w-0 flex-1 gap-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate font-medium">{g.clinicName}</span>
                        <Badge variant={g.scope === "write" ? "default" : "secondary"}>
                          {g.scope === "write" ? "Okuma + yazma" : "Yalnız okuma"}
                        </Badge>
                      </div>
                      <span className="truncate text-xs text-muted-foreground">
                        {g.reason ?? "Neden belirtilmedi"}
                      </span>
                    </div>
                    <div className="hidden text-right text-xs text-muted-foreground sm:grid">
                      <span>{timeLeft(g.expiresAt)}</span>
                      <span>{formatDateTime(g.expiresAt)}</span>
                    </div>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </Link>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
