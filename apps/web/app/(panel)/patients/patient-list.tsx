"use client"

import { useInfiniteQuery } from "@tanstack/react-query"
import { Download, Search, UserPlus, UserRound } from "lucide-react"
import { toast } from "sonner"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useRef, useState } from "react"
import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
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
import { useCan } from "@/hooks/use-me"
import { api, qs } from "@/lib/api"
import { csvDate, exportCsv } from "@/lib/csv"
import { errorMessage } from "@/lib/errors"
import { formatDate, formatPhone, initials } from "@/lib/format"
import type { Page, PatientListItem } from "@/lib/types"
import { NewPatientDialog } from "./new-patient-dialog"

const PAGE_SIZE = 25

export function PatientList() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const canWrite = useCan("patients.write")
  const canExport = useCan("reports.view")
  const [exporting, setExporting] = useState(false)

  /** Every patient (not just the loaded page), 100 per request. */
  async function exportAll() {
    setExporting(true)
    try {
      const all: PatientListItem[] = []
      let cursor: string | undefined
      do {
        const page = await api.get<Page<PatientListItem>>(`/patients${qs({ limit: 100, cursor })}`)
        all.push(...page.items)
        cursor = page.nextCursor ?? undefined
      } while (cursor)
      await exportCsv(
        "patients",
        "hastalar",
        ["Dosya no", "Ad", "Soyad", "Telefon", "Kayıt tarihi"],
        all.map((p) => [
          p.fileNo,
          p.firstName,
          p.lastName,
          p.phoneE164 ? formatPhone(p.phoneE164) : "",
          csvDate(p.createdAt),
        ]),
      )
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setExporting(false)
    }
  }
  const [q, setQ] = useState("")
  const [search, setSearch] = useState("")
  const sentinel = useRef<HTMLDivElement>(null)

  // The dialog state lives in the URL (?new=1) so the sidebar button can open it.
  const dialogOpen = params.get("new") === "1" && canWrite
  const setDialogOpen = (open: boolean) => {
    const next = new URLSearchParams(params)
    if (open) next.set("new", "1")
    else next.delete("new")
    const s = next.toString()
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false })
  }

  // Debounce: one request after typing pauses, not one per keystroke.
  useEffect(() => {
    const t = setTimeout(() => setSearch(q.trim()), 250)
    return () => clearTimeout(t)
  }, [q])

  const list = useInfiniteQuery({
    queryKey: ["patients", "list", search, PAGE_SIZE],
    queryFn: ({ pageParam }) =>
      api.get<Page<PatientListItem>>(
        `/patients${qs({ q: search, cursor: pageParam, limit: PAGE_SIZE })}`,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  })
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = list
  const items = list.data?.pages.flatMap((p) => p.items) ?? []

  // Infinite scroll: load the next page when the sentinel scrolls into view.
  useEffect(() => {
    const el = sentinel.current
    if (!el || !hasNextPage) return
    const io = new IntersectionObserver(
      ([e]) => e?.isIntersecting && !isFetchingNextPage && fetchNextPage(),
      {
        rootMargin: "300px",
      },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  const open = (id: string) => router.push(`/patients/${id}`)

  return (
    <>
      <PageHeader
        title="Hastalar"
        description="Ad, soyad veya telefon numarasıyla arayın."
        actions={
          <>
            {canExport ? (
              <Button variant="outline" onClick={exportAll} disabled={exporting}>
                {exporting ? <Spinner /> : <Download />} Excel&apos;e aktar
              </Button>
            ) : null}
            {canWrite ? (
              <Button onClick={() => setDialogOpen(true)}>
                <UserPlus /> Yeni hasta
              </Button>
            ) : null}
          </>
        }
      />

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Hasta ara…"
          aria-label="Hasta ara"
          className="pl-8"
        />
      </div>

      {list.isError ? (
        <p className="text-sm text-destructive">{errorMessage(list.error)}</p>
      ) : list.isSuccess && items.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UserRound />
            </EmptyMedia>
            <EmptyTitle>{search ? "Sonuç bulunamadı" : "Henüz hasta yok"}</EmptyTitle>
            <EmptyDescription>
              {search ? `“${search}” ile eşleşen hasta yok.` : "İlk hastanızı kaydederek başlayın."}
            </EmptyDescription>
          </EmptyHeader>
          {!search && canWrite ? (
            <EmptyContent>
              <Button onClick={() => setDialogOpen(true)}>
                <UserPlus /> Yeni hasta
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50 hover:bg-muted/50">
                <TableHead className="w-20 pl-4">Dosya</TableHead>
                <TableHead>Hasta</TableHead>
                <TableHead className="hidden sm:table-cell">Telefon</TableHead>
                <TableHead className="hidden pr-4 text-right md:table-cell">Kayıt tarihi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.isPending
                ? Array.from({ length: 6 }, (_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={4} className="px-4">
                        <Skeleton className="h-8" />
                      </TableCell>
                    </TableRow>
                  ))
                : items.map((p) => (
                    <TableRow
                      key={p.id}
                      tabIndex={0}
                      onClick={() => open(p.id)}
                      onKeyDown={(e) => e.key === "Enter" && open(p.id)}
                      className="cursor-pointer"
                    >
                      <TableCell className="pl-4 font-mono text-xs text-muted-foreground">
                        #{p.fileNo}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-medium text-accent-foreground">
                            {initials(`${p.firstName} ${p.lastName}`)}
                          </span>
                          <div className="grid">
                            <span className="font-medium">
                              {p.firstName} {p.lastName}
                            </span>
                            <span className="text-xs text-muted-foreground sm:hidden">
                              {formatPhone(p.phoneE164)}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden tabular-nums sm:table-cell">
                        {formatPhone(p.phoneE164)}
                      </TableCell>
                      <TableCell className="hidden pr-4 text-right text-muted-foreground md:table-cell">
                        {formatDate(p.createdAt)}
                      </TableCell>
                    </TableRow>
                  ))}
            </TableBody>
          </Table>
          <div ref={sentinel} className="flex justify-center py-3">
            {isFetchingNextPage ? <Spinner className="text-muted-foreground" /> : null}
          </div>
        </Card>
      )}

      <NewPatientDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </>
  )
}
