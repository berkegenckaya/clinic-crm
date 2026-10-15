import type { Metadata } from "next"
import { Suspense } from "react"
import { PageSkeleton } from "@/components/panel/panel-shell"
import { Finance } from "./finance"

export const metadata: Metadata = { title: "Finans" }

export default function FinancePage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Finance />
    </Suspense>
  )
}
