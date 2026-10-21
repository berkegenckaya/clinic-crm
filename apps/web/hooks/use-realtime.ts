"use client"

import { useQueryClient } from "@tanstack/react-query"
import { useEffect } from "react"
import type { RealtimeEvent } from "@clinic/contracts"
import { api, SHOWCASE } from "@/lib/api"

/**
 * Live updates from other users (K-038). The stream says only what changed;
 * the matching queries are refetched through the normal endpoints. After a
 * reconnect everything that may have been missed is refetched once.
 */
export function useRealtime(clinicId: string | null) {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!clinicId || SHOWCASE || typeof EventSource === "undefined") return
    let source: EventSource | null = null
    let retry: ReturnType<typeof setTimeout> | undefined
    let failures = 0
    let opened = false
    let stopped = false

    const refetchAll = () => void queryClient.invalidateQueries({ queryKey: ["appointments"] })

    const connect = () => {
      source = new EventSource("/api/v1/events")
      source.onopen = () => {
        if (opened) refetchAll()
        opened = true
        failures = 0
      }
      source.onmessage = (e) => {
        try {
          const event = JSON.parse(e.data) as RealtimeEvent
          if (event.type === "appointments") refetchAll()
        } catch {
          // Ignore malformed events.
        }
      }
      source.onerror = () => {
        // The browser retries network drops itself; a closed stream (expired
        // session, server restart) is reopened here after refreshing the session.
        if (source?.readyState !== EventSource.CLOSED || stopped) return
        source.close()
        failures++
        retry = setTimeout(
          async () => {
            await api.get("/auth/me").catch(() => undefined)
            if (!stopped) connect()
          },
          Math.min(30_000, 1_000 * 2 ** failures),
        )
      }
    }

    connect()
    return () => {
      stopped = true
      clearTimeout(retry)
      source?.close()
    }
  }, [clinicId, queryClient])
}
