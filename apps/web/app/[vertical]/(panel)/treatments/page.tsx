import type { Metadata } from "next"
import { Suspense } from "react"
import { PageSkeleton } from "@/components/panel/panel-shell"
import { Treatments } from "./treatments"

export const metadata: Metadata = { title: "Tedaviler" }

export default function TreatmentsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Treatments />
    </Suspense>
  )
}
