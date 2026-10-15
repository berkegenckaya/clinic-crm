"use client"

import { useQuery } from "@tanstack/react-query"
import {
  EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  type ExpenseCategory,
  type PaymentMethod,
} from "@clinic/contracts"
import { Download, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { useRefreshFinance } from "@/components/finance/payment-dialogs"
import { PeriodPicker, usePeriod } from "@/components/finance/period-picker"
import { ListPager, usePages } from "@/components/list-pager"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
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
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useCan } from "@/hooks/use-me"
import { api, qs } from "@/lib/api"
import { formatMoney, moneyInput, parseMoney } from "@/lib/clinical"
import { csvMoney, exportCsv } from "@/lib/csv"
import { errorMessage } from "@/lib/errors"
import { CATEGORY_LABELS, dateInput, METHOD_LABELS, type Expense } from "@/lib/finance"

function ExpenseDialog({
  expense,
  open,
  onOpenChange,
}: {
  expense: Expense | null
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const refresh = useRefreshFinance()
  const [category, setCategory] = useState<ExpenseCategory>(expense?.category ?? "supplies")
  const [method, setMethod] = useState<PaymentMethod>(expense?.method ?? "cash")
  const [amount, setAmount] = useState(expense ? moneyInput(expense.amount) : "")
  const [spentOn, setSpentOn] = useState(expense?.spentOn ?? dateInput(new Date()))
  const [description, setDescription] = useState(expense?.description ?? "")
  const [saving, setSaving] = useState(false)
  const value = parseMoney(amount)
  const valid = !!value

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{expense ? "Gideri düzenle" : "Gider ekle"}</DialogTitle>
          <DialogDescription>
            Kliniğin işletme giderleri; hasta hesabını etkilemez.
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!valid) return
            setSaving(true)
            const body = {
              category,
              method,
              amount: value,
              spentOn,
              description: description.trim() || (expense ? null : undefined),
            }
            try {
              if (expense) await api.patch(`/expenses/${expense.id}`, body)
              else await api.post("/expenses", body)
              refresh()
              toast.success(expense ? "Gider güncellendi" : "Gider eklendi")
              onOpenChange(false)
            } catch (err) {
              toast.error(errorMessage(err))
            } finally {
              setSaving(false)
            }
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel>Kategori</FieldLabel>
              <Select value={category} onValueChange={(v) => setCategory(v as ExpenseCategory)}>
                <SelectTrigger className="w-full" aria-label="Kategori">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPENSE_CATEGORIES.map((c) => (
                    <SelectItem key={c} value={c}>
                      {CATEGORY_LABELS[c]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel htmlFor="exp-amount">Tutar (₺)</FieldLabel>
                <Input
                  id="exp-amount"
                  autoFocus
                  inputMode="decimal"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  aria-invalid={!!amount && !value}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="exp-day">Tarih</FieldLabel>
                <Input
                  id="exp-day"
                  type="date"
                  value={spentOn}
                  onChange={(e) => e.target.value && setSpentOn(e.target.value)}
                />
              </Field>
            </div>
            <Field>
              <FieldLabel>Ödeme yöntemi</FieldLabel>
              <Select value={method} onValueChange={(v) => setMethod(v as PaymentMethod)}>
                <SelectTrigger className="w-full" aria-label="Ödeme yöntemi">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_METHODS.map((m) => (
                    <SelectItem key={m} value={m}>
                      {METHOD_LABELS[m]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="exp-desc">Açıklama</FieldLabel>
              <Input
                id="exp-desc"
                maxLength={300}
                placeholder="Örn. Ekim kirası, X Lab faturası"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={!valid || saving}>
              Kaydet
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ExpensesTab() {
  const canManage = useCan("finance.write")
  const refresh = useRefreshFinance()
  const p = usePeriod("this_month")
  const [category, setCategory] = useState<ExpenseCategory | "all">("all")
  const [editing, setEditing] = useState<Expense | "new" | null>(null)
  const expenses = useQuery({
    queryKey: ["finance", "expenses", p.range.fromDay, p.range.toDay, category],
    queryFn: () =>
      api.get<Expense[]>(
        `/expenses${qs({
          from: p.range.fromDay,
          to: p.range.toDay,
          category: category === "all" ? undefined : category,
        })}`,
      ),
  })
  const rows = expenses.data ?? []
  const pager = usePages(rows, 25)
  const total = rows.reduce((s, r) => s + r.amount, 0)

  async function remove(e: Expense) {
    try {
      await api.delete(`/expenses/${e.id}`)
      refresh()
      toast.success("Gider silindi")
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <PeriodPicker {...p} />
        <Select value={category} onValueChange={(v) => setCategory(v as ExpenseCategory | "all")}>
          <SelectTrigger className="w-52" aria-label="Kategori">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm kategoriler</SelectItem>
            {EXPENSE_CATEGORIES.map((c) => (
              <SelectItem key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="ml-auto flex gap-2">
          <Button
            variant="outline"
            disabled={!rows.length}
            onClick={() =>
              exportCsv(
                "expenses",
                "giderler",
                ["Tarih", "Kategori", "Açıklama", "Yöntem", "Tutar"],
                rows.map((r) => [
                  new Date(`${r.spentOn}T12:00:00`).toLocaleDateString("tr-TR"),
                  CATEGORY_LABELS[r.category],
                  r.description,
                  METHOD_LABELS[r.method],
                  csvMoney(r.amount),
                ]),
              ).catch((e) => toast.error(errorMessage(e)))
            }
          >
            <Download /> Excel&apos;e aktar
          </Button>
          {canManage ? (
            <Button onClick={() => setEditing("new")}>
              <Plus /> Gider ekle
            </Button>
          ) : null}
        </div>
      </div>
      <Card>
        <CardContent>
          {expenses.isPending ? (
            <Skeleton className="h-40" />
          ) : rows.length ? (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-28">Tarih</TableHead>
                    <TableHead>Kategori</TableHead>
                    <TableHead className="hidden md:table-cell">Yöntem</TableHead>
                    <TableHead className="text-right">Tutar</TableHead>
                    {canManage ? <TableHead className="w-10" /> : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pager.rows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="tabular-nums">
                        {new Date(`${r.spentOn}T12:00:00`).toLocaleDateString("tr-TR")}
                      </TableCell>
                      <TableCell className="whitespace-normal">
                        <span className="font-medium">{CATEGORY_LABELS[r.category]}</span>
                        {r.description ? (
                          <div className="text-xs text-muted-foreground">{r.description}</div>
                        ) : null}
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {METHOD_LABELS[r.method]}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {formatMoney(r.amount)}
                      </TableCell>
                      {canManage ? (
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
                              <DropdownMenuItem onSelect={() => setEditing(r)}>
                                <Pencil /> Düzenle
                              </DropdownMenuItem>
                              <DropdownMenuItem variant="destructive" onSelect={() => remove(r)}>
                                <Trash2 /> Sil
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell colSpan={2}>Toplam · {rows.length} kayıt</TableCell>
                    <TableCell className="hidden md:table-cell" />
                    <TableCell className="text-right tabular-nums">{formatMoney(total)}</TableCell>
                    {canManage ? <TableCell /> : null}
                  </TableRow>
                </TableFooter>
              </Table>
              <ListPager {...pager} />
            </>
          ) : (
            <p className="py-6 text-center text-sm text-muted-foreground">Bu dönemde gider yok.</p>
          )}
        </CardContent>
      </Card>
      {editing ? (
        <ExpenseDialog
          key={editing === "new" ? "new" : editing.id}
          expense={editing === "new" ? null : editing}
          open
          onOpenChange={(o) => !o && setEditing(null)}
        />
      ) : null}
    </div>
  )
}
