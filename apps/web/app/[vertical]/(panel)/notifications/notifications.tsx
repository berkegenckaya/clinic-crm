"use client"

import { BellOff, CheckCheck } from "lucide-react"
import { useState } from "react"
import { ListPager, usePages } from "@/components/list-pager"
import {
  NotificationItem,
  useMarkNotifications,
  useNotifications,
} from "@/components/notifications/notification-item"
import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { KIND_GROUPS, type KindGroup, type NotificationState } from "@/lib/notifications"

const STATE_LABELS: Record<NotificationState, string> = {
  new: "Yeni",
  snoozed: "Ertelenen",
  read: "Okunan",
}

export function Notifications() {
  const list = useNotifications()
  const mark = useMarkNotifications()
  const [state, setState] = useState<NotificationState>("new")
  const [group, setGroup] = useState<KindGroup | "all">("all")

  const all = list.data?.items ?? []
  const kinds = group === "all" ? null : (KIND_GROUPS[group].kinds as readonly string[])
  const rows = all.filter((n) => n.state === state && (!kinds || kinds.includes(n.kind)))
  const pager = usePages(rows, 20)
  const count = (s: NotificationState) => all.filter((n) => n.state === s).length

  return (
    <>
      <PageHeader
        title="Bildirimler"
        description="Geciken taksitler, randevular ve bekleyen tedaviler. İş bitince bildirim kendiliğinden kalkar."
        actions={
          state === "new" && rows.length ? (
            <Button
              variant="outline"
              onClick={() => mark({ action: "read", keys: rows.map((n) => n.key) })}
            >
              <CheckCheck /> Tümünü okundu yap
            </Button>
          ) : null
        }
      />
      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={state} onValueChange={(v) => setState(v as NotificationState)}>
          <TabsList>
            {(Object.keys(STATE_LABELS) as NotificationState[]).map((s) => (
              <TabsTrigger key={s} value={s}>
                {STATE_LABELS[s]}
                {count(s) ? (
                  <span className="ml-1 text-muted-foreground tabular-nums">{count(s)}</span>
                ) : null}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Select value={group} onValueChange={(v) => setGroup(v as KindGroup | "all")}>
          <SelectTrigger className="w-48" aria-label="Tür">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Tüm türler</SelectItem>
            {(Object.keys(KIND_GROUPS) as KindGroup[]).map((g) => (
              <SelectItem key={g} value={g}>
                {KIND_GROUPS[g].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Card>
        <CardContent>
          {list.isPending ? (
            <Skeleton className="h-40" />
          ) : rows.length ? (
            <>
              <div className="grid gap-1">
                {pager.rows.map((n) => (
                  <NotificationItem key={n.key} n={n} />
                ))}
              </div>
              <ListPager {...pager} />
            </>
          ) : (
            <Empty>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BellOff />
                </EmptyMedia>
                <EmptyTitle>{state === "new" ? "Yeni bildirim yok" : "Liste boş"}</EmptyTitle>
                <EmptyDescription>
                  {state === "new" ? "Şu an ilgilenmeniz gereken bir şey görünmüyor." : null}
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          )}
        </CardContent>
      </Card>
    </>
  )
}
