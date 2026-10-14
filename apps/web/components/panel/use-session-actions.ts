"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { ME_KEY } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"

/** Logout and clinic switch; both drop every cached query of the old session. */
export function useSessionActions() {
  const router = useRouter()
  const queryClient = useQueryClient()

  const logout = async () => {
    try {
      await api.post("/auth/logout")
    } catch {
      // Session may already be gone; the cookies are cleared either way.
    }
    queryClient.clear()
    router.replace("/login")
  }

  const switchClinic = async (clinicId: string) => {
    try {
      await api.post("/auth/switch-clinic", { clinicId })
      queryClient.clear()
      await queryClient.invalidateQueries({ queryKey: ME_KEY })
      router.replace("/dashboard")
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return { logout, switchClinic }
}
