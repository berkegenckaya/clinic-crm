"use client"

import { useQuery } from "@tanstack/react-query"
import type { Permission } from "@clinic/contracts"
import { api } from "@/lib/api"
import type { Me } from "@/lib/types"

export const ME_KEY = ["me"] as const

export function useMe() {
  return useQuery({ queryKey: ME_KEY, queryFn: () => api.get<Me>("/auth/me"), staleTime: 60_000 })
}

/**
 * UI-only permission check (hides buttons). The API enforces the same rule;
 * never rely on this for security.
 */
export function useCan(permission: Permission): boolean {
  const { data } = useMe()
  return !!data?.permissions.includes(permission)
}
