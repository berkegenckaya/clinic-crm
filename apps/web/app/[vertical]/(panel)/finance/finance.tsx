"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { PageHeader } from "@/components/page-header"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useCan } from "@/hooks/use-me"
import { CashTab } from "./cash-tab"
import { DebtorsTab } from "./debtors-tab"
import { EarningsTab } from "./earnings-tab"
import { ExpensesTab } from "./expenses-tab"
import { InstallmentsTab } from "./installments-tab"
import { PaymentsTab } from "./payments-tab"
import { SummaryTab } from "./summary-tab"

const TABS = {
  summary: "Özet",
  payments: "Tahsilatlar",
  debtors: "Borçlular",
  installments: "Taksitler",
  cash: "Kasa",
  expenses: "Giderler",
  earnings: "Hakediş",
} as const
type Tab = keyof typeof TABS

/** Finans (K-024): one page, a tab per question; the tab lives in the URL. */
export function Finance() {
  const canRead = useCan("finance.read")
  const search = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const tab = (Object.keys(TABS) as Tab[]).find((t) => t === search.get("tab")) ?? "summary"

  if (!canRead)
    return (
      <PageHeader
        title="Finans"
        description="Bu sayfa için muhasebe yetkisi gerekir. Tahsilatı hasta kartındaki Finans sekmesinden alabilirsiniz."
      />
    )

  return (
    <>
      <PageHeader
        title="Finans"
        description="Tahsilatlar, hasta borçları, kasa, giderler ve hekim hakedişleri."
      />
      <Tabs
        value={tab}
        onValueChange={(t) => router.replace(`${pathname}?tab=${t}`, { scroll: false })}
      >
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList>
            {(Object.keys(TABS) as Tab[]).map((t) => (
              <TabsTrigger key={t} value={t}>
                {TABS[t]}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="summary" className="mt-4">
          <SummaryTab onOpen={(t) => router.replace(`${pathname}?tab=${t}`, { scroll: false })} />
        </TabsContent>
        <TabsContent value="payments" className="mt-4">
          <PaymentsTab />
        </TabsContent>
        <TabsContent value="debtors" className="mt-4">
          <DebtorsTab />
        </TabsContent>
        <TabsContent value="installments" className="mt-4">
          <InstallmentsTab />
        </TabsContent>
        <TabsContent value="cash" className="mt-4">
          <CashTab />
        </TabsContent>
        <TabsContent value="expenses" className="mt-4">
          <ExpensesTab />
        </TabsContent>
        <TabsContent value="earnings" className="mt-4">
          <EarningsTab />
        </TabsContent>
      </Tabs>
    </>
  )
}
