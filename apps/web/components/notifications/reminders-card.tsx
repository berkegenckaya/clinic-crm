"use client"

import { ArrowRight, Bell } from "lucide-react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { NotificationItem, useNotifications } from "./notification-item"

/** Dashboard: the most urgent new notifications; hidden when there is nothing. */
export function RemindersCard() {
  const list = useNotifications()
  const fresh = list.data?.items.filter((n) => n.state === "new") ?? []
  if (!fresh.length) return null
  const high = fresh.filter((n) => n.severity === "high").length
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="size-4 text-primary" /> Hatırlatmalar
        </CardTitle>
        <CardDescription>
          {fresh.length} yeni{high ? ` · ${high} acil` : ""}
        </CardDescription>
        <CardAction>
          <Button variant="ghost" size="sm" className="text-muted-foreground" asChild>
            <Link href="/notifications">
              Tümü <ArrowRight />
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="grid gap-1 sm:grid-cols-2">
        {fresh.slice(0, 6).map((n) => (
          <NotificationItem key={n.key} n={n} compact />
        ))}
      </CardContent>
    </Card>
  )
}
