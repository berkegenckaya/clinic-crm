"use client"

import { useQuery } from "@tanstack/react-query"
import { Building2, Search } from "lucide-react"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import type { ClinicStatus, PlatformClinicRow } from "@clinic/contracts"
import { ClinicStatusBadge } from "@/components/admin/clinic-status"
import { ListPager, usePages } from "@/components/list-pager"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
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
import { platformApi } from "@/lib/api"
import { daysUntil, formatDate } from "@/lib/format"
import { CLINIC_STATUS_LABELS, relativeDays, usePlatformTags } from "@/lib/platform"

const STATUSES = Object.keys(CLINIC_STATUS_LABELS) as ClinicStatus[]

export function ClinicList() {
  const router = useRouter()
  const [query, setQuery] = useState("")
  const [status, setStatus] = useState<ClinicStatus | "all">("all")
  const [tag, setTag] = useState<string>("all")
  const tags = usePlatformTags().data ?? []
  const clinics = useQuery({
    queryKey: ["platform", "clinics"],
    queryFn: () => platformApi.get<PlatformClinicRow[]>("/platform/clinics"),
  })

  const rows = useMemo(() => {
    const q = query.trim().toLocaleLowerCase("tr")
    return (clinics.data ?? []).filter(
      (c) =>
        (status === "all" || c.status === status) &&
        (tag === "all" || c.tags.includes(tag)) &&
        (!q ||
          [c.name, c.slug, c.ownerName, c.ownerEmail, ...c.tags].some((v) =>
            v?.toLocaleLowerCase("tr").includes(q),
          )),
    )
  }, [clinics.data, query, status, tag])
  const pager = usePages(rows, 20)

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Klinikler"
        description="Kayıtlı klinikler, sahipleri ve son kullanım. Ayrıntı için satıra tıklayın."
      />
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-8"
            placeholder="Klinik, sahip, e-posta"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Klinik ara"
          />
        </div>
        <Select value={status} onValueChange={(v) => setStatus(v as ClinicStatus | "all")}>
          <SelectTrigger className="w-40" aria-label="Durum">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm durumlar</SelectItem>
            {STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {CLINIC_STATUS_LABELS[s]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {tags.length ? (
          <Select value={tag} onValueChange={setTag}>
            <SelectTrigger className="w-40" aria-label="Etiket">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tüm etiketler</SelectItem>
              {tags.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        ) : null}
        {clinics.data ? (
          <span className="text-sm text-muted-foreground sm:ml-auto">
            {rows.length} / {clinics.data.length} klinik
          </span>
        ) : null}
      </div>

      {clinics.isPending ? (
        <Skeleton className="h-72" />
      ) : !rows.length ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Building2 />
            </EmptyMedia>
            <EmptyTitle>Klinik bulunamadı</EmptyTitle>
            <EmptyDescription>Aramayı ya da filtreleri değiştirin.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <Card className="py-2">
          <CardContent className="px-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Klinik</TableHead>
                  <TableHead>Durum</TableHead>
                  <TableHead className="hidden md:table-cell">Deneme bitişi</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Üye</TableHead>
                  <TableHead className="hidden lg:table-cell">Son kullanım</TableHead>
                  <TableHead className="hidden lg:table-cell">Kayıt</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pager.rows.map((c) => (
                  <TableRow
                    key={c.id}
                    className="cursor-pointer"
                    onClick={() => router.push(`/admin/clinics/${c.id}`)}
                  >
                    <TableCell className="max-w-64">
                      <div className="grid">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate font-medium">{c.name}</span>
                          {c.tags.map((t) => (
                            <Badge
                              key={t}
                              variant="outline"
                              className="shrink-0 px-1.5 text-[11px]"
                            >
                              {t}
                            </Badge>
                          ))}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">
                          {c.ownerName ?? "Sahip yok"}
                          {c.ownerEmail ? ` · ${c.ownerEmail}` : ""}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <ClinicStatusBadge status={c.status} />
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {c.trialEndsAt && c.status === "trial" ? (
                        <span className="tabular-nums">
                          {formatDate(c.trialEndsAt)}
                          <span className="text-muted-foreground">
                            {" "}
                            · {daysUntil(c.trialEndsAt)} gün
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {c.memberCount}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground lg:table-cell">
                      {relativeDays(c.lastActivityAt)}
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground lg:table-cell">
                      {formatDate(c.createdAt)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="px-2 pb-1">
              <ListPager {...pager} />
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
