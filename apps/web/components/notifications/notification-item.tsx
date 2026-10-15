"use client"

import { useQuery, useQueryClient } from "@tanstack/react-query"
import type { MarkNotificationsInput } from "@clinic/contracts"
import { AlarmClock, Check, MoreHorizontal, Phone, RotateCcw } from "lucide-react"
import Link from "next/link"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useMe } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatPhone } from "@/lib/format"
import {
  describe,
  NOTIFICATIONS_KEY,
  SEVERITY_DOT,
  type AppNotification,
  type NotificationList,
} from "@/lib/notifications"
import { cn } from "@/lib/utils"

export function useNotifications() {
  const me = useMe().data
  return useQuery({
    queryKey: [...NOTIFICATIONS_KEY, me?.currentClinicId],
    queryFn: () => api.get<NotificationList>("/notifications"),
    enabled: !!me?.currentClinicId,
    // No push channel yet: a minute is fresh enough for reminders.
    refetchInterval: 60_000,
    staleTime: 30_000,
  })
}

export function useMarkNotifications() {
  const queryClient = useQueryClient()
  return async (input: MarkNotificationsInput) => {
    try {
      await api.post("/notifications/mark", input)
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      await queryClient.invalidateQueries({ queryKey: NOTIFICATIONS_KEY })
    }
  }
}

const snoozeUntil = (days: number) => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  d.setHours(8, 0, 0, 0)
  return d.toISOString()
}

export function NotificationItem({
  n,
  compact,
  onNavigate,
}: {
  n: AppNotification
  compact?: boolean
  onNavigate?: () => void
}) {
  const mark = useMarkNotifications()
  const { title, detail, href } = describe(n)
  return (
    <div
      className={cn(
        "group flex items-start gap-3 rounded-md px-2 py-2 hover:bg-accent/50",
        n.state !== "new" && "opacity-70",
      )}
    >
      <span
        className={cn(
          "mt-1.5 size-2 shrink-0 rounded-full",
          n.state === "new" ? SEVERITY_DOT[n.severity] : "bg-muted-foreground/30",
        )}
        aria-hidden
      />
      <Link
        href={href}
        className="grid min-w-0 flex-1 gap-0.5"
        onClick={() => {
          if (n.state === "new") void mark({ action: "read", keys: [n.key] })
          onNavigate?.()
        }}
      >
        <span className={cn("text-sm", n.state === "new" && "font-medium")}>{title}</span>
        <span className={cn("text-xs text-muted-foreground", compact && "line-clamp-2")}>
          {detail}
          {n.state === "snoozed" && n.snoozedUntil
            ? ` · ${new Date(n.snoozedUntil).toLocaleDateString("tr-TR")} tarihine ertelendi`
            : null}
        </span>
      </Link>
      {!compact && n.patient?.phoneE164 ? (
        <Button size="icon" variant="ghost" className="size-7 shrink-0" asChild>
          <a
            href={`tel:${n.patient.phoneE164}`}
            aria-label={`Ara: ${formatPhone(n.patient.phoneE164)}`}
          >
            <Phone />
          </a>
        </Button>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon"
            variant="ghost"
            className="size-7 shrink-0"
            aria-label="Bildirim işlemleri"
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {n.state === "new" ? (
            <DropdownMenuItem onSelect={() => mark({ action: "read", keys: [n.key] })}>
              <Check /> Okundu
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem onSelect={() => mark({ action: "unread", keys: [n.key] })}>
              <RotateCcw /> Yeni olarak işaretle
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => mark({ action: "snooze", keys: [n.key], until: snoozeUntil(1) })}
          >
            <AlarmClock /> Yarına ertele
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => mark({ action: "snooze", keys: [n.key], until: snoozeUntil(7) })}
          >
            <AlarmClock /> 1 hafta ertele
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}
