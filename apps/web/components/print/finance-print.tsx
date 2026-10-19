"use client"

import { useQuery } from "@tanstack/react-query"
import { useParams, useSearchParams } from "next/navigation"
import { useEffect, useRef } from "react"
import { useAccount } from "@/components/finance/payment-dialogs"
import { Spinner } from "@/components/ui/spinner"
import { useMe } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { formatMoney, itemLocation } from "@/lib/clinical"
import { errorMessage } from "@/lib/errors"
import { METHOD_LABELS } from "@/lib/finance"
import { formatDate, formatDateTime, formatPhone } from "@/lib/format"
import type { Branch, Clinic, Patient } from "@/lib/types"
import { Info, Section, Table } from "./patient-print"

type Doc = "receipt" | "statement"
const TITLES: Record<Doc, string> = { receipt: "Tahsilat Makbuzu", statement: "Hesap Ekstresi" }
const EXPORT_KIND = { receipt: "receipt", statement: "account_statement" } as const

/** `/print/patients/:id/finance?doc=receipt&payment=…|statement` (K-024). No clinical data needed. */
export function FinancePrint() {
  const { id } = useParams<{ id: string }>()
  const search = useSearchParams()
  const doc: Doc = search.get("doc") === "receipt" ? "receipt" : "statement"
  const paymentId = search.get("payment")
  const me = useMe().data!

  const patient = useQuery({
    queryKey: ["patients", "detail", id],
    queryFn: () => api.get<Patient>(`/patients/${id}`),
  })
  const clinic = useQuery({ queryKey: ["clinic"], queryFn: () => api.get<Clinic>("/clinic") })
  const branches = useQuery({
    queryKey: ["branches"],
    queryFn: () => api.get<Branch[]>("/branches"),
  })
  const account = useAccount(id)

  const queries = [patient, clinic, account]
  const error = queries.find((q) => q.isError)?.error
  const ready = queries.every((q) => q.isSuccess)
  const payment = account.data?.payments.find((p) => p.id === paymentId)

  const recorded = useRef(false)
  useEffect(() => {
    if (!ready || recorded.current) return
    recorded.current = true
    void api
      .post(`/patients/${id}/exports`, {
        kind: EXPORT_KIND[doc],
        ...(doc === "receipt" && paymentId ? { paymentId } : {}),
      })
      .catch(() => {})
    const p = patient.data!
    document.title = `${TITLES[doc]} - ${p.firstName} ${p.lastName}`
  }, [ready, doc, id, paymentId, patient.data])

  if (error) return <p className="text-destructive">{errorMessage(error)}</p>
  if (!ready)
    return (
      <div className="flex justify-center py-24">
        <Spinner className="size-6 text-muted-foreground" />
      </div>
    )
  if (doc === "receipt" && !payment) return <p>Tahsilat bulunamadı.</p>

  const p = patient.data!
  const a = account.data!
  const branch = branches.data?.find((b) => b.isActive) ?? branches.data?.[0]

  return (
    <article className="grid gap-6">
      <header className="flex items-start justify-between gap-6 border-b pb-4">
        <div>
          <p className="text-lg font-semibold">{clinic.data!.name}</p>
          {branch ? (
            <p className="text-xs text-muted-foreground">
              {[branch.address, branch.phoneE164 ? formatPhone(branch.phoneE164) : null]
                .filter(Boolean)
                .join(" · ")}
            </p>
          ) : null}
        </div>
        <div className="text-right">
          <h1 className="text-base font-semibold">
            {doc === "receipt" && payment?.kind === "refund" ? "İade Belgesi" : TITLES[doc]}
          </h1>
          <p className="text-xs text-muted-foreground">
            {doc === "receipt" ? `No ${payment!.receiptNo}` : formatDate(new Date().toISOString())}
          </p>
        </div>
      </header>

      <dl className="grid grid-cols-3 gap-4">
        <Info label="Hasta">
          {p.firstName} {p.lastName}
        </Info>
        <Info label="Dosya no">{p.fileNo}</Info>
        {doc === "receipt" ? (
          <Info label="Tarih">{formatDateTime(payment!.paidAt)}</Info>
        ) : (
          <Info label="Bakiye">
            {a.summary.balance > 0
              ? `${formatMoney(a.summary.balance)} borç`
              : a.summary.balance < 0
                ? `${formatMoney(-a.summary.balance)} avans`
                : "Borç yok"}
          </Info>
        )}
      </dl>

      {doc === "receipt" ? (
        <Section title={payment!.kind === "refund" ? "İade" : "Tahsilat"}>
          {payment!.cancelledAt ? (
            <p className="font-semibold text-destructive">
              Bu hareket {formatDate(payment!.cancelledAt)} tarihinde iptal edildi.
            </p>
          ) : null}
          <dl className="grid grid-cols-3 gap-4">
            <Info label="Tutar">
              <span className="text-lg">{formatMoney(payment!.amount)}</span>
            </Info>
            <Info label="Ödeme yöntemi">{METHOD_LABELS[payment!.method]}</Info>
            <Info label="Plan">{payment!.planName ?? "Genel hesap"}</Info>
            <Info label="Tahsil eden">{payment!.collectedByName}</Info>
            <Info label="Not">{payment!.notes}</Info>
            <Info label="Güncel bakiye">
              {a.summary.balance > 0
                ? `${formatMoney(a.summary.balance)} borç`
                : a.summary.balance < 0
                  ? `${formatMoney(-a.summary.balance)} avans`
                  : "Borç yok"}
            </Info>
          </dl>
          <p className="text-[11px] text-muted-foreground">
            Bu belge tahsilat bilgisidir; mali değeri olan fatura veya e-arşiv belgesi yerine
            geçmez.
          </p>
          <div className="mt-8 grid grid-cols-2 gap-10">
            {["Teslim eden", "Teslim alan (kaşe, imza)"].map((l) => (
              <div key={l} className="grid gap-12">
                <span className="text-xs text-muted-foreground">{l}</span>
                <span className="border-b" />
              </div>
            ))}
          </div>
        </Section>
      ) : (
        <Section title="Hesap hareketleri">
          <Table
            head={["Tarih", "Açıklama", "Borç", "Ödeme"]}
            align={[2, 3]}
            rows={[
              ...a.charges.map((c) => ({
                date: c.date,
                cells: [
                  formatDate(c.date),
                  `${c.name} · ${itemLocation(c)}${c.discount ? ` (${formatMoney(c.discount)} indirim)` : ""}`,
                  formatMoney(c.price - c.discount),
                  "",
                ],
              })),
              ...a.payments
                .filter((x) => !x.cancelledAt)
                .map((x) => ({
                  date: x.paidAt,
                  cells: [
                    formatDate(x.paidAt),
                    `${x.kind === "refund" ? "İade" : "Tahsilat"} · ${METHOD_LABELS[x.method]} · Makbuz ${x.receiptNo}`,
                    x.kind === "refund" ? formatMoney(x.amount) : "",
                    x.kind === "payment" ? formatMoney(x.amount) : "",
                  ],
                })),
            ]
              .sort((x, y) => x.date.localeCompare(y.date))
              .map((r) => r.cells)}
            foot={[
              [
                "",
                "Toplam",
                formatMoney(a.summary.charged + a.summary.refunded),
                formatMoney(a.summary.received),
              ],
              [
                "",
                a.summary.balance >= 0 ? "Kalan borç" : "Avans",
                a.summary.balance >= 0 ? formatMoney(a.summary.balance) : "",
                a.summary.balance < 0 ? formatMoney(-a.summary.balance) : "",
              ],
            ]}
          />
          {a.installmentPlan ? (
            <>
              <h3 className="mt-2 text-sm font-semibold">Taksit planı</h3>
              <Table
                head={["#", "Vade", "Tutar", "Ödenen"]}
                align={[2, 3]}
                rows={a.installmentPlan.installments.map((i) => [
                  i.seq,
                  formatDate(`${i.dueDate}T12:00:00`),
                  formatMoney(i.amount),
                  formatMoney(i.paid),
                ])}
              />
            </>
          ) : null}
          {a.summary.planned ? (
            <p className="text-xs text-muted-foreground">
              Kabul edilen planlarda henüz yapılmamış {formatMoney(a.summary.planned)} tutarında
              tedavi var; yapıldıkça borca eklenir.
            </p>
          ) : null}
        </Section>
      )}

      <footer className="border-t pt-3 text-[11px] text-muted-foreground">
        {formatDateTime(new Date().toISOString())} tarihinde {me.user.fullName} tarafından
        oluşturuldu. Bu belge kişisel veri içerir; KVKK kapsamında korunmalıdır.
      </footer>
    </article>
  )
}
