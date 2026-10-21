import { Suspense } from "react"
import { AdminShell } from "@/components/admin/admin-shell"
import { ShellSpinner } from "@/components/panel/panel-shell"

// AdminShell reads the URL (usePathname); with cacheComponents that must be inside Suspense.
export default function AdminConsoleLayout({ children }: LayoutProps<"/[vertical]/admin">) {
  return (
    <Suspense fallback={<ShellSpinner />}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  )
}
