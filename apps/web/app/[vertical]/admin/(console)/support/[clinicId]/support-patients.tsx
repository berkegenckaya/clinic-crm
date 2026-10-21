"use client"

import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { ArrowLeft, Eye, Search, Users } from "lucide-react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { useDeferredValue, useState } from "react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ApiError, platformApi, qs } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatDate, formatPhone, GENDER_LABELS, SOURCE_LABELS } from "@/lib/format"
import { timeLeft, useActiveGrants } from "@/lib/platform"
import type { Page, Patient, PatientListItem } from "@/lib/types"

/**
 * Read-only patient lookup under a clinic's support grant (K-007). Every list
 * and every opened record is written to that clinic's audit trail.
 */
export function SupportPatients() {
  const { clinicId } = useParams<{ clinicId: string }>()
  const grant = useActiveGrants().data?.find((g) => g.clinicId === clinicId)
  const [query, setQuery] = useState("")
  const q = useDeferredValue(query.trim())
  const [openId, setOpenId] = useState<string | null>(null)

  const list = useInfiniteQuery({
    queryKey: ["platform", "support", clinicId, q],
    queryFn: ({ pageParam }) =>
      platformApi.get<Page<PatientListItem>>(
        `/platform/support/${clinicId}/patients${qs({ q, cursor: pageParam, limit: 25 })}`,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
  })
  const rows = list.data?.pages.flatMap((p) => p.items) ?? []
  const noGrant = list.error instanceof ApiError && list.error.code === "NO_SUPPORT_GRANT"

  return (
    <div className="grid gap-6">
      <div className="grid gap-3">
        <Link
          href="/admin/support"
          className="inline-flex items-center gap-1 justify-self-start text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" /> Destek erişimi
        </Link>
        <div className="grid gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            {grant?.clinicName ?? "Klinik"} · Hastalar
          </h1>
          <p className="text-sm text-muted-foreground">
            Yalnız okuma.{grant ? ` İzin: ${timeLeft(grant.expiresAt)}.` : ""} Görüntülemeleriniz
            kliniğin kayıt izine yazılır.
          </p>
        </div>
      </div>

      {noGrant ? (
        <Alert>
          <AlertDescription>
            Bu klinik için geçerli bir destek izni yok ya da süresi doldu.
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-8"
              placeholder="Ad, telefon, dosya no"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Hasta ara"
            />
          </div>
          {list.isPending ? (
            <Skeleton className="h-64" />
          ) : list.error ? (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(list.error)}</AlertDescription>
            </Alert>
          ) : !rows.length ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Users />
                </EmptyMedia>
                <EmptyTitle>Hasta bulunamadı</EmptyTitle>
                <EmptyDescription>Aramayı değiştirin.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <Card className="py-2">
              <CardContent className="px-2">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-20">Dosya</TableHead>
                      <TableHead>Ad soyad</TableHead>
                      <TableHead className="hidden sm:table-cell">Telefon</TableHead>
                      <TableHead className="w-12" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((p) => (
                      <TableRow
                        key={p.id}
                        className="cursor-pointer"
                        onClick={() => setOpenId(p.id)}
                      >
                        <TableCell className="text-muted-foreground tabular-nums">
                          #{p.fileNo}
                        </TableCell>
                        <TableCell className="font-medium">
                          {p.firstName} {p.lastName}
                        </TableCell>
                        <TableCell className="hidden sm:table-cell">
                          {formatPhone(p.phoneE164)}
                        </TableCell>
                        <TableCell>
                          <Eye className="size-4 text-muted-foreground" aria-label="Görüntüle" />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                {list.hasNextPage ? (
                  <div className="flex justify-center pt-2">
                    <Button
                      variant="outline"
                      disabled={list.isFetchingNextPage}
                      onClick={() => list.fetchNextPage()}
                    >
                      {list.isFetchingNextPage ? <Spinner /> : null} Daha fazla
                    </Button>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          )}
        </>
      )}
      <PatientSheet clinicId={clinicId} patientId={openId} onClose={() => setOpenId(null)} />
    </div>
  )
}

function PatientSheet({
  clinicId,
  patientId,
  onClose,
}: {
  clinicId: string
  patientId: string | null
  onClose: () => void
}) {
  const p = useQuery({
    queryKey: ["platform", "support", clinicId, "patient", patientId],
    queryFn: () => platformApi.get<Patient>(`/platform/support/${clinicId}/patients/${patientId}`),
    enabled: !!patientId,
    retry: false,
  })
  const rows: [string, React.ReactNode][] = p.data
    ? [
        ["Dosya no", `#${p.data.fileNo}`],
        ["Telefon", formatPhone(p.data.phoneE164)],
        ["E-posta", p.data.email ?? "—"],
        ["Doğum tarihi", formatDate(p.data.birthDate)],
        ["Cinsiyet", p.data.gender ? GENDER_LABELS[p.data.gender] : "—"],
        ["Adres", p.data.address ?? "—"],
        ["Nereden geldi", p.data.source ? (SOURCE_LABELS[p.data.source] ?? p.data.source) : "—"],
        ["Kayıt", formatDate(p.data.createdAt)],
        ["Son güncelleme", formatDate(p.data.updatedAt)],
      ]
    : []
  return (
    <Sheet open={!!patientId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{p.data ? `${p.data.firstName} ${p.data.lastName}` : "Hasta"}</SheetTitle>
          <SheetDescription>Destek görünümü · yalnız okuma · kayıt izine yazıldı</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-4">
          {p.isPending ? (
            <Skeleton className="h-64" />
          ) : p.error ? (
            <Alert variant="destructive">
              <AlertDescription>{errorMessage(p.error)}</AlertDescription>
            </Alert>
          ) : (
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              {rows.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="break-words">{v}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </SheetContent>
    </Sheet>
  )
}
