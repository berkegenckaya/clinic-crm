"use client"

import { useQuery } from "@tanstack/react-query"
import { Info, Megaphone, Wrench, X } from "lucide-react"
import { useState } from "react"
import type { Announcement, AnnouncementLevel } from "@clinic/contracts"
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { api } from "@/lib/api"
import { cn } from "@/lib/utils"

const ICON: Record<AnnouncementLevel, typeof Info> = {
  info: Info,
  warning: Megaphone,
  maintenance: Wrench,
}

const KEY = "announcements:dismissed"

/** Dismissed ids are a per-browser convenience; storage may be unavailable. */
function readDismissed(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as string[]
  } catch {
    return []
  }
}

/** Platform announcements (K-034) above the page; each can be closed in this browser. */
export function Announcements() {
  const [dismissed, setDismissed] = useState<string[]>(readDismissed)
  const q = useQuery({
    queryKey: ["announcements"],
    queryFn: () => api.get<Announcement[]>("/announcements"),
    staleTime: 5 * 60_000,
    refetchInterval: 10 * 60_000,
  })
  const items = (q.data ?? []).filter((a) => !dismissed.includes(a.id))
  if (!items.length) return null

  const dismiss = (id: string) => {
    // Keep only ids that are still live, so the list does not grow forever.
    const live = new Set((q.data ?? []).map((a) => a.id))
    const next = [...dismissed.filter((d) => live.has(d)), id]
    setDismissed(next)
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {
      // Private window: closed for this visit only.
    }
  }

  return (
    <div className="grid gap-2">
      {items.map((a) => {
        const Icon = ICON[a.level]
        return (
          <Alert
            key={a.id}
            variant={a.level === "maintenance" ? "destructive" : "default"}
            className={cn(a.level === "warning" && "border-primary/40 bg-primary/5")}
          >
            <Icon />
            <AlertTitle>{a.title}</AlertTitle>
            {a.body ? (
              <AlertDescription className="whitespace-pre-line">{a.body}</AlertDescription>
            ) : null}
            <AlertAction>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Duyuruyu kapat"
                onClick={() => dismiss(a.id)}
              >
                <X />
              </Button>
            </AlertAction>
          </Alert>
        )
      })}
    </div>
  )
}
