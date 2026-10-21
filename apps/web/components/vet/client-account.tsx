"use client"

import { useQuery } from "@tanstack/react-query"
import { ChevronDown, Printer, Wallet } from "lucide-react"
import { useState } from "react"
import { BalanceText } from "@/components/finance/patient-account"
import { PaymentDialog, receiptUrl } from "@/components/finance/payment-dialogs"
import { ListPager, usePages } from "@/components/list-pager"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { api } from "@/lib/api"
import { formatMoney } from "@/lib/clinical"
import { METHOD_LABELS, signedAmount, type Account, type Charge, type Payment } from "@/lib/finance"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"

type ClientAccountData = {
  summary: Account["summary"]
  animals: { id: string; name: string; summary: Account["summary"] }[]
  charges: (Charge & { patient: { id: string; firstName: string } })[]
  payments: Payment[]
}

type Line = {
  id: string
  date: string
  animal: string
  text: string
  amount: number
  cancelled: boolean
  payment?: Payment
}

/**
 * Sahip kartı → "Hesap" (K-045): every animal's balance side by side and the
 * movements merged. Money is taken per animal, so the payment asks which one.
 */
export function ClientAccount({ clientId, ownerLabel }: { clientId: string; ownerLabel: string }) {
  const account = useQuery({
    // Under "finance" so every money change refreshes it (useRefreshFinance).
    queryKey: ["finance", "client", clientId],
    queryFn: () => api.get<ClientAccountData>(`/clients/${clientId}/account`),
  })
  const [payFor, setPayFor] = useState<{ id: string; name: string } | null>(null)

  const a = account.data
  const lines: Line[] = a
    ? [
        ...a.charges.map((c) => ({
          id: c.id,
          date: c.date,
          animal: c.patient.firstName,
          text: c.name,
          amount: c.price - c.discount,
          cancelled: false,
        })),
        ...a.payments.map((p) => ({
          id: p.id,
          date: p.paidAt,
          animal: p.patient.firstName,
          text: `${p.kind === "refund" ? "İade" : "Tahsilat"} · ${METHOD_LABELS[p.method]} · Makbuz #${p.receiptNo}`,
          amount: -signedAmount(p),
          cancelled: !!p.cancelledAt,
          payment: p,
        })),
      ].sort((x, y) => y.date.localeCompare(x.date))
    : []
  const pager = usePages(lines, 15)

  if (!a) return <Skeleton className="h-64" />
  const owing = a.animals.filter((x) => x.summary.balance > 0)

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wallet className="size-4 text-primary" /> Hayvanların hesabı
          </CardTitle>
          <CardDescription>
            Toplam: <BalanceText balance={a.summary.balance} />
          </CardDescription>
          {a.animals.length ? (
            <CardAction>
              {a.animals.length === 1 ? (
                <Button size="sm" onClick={() => setPayFor(a.animals[0]!)}>
                  Tahsilat al
                </Button>
              ) : (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="sm">
                      Tahsilat al <ChevronDown />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {(owing.length ? owing : a.animals).map((x) => (
                      <DropdownMenuItem key={x.id} onSelect={() => setPayFor(x)}>
                        <span className="flex-1">{x.name}</span>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {x.summary.balance > 0 ? formatMoney(x.summary.balance) : ""}
                        </span>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </CardAction>
          ) : null}
        </CardHeader>
        <CardContent>
          {a.animals.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Hayvan</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Yapılan</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">Ödenen</TableHead>
                  <TableHead className="text-right">Bakiye</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {a.animals.map((x) => (
                  <TableRow key={x.id}>
                    <TableCell className="font-medium">{x.name}</TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {formatMoney(x.summary.charged)}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {formatMoney(x.summary.received - x.summary.refunded)}
                    </TableCell>
                    <TableCell className="text-right text-sm tabular-nums">
                      <BalanceText balance={x.summary.balance} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">Kayıtlı hayvanı yok.</p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Hareketler</CardTitle>
          <CardDescription>
            Tüm hayvanların hizmetleri ve ödemeleri, yeniden eskiye.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {lines.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-28">Tarih</TableHead>
                  <TableHead>Hayvan</TableHead>
                  <TableHead>Açıklama</TableHead>
                  <TableHead className="text-right">Tutar</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {pager.rows.map((l) => (
                  <TableRow
                    key={l.id}
                    className={cn(l.cancelled && "text-muted-foreground line-through")}
                  >
                    <TableCell className="tabular-nums">{formatDate(l.date)}</TableCell>
                    <TableCell>{l.animal}</TableCell>
                    <TableCell className="whitespace-normal">{l.text}</TableCell>
                    <TableCell
                      className={cn("text-right tabular-nums", l.amount < 0 && "text-chart-2")}
                    >
                      {l.amount < 0 ? `−${formatMoney(-l.amount)}` : formatMoney(l.amount)}
                    </TableCell>
                    <TableCell>
                      {l.payment && !l.cancelled ? (
                        <Button size="icon" variant="ghost" asChild>
                          <a
                            href={receiptUrl(l.payment)}
                            target="_blank"
                            rel="noopener"
                            aria-label="Makbuzu yazdır"
                          >
                            <Printer />
                          </a>
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">Henüz hareket yok.</p>
          )}
          <ListPager {...pager} />
        </CardContent>
      </Card>

      {payFor ? (
        <PaymentDialog
          key={payFor.id}
          patientId={payFor.id}
          patientName={`${payFor.name} (${ownerLabel})`}
          open
          onOpenChange={(o) => !o && setPayFor(null)}
        />
      ) : null}
    </div>
  )
}
