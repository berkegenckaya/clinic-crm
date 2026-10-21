"use client"

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { useState } from "react"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { VerticalProvider } from "@/components/vertical-provider"
import { ApiError } from "@/lib/api"
import type { ClinicVertical } from "@/lib/vertical"

export function Providers({
  vertical,
  children,
}: {
  vertical: ClinicVertical
  children: React.ReactNode
}) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // 4xx answers are final (permissions, not found); retry only network/5xx.
            retry: (count, e) => !(e instanceof ApiError && e.status < 500) && count < 2,
            refetchOnWindowFocus: false,
          },
        },
      }),
  )
  return (
    <QueryClientProvider client={client}>
      <VerticalProvider value={vertical}>
        <TooltipProvider delayDuration={300}>
          {children}
          <Toaster richColors position="top-right" />
        </TooltipProvider>
      </VerticalProvider>
    </QueryClientProvider>
  )
}
