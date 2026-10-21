import type { Metadata } from "next"
import { Suspense } from "react"
import { PageSkeleton } from "@/components/panel/panel-shell"
import { VaccinationList } from "./vaccination-list"

export const metadata: Metadata = { title: "Aşılar" }

export default function VaccinationsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <VaccinationList />
    </Suspense>
  )
}
