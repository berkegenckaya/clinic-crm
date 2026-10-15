"use client"

import { Bell, CheckCheck } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { NotificationItem, useMarkNotifications, useNotifications } from "./notification-item"

/** Header bell: unread count and the newest few; the full list is /notifications. */
export function NotificationBell() {
  const [open, setOpen] = useState(false)
  const list = useNotifications()
  const mark = useMarkNotifications()
  const fresh = list.data?.items.filter((n) => n.state === "new") ?? []
  const unread = list.data?.unread ?? 0

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unread ? `Bildirimler (${unread} yeni)` : "Bildirimler"}
        >
          <Bell />
          {unread ? (
            <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white tabular-nums">
              {unread > 99 ? "99+" : unread}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <span className="text-sm font-semibold">Bildirimler</span>
          {fresh.length ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs text-muted-foreground"
              onClick={() => mark({ action: "read", keys: fresh.map((n) => n.key) })}
            >
              <CheckCheck /> Tümü okundu
            </Button>
          ) : null}
        </div>
        <div className="max-h-[60svh] overflow-y-auto p-1">
          {fresh.length ? (
            fresh
              .slice(0, 8)
              .map((n) => (
                <NotificationItem key={n.key} n={n} compact onNavigate={() => setOpen(false)} />
              ))
          ) : (
            <p className="px-3 py-6 text-center text-sm text-muted-foreground">
              {list.isPending ? "Yükleniyor…" : "Yeni bildirim yok."}
            </p>
          )}
        </div>
        <div className="border-t p-1">
          <Button variant="ghost" size="sm" className="w-full" asChild>
            <Link href="/notifications" onClick={() => setOpen(false)}>
              Tüm bildirimler{fresh.length > 8 ? ` (+${fresh.length - 8})` : ""}
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
