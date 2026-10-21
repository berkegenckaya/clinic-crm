"use client"

import { keepPreviousData, useQuery } from "@tanstack/react-query"
import { Download, Search, UserPlus, UserRound } from "lucide-react"
import { toast } from "sonner"
import dynamic from "next/dynamic"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useState } from "react"
import { ListPager } from "@/components/list-pager"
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
import { useVertical } from "@/components/vertical-provider"
import { SpeciesIcon } from "@/components/vet/species-icon"
import { ownerName, speciesLine } from "@/lib/vet"
import { NewPatientDialog } from "./new-patient-dialog"

// The vet form (owner + animal, K-045) loads only in vet clinics.
const NewAnimalDialog = dynamic(() =>
  import("@/components/vet/new-animal-dialog").then((m) => m.NewAnimalDialog),
)

const PAGE_SIZE = 25

export function PatientList() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const canWrite = useCan("patients.write")
  const canExport = useCan("reports.view")
  const vet = useVertical() === "vet"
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
        vet
          ? ["Dosya no", "Ad", "Tür ve ırk", "Sahip", "Telefon", "Kayıt tarihi"]
          : ["Dosya no", "Ad", "Soyad", "Telefon", "Kayıt tarihi"],
        all.map((p) => [
          p.fileNo,
          p.firstName,
          ...(vet
            ? [p.animal ? speciesLine(p.animal) : "", p.owner ? ownerName(p.owner) : ""]
            : [p.lastName]),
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
  const [q, setQ] = useState(() => params.get("q") ?? "")
  const search = params.get("q") ?? ""
  // 1-based page in the URL (?sayfa=3) so "back" from a patient lands on the same page.
  const page = Math.max(1, Number(params.get("sayfa")) || 1)

  // The dialog state lives in the URL (?new=1) so the sidebar button can open it.
  const dialogOpen = params.get("new") === "1" && canWrite
  const setParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [k, v] of Object.entries(changes)) {
      if (v) next.set(k, v)
      else next.delete(k)
    }
    const s = next.toString()
    router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false })
  }
  const setDialogOpen = (open: boolean) => setParams({ new: open ? "1" : null })

  // Debounce: one request after typing pauses, not one per keystroke. A new
  // search starts again from the first page.
  useEffect(() => {
    const t = setTimeout(() => {
      if (q.trim() !== search) setParams({ q: q.trim() || null, sayfa: null })
    }, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the typed text triggers it
  }, [q])

  const list = useQuery({
    queryKey: ["patients", "list", search, page, PAGE_SIZE],
    queryFn: () =>
      api.get<Page<PatientListItem>>(`/patients${qs({ q: search, page, limit: PAGE_SIZE })}`),
    placeholderData: keepPreviousData,
  })
  const items = list.data?.items ?? []
  const total = list.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const setPage = (p: number) => {
    setParams({ sayfa: p > 0 ? String(p + 1) : null })
    window.scrollTo({ top: 0 })
  }

  const open = (id: string) => router.push(`/patients/${id}`)

  return (
    <>
      <PageHeader
        title="Hastalar"
        description={
          vet
            ? "Hayvan adı, sahip adı veya telefon numarasıyla arayın."
            : "Ad, soyad veya telefon numarasıyla arayın."
        }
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
      ) : list.isSuccess && total === 0 ? (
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
                {vet ? <TableHead className="hidden md:table-cell">Sahip</TableHead> : null}
                <TableHead className="hidden sm:table-cell">Telefon</TableHead>
                <TableHead className="hidden pr-4 text-right md:table-cell">Kayıt tarihi</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.isPending
                ? Array.from({ length: 6 }, (_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={vet ? 5 : 4} className="px-4">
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
                            {vet ? (
                              <SpeciesIcon species={p.animal?.species} className="size-4" />
                            ) : (
                              initials(`${p.firstName} ${p.lastName}`)
                            )}
                          </span>
                          <div className="grid">
                            <span className="font-medium">
                              {vet ? p.firstName : `${p.firstName} ${p.lastName}`}
                            </span>
                            {vet ? (
                              <span className="text-xs text-muted-foreground">
                                {p.animal ? speciesLine(p.animal) : null}
                                {p.owner ? (
                                  <span className="md:hidden">
                                    {p.animal ? " · " : ""}
                                    {ownerName(p.owner)}
                                  </span>
                                ) : null}
                              </span>
                            ) : null}
                            <span className="text-xs text-muted-foreground sm:hidden">
                              {formatPhone(p.phoneE164)}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      {vet ? (
                        <TableCell className="hidden md:table-cell">
                          {p.owner ? ownerName(p.owner) : "—"}
                        </TableCell>
                      ) : null}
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
        </Card>
      )}
      {list.isSuccess && total > 0 ? (
        <ListPager
          page={Math.min(page, pages) - 1}
          pages={pages}
          total={total}
          size={PAGE_SIZE}
          setPage={setPage}
          label="hasta"
          className="pt-0"
        />
      ) : null}

      {vet ? (
        <NewAnimalDialog open={dialogOpen} onOpenChange={setDialogOpen} />
      ) : (
        <NewPatientDialog open={dialogOpen} onOpenChange={setDialogOpen} />
      )}
    </>
  )
}
