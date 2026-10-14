import type { QueryClient } from "@tanstack/react-query"
import { ME_KEY } from "@/hooks/use-me"
import { api } from "./api"
import type { Me } from "./types"

/** Only same-site relative paths are accepted as redirect targets. */
export function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/dashboard"
}

/**
 * Where a freshly signed-in user goes: mandatory 2FA enrolment first, then
 * clinic selection when there are several, then the requested page.
 */
export async function routeAfterAuth(
  queryClient: QueryClient,
  next: string | null,
): Promise<string> {
  const me = await queryClient.fetchQuery({
    queryKey: ME_KEY,
    queryFn: () => api.get<Me>("/auth/me"),
    staleTime: 0,
  })
  if (me.mfaRequired) return `/two-factor?next=${encodeURIComponent(safeNext(next))}`
  if (!me.currentClinicId) return me.clinics.length ? "/select-clinic" : "/signup"
  return safeNext(next)
}
