import { Suspense } from "react"
import { SessionGate, ShellSpinner } from "@/components/panel/panel-shell"
import { PrintShell } from "@/components/print/print-shell"

// Print pages (K-022): no panel chrome, always light, A4.
export default function PrintLayout({ children }: LayoutProps<"/[vertical]">) {
  return (
    <Suspense fallback={<ShellSpinner />}>
      <SessionGate>
        <PrintShell>{children}</PrintShell>
      </SessionGate>
    </Suspense>
  )
}
