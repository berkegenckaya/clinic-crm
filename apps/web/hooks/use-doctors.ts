"use client"

import { useQuery } from "@tanstack/react-query"
import { useMe } from "@/hooks/use-me"
import { api } from "@/lib/api"
import type { Member } from "@/lib/types"

const TREATING_ROLES = ["owner", "admin", "doctor"]

/** Active members who can be a plan's responsible doctor, and the current user's membership. */
export function useDoctors() {
  const me = useMe()
  const members = useQuery({ queryKey: ["members"], queryFn: () => api.get<Member[]>("/members") })
  const doctors = (members.data ?? []).filter((m) => m.isActive && TREATING_ROLES.includes(m.role))
  const self = doctors.find((m) => m.userId === me.data?.user.id) ?? null
  return { doctors, self }
}
