import type { Metadata } from "next"
import { Suspense } from "react"
import { PageSkeleton } from "@/components/panel/panel-shell"
import { PatientDetail } from "./patient-detail"

export const metadata: Metadata = { title: "Hasta kartı" }

export default function PatientPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PatientDetail />
    </Suspense>
  )
}
