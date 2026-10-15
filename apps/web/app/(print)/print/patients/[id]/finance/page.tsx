import type { Metadata } from "next"
import { Suspense } from "react"
import { ShellSpinner } from "@/components/panel/panel-shell"
import { FinancePrint } from "@/components/print/finance-print"

export const metadata: Metadata = { title: "Yazdır" }

export default function FinancePrintPage() {
  return (
    <Suspense fallback={<ShellSpinner />}>
      <FinancePrint />
    </Suspense>
  )
}
