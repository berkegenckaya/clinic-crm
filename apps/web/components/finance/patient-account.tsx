"use client"

import {
  Ban,
  CalendarClock,
  FileText,
  MoreHorizontal,
  Plus,
  Printer,
  Undo2,
  Wallet,
} from "lucide-react"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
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
import { ListPager, usePages } from "@/components/list-pager"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { formatMoney, itemLocation } from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import {
  INSTALLMENT_LABELS,
  INSTALLMENT_STYLES,
  METHOD_LABELS,
  signedAmount,
  type Account,
  type Payment,
} from "@/lib/finance"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"
import {
  CancelPaymentDialog,
  InstallmentDialog,
  PaymentDialog,
  receiptUrl,
  useAccount,
  useRefreshFinance,
} from "./payment-dialogs"

type Entry =
  | { type: "charge"; id: string; date: string; charge: Account["charges"][number] }
  | { type: "payment"; id: string; date: string; payment: Payment }

/** Ledger lines oldest first with the running balance (cancelled payments do not count). */
function ledger(a: Account) {
  const entries: Entry[] = [
    ...a.charges.map((c) => ({ type: "charge" as const, id: c.id, date: c.date, charge: c })),
    ...a.payments.map((p) => ({ type: "payment" as const, id: p.id, date: p.paidAt, payment: p })),
  ].sort((x, y) => x.date.localeCompare(y.date))
  let balance = 0
  return entries.map((e) => {
    if (e.type === "charge") balance += e.charge.price - e.charge.discount
    else if (!e.payment.cancelledAt) balance -= signedAmount(e.payment)
    return { ...e, balance }
  })
}

export function BalanceText({ balance }: { balance: number }) {
  if (balance > 0) return <span className="text-destructive">{formatMoney(balance)} borç</span>
  if (balance < 0) return <span className="text-chart-2">{formatMoney(-balance)} avans</span>
  return <span className="text-muted-foreground">Borç yok</span>
}

function Stat({
  label,
  value,
  hint,
  className,
}: {
  label: string
  value: React.ReactNode
  hint?: React.ReactNode
  className?: string
}) {
  return (
    <Card className="gap-1 py-4">
      <CardContent className="grid gap-1 px-4">
        <span className="text-xs text-muted-foreground">{label}</span>
        <span className={cn("text-xl font-semibold tabular-nums", className)}>{value}</span>
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </CardContent>
    </Card>
  )
}

/** Patient card → "Finans" tab (K-024). */
export function PatientAccount({
  patientId,
  patientName,
}: {
  patientId: string
  patientName: string
}) {
  const canManage = useCan("finance.write")
  const account = useAccount(patientId)
  const refresh = useRefreshFinance()
  const [paying, setPaying] = useState<"payment" | "refund" | null>(null)
  const [cancelling, setCancelling] = useState<Payment | null>(null)
  const [scheduling, setScheduling] = useState(false)

  const a = account.data
  const rows = useMemo(() => (a ? ledger(a).reverse() : []), [a])
  const pager = usePages(rows, 20)
  if (account.isError)
    return <p className="text-sm text-destructive">{errorMessage(account.error)}</p>
  if (!a)
    return (
      <div className="grid gap-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </div>
    )

  const s = a.summary
  const plan = a.installmentPlan
  const overdue = plan?.installments.filter((i) => i.status === "overdue") ?? []

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" asChild>
          <a
            href={`/print/patients/${patientId}/finance?doc=statement`}
            target="_blank"
            rel="noopener"
          >
            <FileText /> Hesap ekstresi
          </a>
        </Button>
        {canManage && !plan ? (
          <Button variant="outline" onClick={() => setScheduling(true)}>
            <CalendarClock /> Taksit planı
          </Button>
        ) : null}
        <Button variant="outline" onClick={() => setPaying("refund")}>
          <Undo2 /> İade
        </Button>
        <Button onClick={() => setPaying("payment")}>
          <Plus /> Tahsilat al
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label={s.balance < 0 ? "Avans" : "Kalan borç"}
          value={formatMoney(Math.abs(s.balance))}
          className={s.balance > 0 ? "text-destructive" : s.balance < 0 ? "text-chart-2" : ""}
          hint={overdue.length ? `${overdue.length} taksit gecikti` : undefined}
        />
        <Stat
          label="Yapılan tedaviler"
          value={formatMoney(s.charged)}
          hint={s.discount ? `${formatMoney(s.discount)} indirim dahil` : undefined}
        />
        <Stat
          label="Ödenen"
          value={formatMoney(s.received - s.refunded)}
          hint={s.refunded ? `${formatMoney(s.refunded)} iade düşüldü` : undefined}
        />
        <Stat
          label="Planlanan (yapılmamış)"
          value={formatMoney(s.planned)}
          hint="Kabul edilen planlarda; borca girmez"
        />
      </div>

      {plan ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="size-4 text-primary" /> Taksit planı
            </CardTitle>
            <CardDescription>
              {formatMoney(plan.total)} · {plan.installments.length} taksit · başlangıç{" "}
              {formatDate(plan.startsAt)} · bu tarihten beri ödenen{" "}
              {formatMoney(Math.max(0, plan.paid))}
            </CardDescription>
            {canManage ? (
              <CardAction>
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  onClick={async () => {
                    try {
                      await api.delete(`/installment-plans/${plan.id}`)
                      refresh()
                      toast.success("Taksit planı kaldırıldı")
                    } catch (e) {
                      toast.error(errorMessage(e))
                    }
                  }}
                >
                  <Ban /> Planı kaldır
                </Button>
              </CardAction>
            ) : null}
          </CardHeader>
          <CardContent>
            <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {plan.installments.map((i) => (
                <li
                  key={i.id}
                  className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
                >
                  <span className="grid">
                    <span className="font-medium tabular-nums">
                      {i.seq}. {formatDate(`${i.dueDate}T12:00:00`)}
                    </span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {formatMoney(i.amount)}
                      {i.status === "partial" || (i.status === "overdue" && i.paid)
                        ? ` · ${formatMoney(i.paid)} ödendi`
                        : null}
                    </span>
                  </span>
                  <Badge variant="outline" className={INSTALLMENT_STYLES[i.status]}>
                    {INSTALLMENT_LABELS[i.status]}
                  </Badge>
                </li>
              ))}
            </ol>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Wallet className="size-4 text-primary" /> Hesap hareketleri
          </CardTitle>
          <CardDescription>
            Yapılan tedaviler borç, tahsilatlar alacak olarak yazılır. Bakiye:{" "}
            <BalanceText balance={s.balance} />
          </CardDescription>
        </CardHeader>
        <CardContent>
          {rows.length ? (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-28">Tarih</TableHead>
                    <TableHead>Açıklama</TableHead>
                    <TableHead className="text-right">Borç</TableHead>
                    <TableHead className="text-right">Ödeme</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">Bakiye</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pager.rows.map((r) =>
                    r.type === "charge" ? (
                      <TableRow key={r.id}>
                        <TableCell className="tabular-nums">{formatDate(r.date)}</TableCell>
                        <TableCell className="whitespace-normal">
                          <span className="font-medium">{r.charge.name}</span>
                          <span className="text-muted-foreground"> · {itemLocation(r.charge)}</span>
                          <div className="text-xs text-muted-foreground">
                            {r.charge.planName}
                            {r.charge.discount
                              ? ` · ${formatMoney(r.charge.price)} − ${formatMoney(r.charge.discount)} indirim`
                              : null}
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatMoney(r.charge.price - r.charge.discount)}
                        </TableCell>
                        <TableCell />
                        <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">
                          {formatMoney(r.balance)}
                        </TableCell>
                        <TableCell />
                      </TableRow>
                    ) : (
                      <TableRow
                        key={r.id}
                        className={cn(r.payment.cancelledAt && "text-muted-foreground")}
                      >
                        <TableCell className="tabular-nums">{formatDate(r.date)}</TableCell>
                        <TableCell className="whitespace-normal">
                          <span
                            className={cn("font-medium", r.payment.cancelledAt && "line-through")}
                          >
                            {r.payment.kind === "refund" ? "İade" : "Tahsilat"} ·{" "}
                            {METHOD_LABELS[r.payment.method]}
                          </span>
                          {r.payment.cancelledAt ? (
                            <Badge variant="outline" className="ml-2">
                              İptal
                            </Badge>
                          ) : null}
                          <div className="text-xs text-muted-foreground">
                            {[
                              `Makbuz #${r.payment.receiptNo}`,
                              r.payment.planName,
                              r.payment.collectedByName,
                              r.payment.cancelledAt
                                ? `İptal gerekçesi: ${r.payment.cancelReason}`
                                : r.payment.notes,
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {r.payment.kind === "refund" ? formatMoney(r.payment.amount) : null}
                        </TableCell>
                        <TableCell
                          className={cn(
                            "text-right tabular-nums",
                            r.payment.cancelledAt ? "line-through" : "text-chart-2",
                          )}
                        >
                          {r.payment.kind === "payment" ? formatMoney(r.payment.amount) : null}
                        </TableCell>
                        <TableCell className="hidden text-right text-muted-foreground tabular-nums sm:table-cell">
                          {formatMoney(r.balance)}
                        </TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="size-7"
                                aria-label="İşlemler"
                              >
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem asChild>
                                <a href={receiptUrl(r.payment)} target="_blank" rel="noopener">
                                  <Printer /> Makbuz yazdır
                                </a>
                              </DropdownMenuItem>
                              {canManage && !r.payment.cancelledAt ? (
                                <DropdownMenuItem
                                  variant="destructive"
                                  onSelect={() => setCancelling(r.payment)}
                                >
                                  <Ban /> İptal et
                                </DropdownMenuItem>
                              ) : null}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ),
                  )}
                </TableBody>
              </Table>
              <ListPager {...pager} />
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Henüz hareket yok. Tedavi “yapıldı” işaretlenince borç burada görünür; önceden alınan
              ödeme avans olarak kalır.
            </p>
          )}
        </CardContent>
      </Card>

      <PaymentDialog
        key={paying ?? "closed"}
        patientId={patientId}
        patientName={patientName}
        open={!!paying}
        kind={paying ?? "payment"}
        onOpenChange={(o) => !o && setPaying(null)}
      />
      <CancelPaymentDialog payment={cancelling} onOpenChange={(o) => !o && setCancelling(null)} />
      <InstallmentDialog
        patientId={patientId}
        defaultTotal={s.balance}
        open={scheduling}
        onOpenChange={setScheduling}
      />
    </div>
  )
}

/** Header badge: what the patient owes (or has in advance). */
export function BalanceBadge({ patientId }: { patientId: string }) {
  const s = useAccount(patientId).data?.summary
  if (!s || !s.balance) return null
  return (
    <Badge
      variant="outline"
      className={
        s.balance > 0
          ? "border-destructive/40 bg-destructive/10 text-destructive"
          : "border-chart-2/40 bg-chart-2/10 text-chart-2"
      }
    >
      <Wallet className="size-3" /> {formatMoney(Math.abs(s.balance))}{" "}
      {s.balance > 0 ? "borç" : "avans"}
    </Badge>
  )
}

/** "Bilgiler" tab summary card. */
export function AccountOverview({ patientId, onOpen }: { patientId: string; onOpen: () => void }) {
  const a = useAccount(patientId).data
  const last = a?.payments.filter((p) => !p.cancelledAt && p.kind === "payment").at(-1)
  const next = a?.installmentPlan?.installments.find((i) => i.status !== "paid")
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wallet className="size-4 text-primary" /> Hesap
        </CardTitle>
        <CardDescription>{a ? <BalanceText balance={a.summary.balance} /> : "…"}</CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" onClick={onOpen} className="text-muted-foreground">
            Ayrıntı
          </Button>
        </CardAction>
      </CardHeader>
      {a ? (
        <CardContent className="grid gap-2 text-sm">
          <div className="flex justify-between gap-2">
            <span className="text-muted-foreground">Yapılan / ödenen</span>
            <span className="tabular-nums">
              {formatMoney(a.summary.charged)} /{" "}
              {formatMoney(a.summary.received - a.summary.refunded)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-muted-foreground">Son ödeme</span>
            <span className="tabular-nums">
              {last ? `${formatDate(last.paidAt)} · ${formatMoney(last.amount)}` : "—"}
            </span>
          </div>
          {next ? (
            <div className="flex justify-between gap-2">
              <span className="text-muted-foreground">Sıradaki taksit</span>
              <span className={cn("tabular-nums", next.status === "overdue" && "text-destructive")}>
                {formatDate(`${next.dueDate}T12:00:00`)} · {formatMoney(next.amount - next.paid)}
              </span>
            </div>
          ) : null}
        </CardContent>
      ) : null}
    </Card>
  )
}
