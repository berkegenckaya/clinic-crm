"use client"

import { useQuery } from "@tanstack/react-query"
import type { MessageRecord } from "@clinic/contracts"
import { ExternalLink } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { PeriodPicker, type usePeriod } from "@/components/finance/period-picker"
import { ListPager, usePages } from "@/components/list-pager"
import { SendQueue } from "@/components/messaging/send-queue"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { api, qs } from "@/lib/api"
import { smsErrorText } from "@/lib/errors"
import { CHANNEL_LABELS, MESSAGES_KEY, PURPOSE_LABELS, STATUS_LABELS } from "@/lib/messaging"

export const when = (iso: string) =>
  new Date(iso).toLocaleString("tr-TR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  })

export function useMessageLog(range: { from: string; to: string }) {
  return useQuery({
    queryKey: [...MESSAGES_KEY, "log", range.from, range.to],
    queryFn: () =>
      api.get<MessageRecord[]>(`/messages${qs({ from: range.from, to: range.to, limit: "1000" })}`),
  })
}

export function HistoryTab({ period }: { period: ReturnType<typeof usePeriod> }) {
  const log = useMessageLog(period.range)
  const pages = usePages(log.data, 25)
  const [queue, setQueue] = useState<MessageRecord[] | null>(null)
  const pending = (log.data ?? []).filter((m) => m.status === "prepared")

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <PeriodPicker {...period} />
        {pending.length ? (
          <Button variant="outline" className="ml-auto" onClick={() => setQueue(pending)}>
            Bekleyen {pending.length} mesajı gönder
          </Button>
        ) : null}
      </div>
      {log.isPending ? (
        <Skeleton className="h-64" />
      ) : pages.total ? (
        <Card className="py-2">
          <CardContent className="px-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tarih</TableHead>
                  <TableHead>Hasta</TableHead>
                  <TableHead className="hidden md:table-cell">Konu</TableHead>
                  <TableHead>Durum</TableHead>
                  <TableHead className="hidden lg:table-cell">Kim</TableHead>
                  <TableHead className="w-0" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {pages.rows.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="text-sm whitespace-nowrap text-muted-foreground">
                      {when(m.createdAt)}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/patients/${m.patient.id}`}
                        className="font-medium hover:underline"
                      >
                        {m.patient.firstName} {m.patient.lastName}
                      </Link>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="max-w-56 truncate text-xs text-muted-foreground">
                            {m.body}
                          </div>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-80 whitespace-pre-line">
                          {m.body}
                        </TooltipContent>
                      </Tooltip>
                    </TableCell>
                    <TableCell className="hidden text-sm md:table-cell">
                      {PURPOSE_LABELS[m.purpose]}
                      <div className="text-xs text-muted-foreground">
                        {CHANNEL_LABELS[m.channel]}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          m.status === "sent"
                            ? "secondary"
                            : m.status === "failed"
                              ? "destructive"
                              : "outline"
                        }
                      >
                        {STATUS_LABELS[m.status]}
                      </Badge>
                      {m.status === "failed" && m.error ? (
                        <div className="mt-1 max-w-48 text-xs text-destructive">
                          {smsErrorText(m.error)}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground lg:table-cell">
                      {m.memberName ?? "—"}
                    </TableCell>
                    <TableCell>
                      {m.status === "prepared" ? (
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-8"
                          aria-label="Gönder"
                          onClick={() => setQueue([m])}
                        >
                          <ExternalLink />
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="px-2">
              <ListPager {...pages} />
            </div>
          </CardContent>
        </Card>
      ) : (
        <p className="text-sm text-muted-foreground">Bu dönemde mesaj yok.</p>
      )}
      {queue ? <SendQueue messages={queue} onClose={() => setQueue(null)} /> : null}
    </div>
  )
}
