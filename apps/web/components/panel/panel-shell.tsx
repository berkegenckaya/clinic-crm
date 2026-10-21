"use client"

import { useQuery } from "@tanstack/react-query"
import { usePathname, useRouter } from "next/navigation"
import { useEffect } from "react"
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { useMe } from "@/hooks/use-me"
import { useRealtime } from "@/hooks/use-realtime"
import { api, ApiError } from "@/lib/api"
import { setClinicTimeZone } from "@/lib/calendar"
import type { Clinic } from "@/lib/types"
import { AssistantWidget } from "@/components/assistant/assistant-widget"
import { useVertical, VerticalProvider } from "@/components/vertical-provider"
import { Announcements } from "./announcements"
import { AppSidebar } from "./app-sidebar"
import { SiteHeader } from "./site-header"

/**
 * Session gate. Session problems send the user to the right auth step:
 * no session → /login, 2FA enrolment due → /two-factor, no clinic → /select-clinic.
 * Children render only for a ready session (panel and print pages).
 */
export function SessionGate({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const { data: me, error } = useMe()
  const hostVertical = useVertical()

  const redirect = (() => {
    const next = encodeURIComponent(pathname)
    if (error instanceof ApiError && error.status === 401) return `/login?next=${next}`
    if (!me) return null
    if (me.mfaRequired) return `/two-factor?next=${next}`
    if (!me.currentClinicId) return me.clinics.length ? "/select-clinic" : "/signup"
    return null
  })()

  useEffect(() => {
    if (redirect) router.replace(redirect)
  }, [redirect, router])

  if (!me || redirect) {
    return error && !redirect ? (
      <div className="flex min-h-svh items-center justify-center">
        <p className="text-sm text-muted-foreground">Sunucuya ulaşılamadı. Sayfayı yenileyin.</p>
      </div>
    ) : (
      <ShellSpinner />
    )
  }
  // The selected clinic decides the brand, whatever host it was opened on (K-044).
  return <VerticalProvider value={me.vertical ?? hostVertical}>{children}</VerticalProvider>
}

/** Panel layout behind the session gate. */
export function PanelShell({ children }: { children: React.ReactNode }) {
  return (
    <SessionGate>
      <PanelLayout>{children}</PanelLayout>
    </SessionGate>
  )
}

function PanelLayout({ children }: { children: React.ReactNode }) {
  const me = useMe().data!
  const clinic = useQuery({ queryKey: ["clinic"], queryFn: () => api.get<Clinic>("/clinic") })
  // Calendar times follow the clinic's time zone, not the browser's (K-038).
  setClinicTimeZone(clinic.data?.timezone)
  useRealtime(me.currentClinicId)
  return (
    <SidebarProvider>
      <AppSidebar me={me} />
      <SidebarInset>
        <SiteHeader />
        <div className="flex flex-1 flex-col gap-6 p-4 md:p-6">
          <Announcements />
          {children}
        </div>
      </SidebarInset>
      <AssistantWidget />
    </SidebarProvider>
  )
}

/** Full-screen loading state while the session is checked (also the Suspense fallback). */
export function ShellSpinner() {
  return (
    <div className="flex min-h-svh items-center justify-center">
      <Spinner className="size-6 text-muted-foreground" />
    </div>
  )
}

export function PageSkeleton() {
  return (
    <div className="grid gap-6">
      <Skeleton className="h-9 w-56" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-28" />
        ))}
      </div>
      <Skeleton className="h-72" />
    </div>
  )
}
