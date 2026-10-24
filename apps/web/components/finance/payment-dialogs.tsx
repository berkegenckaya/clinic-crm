"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import { PAYMENT_METHODS, type PaymentKind, type PaymentMethod } from "@clinic/contracts"
import { useState } from "react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { api } from "@/lib/api"
import { instant, wallNow } from "@/lib/calendar"
import { formatMoney, moneyInput, parseMoney } from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import {
  dateInput,
  METHOD_LABELS,
  type Account,
  type InstallmentPlan,
  type Payment,
} from "@/lib/finance"

export const accountKey = (patientId: string) => ["finance", "account", patientId] as const

export function useAccount(patientId: string, enabled = true) {
  return useQuery({
    queryKey: accountKey(patientId),
    queryFn: () => api.get<Account>(`/patients/${patientId}/account`),
    enabled,
  })
}

/** After any money change: the patient's account and every clinic finance list. */
export function useRefreshFinance() {
  const queryClient = useQueryClient()
  return () => {
    queryClient.invalidateQueries({ queryKey: ["finance"] })
    // Vet owner cards show their animals' balances (K-045).
    queryClient.invalidateQueries({ queryKey: ["clients"] })
    queryClient.invalidateQueries({ queryKey: ["audit"] })
  }
}

export const receiptUrl = (p: Pick<Payment, "patientId" | "id">) =>
  `/print/patients/${p.patientId}/finance?doc=receipt&payment=${p.id}`

/**
 * Take a payment (or record a refund). The amount starts at what the patient
 * owes; a past day records money taken earlier.
 */
export function PaymentDialog({
  patientId,
  patientName,
  open,
  onOpenChange,
  kind: initialKind = "payment",
}: {
  patientId: string
  patientName?: string
  open: boolean
  onOpenChange: (o: boolean) => void
  kind?: PaymentKind
}) {
  const account = useAccount(patientId, open)
  const refresh = useRefreshFinance()
  const [form, setForm] = useState<{
    kind: PaymentKind
    amount: string
    method: PaymentMethod
    day: string
    planId: string
    notes: string
  } | null>(null)
  const [saving, setSaving] = useState(false)

  // Fill defaults once the account is known (balance → amount).
  const balance = account.data?.summary.balance ?? 0
  const f = form ?? {
    kind: initialKind,
    amount: initialKind === "payment" && balance > 0 ? moneyInput(balance) : "",
    method: "cash" as PaymentMethod,
    day: dateInput(wallNow()),
    planId: "none",
    notes: "",
  }
  const set = (patch: Partial<typeof f>) => setForm({ ...f, ...patch })
  const amount = parseMoney(f.amount)
  const today = dateInput(wallNow())
  const valid = !!amount && f.day <= today

  function close(o: boolean) {
    onOpenChange(o)
    if (!o) setForm(null)
  }

  async function submit() {
    if (!valid) return
    setSaving(true)
    try {
      const p = await api.post<Payment>(`/patients/${patientId}/payments`, {
        kind: f.kind,
        method: f.method,
        amount,
        // Today: the actual time; an earlier day: midday of that day on the clinic's clock (K-038).
        ...(f.day === today
          ? {}
          : { paidAt: instant(new Date(`${f.day}T12:00:00`)).toISOString() }),
        ...(f.planId !== "none" ? { planId: f.planId } : {}),
        ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
      })
      refresh()
      toast.success(
        f.kind === "refund"
          ? `İade kaydedildi · ${formatMoney(p.amount)}`
          : `Tahsilat alındı · ${formatMoney(p.amount)} · Makbuz #${p.receiptNo}`,
        {
          action: {
            label: "Makbuz",
            onClick: () => window.open(receiptUrl(p), "_blank", "noopener"),
          },
        },
      )
      close(false)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  const s = account.data?.summary
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{f.kind === "refund" ? "İade yap" : "Tahsilat al"}</DialogTitle>
          <DialogDescription>
            {[
              patientName,
              s
                ? s.balance > 0
                  ? `Borç ${formatMoney(s.balance)}`
                  : s.balance < 0
                    ? `Avans ${formatMoney(-s.balance)}`
                    : "Borç yok"
                : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <FieldGroup>
            <ToggleGroup
              type="single"
              variant="outline"
              value={f.kind}
              onValueChange={(v) => v && set({ kind: v as PaymentKind })}
              className="w-full"
            >
              <ToggleGroupItem value="payment" className="flex-1">
                Tahsilat
              </ToggleGroupItem>
              <ToggleGroupItem value="refund" className="flex-1">
                İade
              </ToggleGroupItem>
            </ToggleGroup>
            <Field>
              <FieldLabel htmlFor="pay-amount">Tutar (₺)</FieldLabel>
              <Input
                id="pay-amount"
                autoFocus
                inputMode="decimal"
                placeholder="0"
                value={f.amount}
                onChange={(e) => set({ amount: e.target.value })}
                aria-invalid={!!f.amount && !amount}
              />
              {s && s.planned > 0 && f.kind === "payment" ? (
                <FieldDescription>
                  Kabul edilen planlarda henüz yapılmamış {formatMoney(s.planned)} var; fazlası
                  avans olarak kalır.
                </FieldDescription>
              ) : null}
            </Field>
            <Field>
              <FieldLabel>Ödeme yöntemi</FieldLabel>
              <ToggleGroup
                type="single"
                variant="outline"
                value={f.method}
                onValueChange={(v) => v && set({ method: v as PaymentMethod })}
                className="grid w-full grid-cols-2"
              >
                {PAYMENT_METHODS.map((m) => (
                  <ToggleGroupItem key={m} value={m} className="text-xs">
                    {METHOD_LABELS[m]}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="pay-day">Tarih</FieldLabel>
                <Input
                  id="pay-day"
                  type="date"
                  max={today}
                  value={f.day}
                  onChange={(e) => e.target.value && set({ day: e.target.value })}
                />
              </Field>
              <Field>
                <FieldLabel>Plan (isteğe bağlı)</FieldLabel>
                <Select value={f.planId} onValueChange={(v) => set({ planId: v })}>
                  <SelectTrigger className="w-full" aria-label="Plan">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Genel hesap</SelectItem>
                    {account.data?.plans.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="pay-notes">Not</FieldLabel>
              <Textarea
                id="pay-notes"
                rows={2}
                maxLength={1000}
                value={f.notes}
                onChange={(e) => set({ notes: e.target.value })}
              />
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={() => close(false)}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={!valid || saving}>
              {f.kind === "refund" ? "İadeyi kaydet" : "Tahsilatı kaydet"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Payments are never deleted: cancelling keeps them listed, out of the balance. */
export function CancelPaymentDialog({
  payment,
  onOpenChange,
}: {
  payment: Payment | null
  onOpenChange: (o: boolean) => void
}) {
  const refresh = useRefreshFinance()
  const [reason, setReason] = useState("")
  const [saving, setSaving] = useState(false)
  const valid = reason.trim().length >= 3
  return (
    <Dialog
      open={!!payment}
      onOpenChange={(o) => {
        onOpenChange(o)
        if (!o) setReason("")
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {payment?.kind === "refund" ? "İade" : "Tahsilat"} iptal edilsin mi?
          </DialogTitle>
          <DialogDescription>
            {payment
              ? `Makbuz #${payment.receiptNo} · ${formatMoney(payment.amount)} · ${METHOD_LABELS[payment.method]}. `
              : null}
            Kayıt silinmez; “iptal” olarak listede kalır ve bakiyeden düşer. Geri alınamaz.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!payment || !valid) return
            setSaving(true)
            try {
              await api.post(`/payments/${payment.id}/cancel`, { reason: reason.trim() })
              refresh()
              toast.success("Hareket iptal edildi")
              onOpenChange(false)
              setReason("")
            } catch (err) {
              toast.error(errorMessage(err))
            } finally {
              setSaving(false)
            }
          }}
        >
          <Field>
            <FieldLabel htmlFor="cancel-reason">Gerekçe</FieldLabel>
            <Input
              id="cancel-reason"
              autoFocus
              maxLength={500}
              placeholder="Örn. yanlış tutar girildi"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Vazgeç
            </Button>
            <Button type="submit" variant="destructive" disabled={!valid || saving}>
              İptal et
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

const addMonths = (day: string, n: number) => {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number]
  const last = new Date(y, m - 1 + n + 1, 0).getDate()
  return dateInput(new Date(y, m - 1 + n, Math.min(d, last)))
}

/** Splits a debt into equal monthly instalments (preview mirrors the API's split). */
export function InstallmentDialog({
  patientId,
  defaultTotal,
  open,
  onOpenChange,
}: {
  patientId: string
  defaultTotal: number
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const refresh = useRefreshFinance()
  const [total, setTotal] = useState("")
  const [count, setCount] = useState("3")
  const [interval, setEvery] = useState("1")
  const [first, setFirst] = useState(() => addMonths(dateInput(wallNow()), 1))
  const [saving, setSaving] = useState(false)
  const amount = parseMoney(total)
  const n = Number(count)
  const every = Number(interval)
  const valid = !!amount && Number.isInteger(n) && n >= 1 && n <= 60
  const base = valid ? Math.floor(amount / n) : 0
  const preview = valid
    ? Array.from({ length: n }, (_, k) => ({
        due: addMonths(first, k * every),
        amount: k === n - 1 ? amount - base * (n - 1) : base,
      }))
    : []

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o)
        if (o) setTotal(defaultTotal > 0 ? moneyInput(defaultTotal) : "")
      }}
    >
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Taksit planı</DialogTitle>
          <DialogDescription>
            Bu andan sonraki tahsilatlar taksitlere vade sırasıyla sayılır.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!valid) return
            setSaving(true)
            try {
              await api.post<InstallmentPlan>(`/patients/${patientId}/installment-plans`, {
                total: amount,
                count: n,
                firstDueDate: first,
                intervalMonths: every,
              })
              refresh()
              toast.success("Taksit planı oluşturuldu")
              onOpenChange(false)
            } catch (err) {
              toast.error(errorMessage(err))
            } finally {
              setSaving(false)
            }
          }}
        >
          <div className="grid grid-cols-2 gap-4">
            <Field>
              <FieldLabel htmlFor="inst-total">Toplam (₺)</FieldLabel>
              <Input
                id="inst-total"
                inputMode="decimal"
                value={total}
                onChange={(e) => setTotal(e.target.value)}
                aria-invalid={!!total && !amount}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="inst-count">Taksit sayısı</FieldLabel>
              <Input
                id="inst-count"
                type="number"
                min={1}
                max={60}
                value={count}
                onChange={(e) => setCount(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="inst-first">İlk vade</FieldLabel>
              <Input
                id="inst-first"
                type="date"
                value={first}
                onChange={(e) => e.target.value && setFirst(e.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel>Aralık</FieldLabel>
              <Select value={interval} onValueChange={setEvery}>
                <SelectTrigger className="w-full" aria-label="Aralık">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="1">Her ay</SelectItem>
                  <SelectItem value="2">2 ayda bir</SelectItem>
                  <SelectItem value="3">3 ayda bir</SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </div>
          {preview.length ? (
            <ol className="grid max-h-48 gap-1 overflow-y-auto rounded-md border p-2 text-sm">
              {preview.map((p, k) => (
                <li key={k} className="flex justify-between gap-2 tabular-nums">
                  <span className="text-muted-foreground">
                    {k + 1}. {new Date(`${p.due}T12:00:00`).toLocaleDateString("tr-TR")}
                  </span>
                  <span>{formatMoney(p.amount)}</span>
                </li>
              ))}
            </ol>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={!valid || saving}>
              Oluştur
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
