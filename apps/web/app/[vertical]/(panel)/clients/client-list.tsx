"use client"

import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query"
import { Building2, Contact, Search, UserPlus } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { BalanceText } from "@/components/finance/patient-account"
import { ListPager } from "@/components/list-pager"
import { PageHeader } from "@/components/page-header"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ClientForm } from "@/components/vet/client-form"
import { useCan } from "@/hooks/use-me"
import { api, qs } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatPhone, initials } from "@/lib/format"
import type { Client, ClientListItem } from "@/lib/types"
import { ownerName } from "@/lib/vet"

const PAGE_SIZE = 25

/** Sahipler (K-045): owners with their animal count and what they owe in total. */
export function ClientList() {
  const router = useRouter()
  const pathname = usePathname()
  const params = useSearchParams()
  const queryClient = useQueryClient()
  const canWrite = useCan("patients.write")
  const [q, setQ] = useState(() => params.get("q") ?? "")
  const search = params.get("q") ?? ""
  const page = Math.max(1, Number(params.get("sayfa")) || 1)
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

  useEffect(() => {
    const t = setTimeout(() => {
      if (q.trim() !== search) setParams({ q: q.trim() || null, sayfa: null })
    }, 250)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only the typed text triggers it
  }, [q])

  const list = useQuery({
    queryKey: ["clients", "list", search, page, PAGE_SIZE],
    queryFn: () =>
      api.get<{ items: ClientListItem[]; total: number }>(
        `/clients${qs({ q: search, page, limit: PAGE_SIZE })}`,
      ),
    placeholderData: keepPreviousData,
  })
  const items = list.data?.items ?? []
  const total = list.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const showBalance = items.some((c) => c.balance !== null)
  const open = (id: string) => router.push(`/clients/${id}`)

  return (
    <>
      <PageHeader
        title="Sahipler"
        description="Ad, telefon ya da hayvanın adıyla arayın."
        actions={
          canWrite ? (
            <Button onClick={() => setDialogOpen(true)}>
              <UserPlus /> Yeni sahip
            </Button>
          ) : null
        }
      />

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Sahip ara…"
          aria-label="Sahip ara"
          className="pl-8"
        />
      </div>

      {list.isError ? (
        <p className="text-sm text-destructive">{errorMessage(list.error)}</p>
      ) : list.isSuccess && total === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Contact />
            </EmptyMedia>
            <EmptyTitle>{search ? "Sonuç bulunamadı" : "Henüz sahip yok"}</EmptyTitle>
            <EmptyDescription>
              {search
                ? `“${search}” ile eşleşen sahip yok.`
                : "Sahipler, yeni hasta kaydederken de eklenir."}
            </EmptyDescription>
          </EmptyHeader>
          {!search && canWrite ? (
            <EmptyContent>
              <Button onClick={() => setDialogOpen(true)}>
                <UserPlus /> Yeni sahip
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
                <TableHead>Sahip</TableHead>
                <TableHead className="hidden sm:table-cell">Telefon</TableHead>
                <TableHead className="text-right">Hayvan</TableHead>
                {showBalance ? (
                  <TableHead className="hidden pr-4 text-right md:table-cell">Hesap</TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.isPending
                ? Array.from({ length: 6 }, (_, i) => (
                    <TableRow key={i}>
                      <TableCell colSpan={5} className="px-4">
                        <Skeleton className="h-8" />
                      </TableCell>
                    </TableRow>
                  ))
                : items.map((c) => (
                    <TableRow
                      key={c.id}
                      tabIndex={0}
                      onClick={() => open(c.id)}
                      onKeyDown={(e) => e.key === "Enter" && open(c.id)}
                      className="cursor-pointer"
                    >
                      <TableCell className="pl-4 font-mono text-xs text-muted-foreground">
                        #{c.fileNo}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-3">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-medium text-accent-foreground">
                            {c.kind === "organization" ? (
                              <Building2 className="size-4" />
                            ) : (
                              initials(ownerName(c))
                            )}
                          </span>
                          <div className="grid">
                            <span className="font-medium">
                              {ownerName(c)}
                              {c.kind === "organization" ? (
                                <Badge variant="secondary" className="ml-2">
                                  Kurum
                                </Badge>
                              ) : null}
                            </span>
                            <span className="text-xs text-muted-foreground sm:hidden">
                              {formatPhone(c.phoneE164)}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="hidden tabular-nums sm:table-cell">
                        {formatPhone(c.phoneE164)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{c.petCount}</TableCell>
                      {showBalance ? (
                        <TableCell className="hidden pr-4 text-right text-sm md:table-cell">
                          {c.balance !== null ? <BalanceText balance={c.balance} /> : null}
                        </TableCell>
                      ) : null}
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
          setPage={(p) => {
            setParams({ sayfa: p > 0 ? String(p + 1) : null })
            window.scrollTo({ top: 0 })
          }}
          label="sahip"
          className="pt-0"
        />
      ) : null}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Yeni sahip</DialogTitle>
            <DialogDescription>Hayvanlarını sahip kartından ekleyebilirsiniz.</DialogDescription>
          </DialogHeader>
          {dialogOpen ? (
            <ClientForm
              submitLabel="Kaydet"
              onCancel={() => setDialogOpen(false)}
              onSubmit={async (values) => {
                try {
                  const c = await api.post<Client>("/clients", values)
                  queryClient.invalidateQueries({ queryKey: ["clients"] })
                  toast.success(`${ownerName(c)} kaydedildi`)
                  router.push(`/clients/${c.id}`)
                } catch (e) {
                  toast.error(errorMessage(e))
                }
              }}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  )
}
