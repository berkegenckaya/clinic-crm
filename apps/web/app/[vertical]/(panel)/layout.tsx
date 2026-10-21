import { Suspense } from "react"
import { PanelShell, ShellSpinner } from "@/components/panel/panel-shell"

// PanelShell (and the sidebar/header inside it) read the URL with
// usePathname(); with cacheComponents that must happen inside Suspense.
// The shell renders a spinner until the session is known anyway.
export default function PanelLayout({ children }: LayoutProps<"/[vertical]">) {
  return (
    <Suspense fallback={<ShellSpinner />}>
      <PanelShell>{children}</PanelShell>
    </Suspense>
  )
}
