import type { Metadata } from "next"
import { Suspense } from "react"
import { PageSkeleton } from "@/components/panel/panel-shell"
import { PatientList } from "./patient-list"

export const metadata: Metadata = { title: "Hastalar" }

export default function PatientsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PatientList />
    </Suspense>
  )
}
