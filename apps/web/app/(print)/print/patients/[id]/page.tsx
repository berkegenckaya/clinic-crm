import type { Metadata } from "next"
import { Suspense } from "react"
import { ShellSpinner } from "@/components/panel/panel-shell"
import { PatientPrint } from "@/components/print/patient-print"

export const metadata: Metadata = { title: "Yazdır" }

export default function PatientPrintPage() {
  return (
    <Suspense fallback={<ShellSpinner />}>
      <PatientPrint />
    </Suspense>
  )
}
