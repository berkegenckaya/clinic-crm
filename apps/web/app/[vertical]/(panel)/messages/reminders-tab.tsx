"use client"

import { useQuery } from "@tanstack/react-query"
import {
  AUDIENCE_VERTICALS,
  MESSAGE_AUDIENCES,
  renderMessage,
  type AudienceRow,
  type MessageAudience,
  type MessageAudienceResult,
  type MessageChannel,
  type MessagingStatus,
  type MessageRecord,
} from "@clinic/contracts"
import { Send } from "lucide-react"
import Link from "next/link"
import { useState } from "react"
import { toast } from "sonner"
import { ListPager, usePages } from "@/components/list-pager"
import { ReminderBadge } from "@/components/messaging/reminder-badge"
import { SendQueue } from "@/components/messaging/send-queue"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useVertical } from "@/components/vertical-provider"
import { useMe } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { formatPhone } from "@/lib/format"
import {
  AUDIENCE_HINTS,
  AUDIENCE_LABELS,
  CHANNEL_LABELS,
  MESSAGES_KEY,
  useRefreshMessages,
  useTemplates,
} from "@/lib/messaging"
import { cn } from "@/lib/utils"

const rowKey = (r: AudienceRow) => `${r.patient.id}:${r.relatedId ?? ""}`
/** Not reminded yet, or waited long enough for another reminder (V2.1). */
const due = (r: AudienceRow) => r.reminderState === "pending" || r.reminderState === "remind_again"

/** "Yarın (25 Ekim Pazartesi) …" or, after closed days, the weekday it jumps to (K-053). */
function workDayHint(day: string) {
  const date = new Date(`${day}T12:00:00`)
  const label = new Intl.DateTimeFormat("tr-TR", {
    day: "numeric",
    month: "long",
    weekday: "long",
  }).format(date)
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  const isTomorrow = date.toDateString() === tomorrow.toDateString()
  return isTomorrow
    ? `Yarın (${label}) randevusu olan hastalar.`
    : `${label} randevusu olan hastalar — aradaki günlerde klinik kapalı.`
}

export function RemindersTab() {
  const permissions = useMe().data?.permissions ?? []
  const vertical = useVertical()
  const audiences = MESSAGE_AUDIENCES.filter(
    (a) =>
      permissions.includes(AUDIENCE_LABELS[a].permission) &&
      (AUDIENCE_VERTICALS[a]?.includes(vertical) ?? true),
  )
  const [audience, setAudience] = useState<MessageAudience>(audiences[0] ?? "debtors")
  const [channel, setChannel] = useState<MessageChannel>("whatsapp")
  const status = useQuery({
    queryKey: ["messages", "status"],
    queryFn: () => api.get<MessagingStatus>("/messages/status"),
  })
  const [templateId, setTemplateId] = useState<string>("")
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [queue, setQueue] = useState<MessageRecord[] | null>(null)
  const [busy, setBusy] = useState(false)
  const refresh = useRefreshMessages()
  const templates = useTemplates()
  const list = useQuery({
    queryKey: [...MESSAGES_KEY, "audience", audience],
    queryFn: () => api.get<MessageAudienceResult>(`/messages/audience?audience=${audience}`),
  })
  const data = list.data
  const usable = (templates.data ?? []).filter(
    (t) => t.isActive && (t.purpose === data?.purpose || t.purpose === "general"),
  )
  const template = usable.find((t) => t.id === templateId) ?? usable[0]
  const sendable = (r: AudienceRow) => !!r.phoneE164 && (!data?.commercial || r.consent)
  const rows = data?.rows ?? []
  const pages = usePages(rows, 15)
  const picked = rows.filter((r) => selected.has(rowKey(r)) && sendable(r))
  const again = rows.filter((r) => r.reminderState === "remind_again").length

  const pickAudience = (a: MessageAudience) => {
    setAudience(a)
    setSelected(new Set())
    setTemplateId("")
  }

  const prepare = async (targets: AudienceRow[]) => {
    if (!template || !data || !targets.length) return
    setBusy(true)
    try {
      const sent = await api.post<MessageRecord[]>("/messages", {
        purpose: data.purpose,
        channel,
        templateId: template.id,
        messages: targets.map((r) => ({
          patientId: r.patient.id,
          relatedId: r.relatedId ?? undefined,
          body: renderMessage(template.body, r.vars),
        })),
      })
      setSelected(new Set())
      refresh()
      setQueue(sent)
    } catch (err) {
      toast.error(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-4">
      <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <ToggleGroup
          type="single"
          variant="outline"
          value={audience}
          onValueChange={(v) => v && pickAudience(v as MessageAudience)}
        >
          {audiences.map((a) => (
            <ToggleGroupItem key={a} value={a} className="px-3 whitespace-nowrap">
              {AUDIENCE_LABELS[a].label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <p className="text-sm text-muted-foreground">
        {audience === "tomorrow" && data?.day ? workDayHint(data.day) : AUDIENCE_HINTS[audience]}
      </p>

      <div className="flex flex-wrap items-center gap-2">
        <Select value={template?.id ?? ""} onValueChange={setTemplateId}>
          <SelectTrigger className="w-56" aria-label="Şablon">
            <SelectValue placeholder="Şablon yok" />
          </SelectTrigger>
          <SelectContent>
            {usable.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <ToggleGroup
          type="single"
          variant="outline"
          value={channel}
          onValueChange={(v) => v && setChannel(v as MessageChannel)}
        >
          <ToggleGroupItem value="whatsapp" className="px-3">
            WhatsApp
          </ToggleGroupItem>
          <ToggleGroupItem value="sms" className="px-3">
            SMS
          </ToggleGroupItem>
        </ToggleGroup>
        <Button
          className="ml-auto"
          disabled={!picked.length || !template || busy}
          onClick={() => void prepare(picked)}
        >
          <Send /> Seçilenlere gönder{picked.length ? ` (${picked.length})` : ""}
        </Button>
      </div>

      {channel === "sms" ? (
        <p className="-mt-2 text-xs text-muted-foreground">
          {status.data?.sms.enabled
            ? "SMS'ler kliniğin Netgsm hesabından hemen gönderilir."
            : "SMS'ler telefonunuzun mesaj uygulamasında hazır açılır. Otomatik gönderim için Klinik ayarları → SMS."}
        </p>
      ) : null}

      {data?.commercial ? (
        <Alert>
          <AlertDescription>
            Bu bir ticari iletidir (İYS): yalnız ticari ileti izni olan hastalar seçilebilir. İzin,
            hasta kartında &quot;Ticari ileti izni&quot; ile kaydedilir.
          </AlertDescription>
        </Alert>
      ) : null}

      {list.isPending ? (
        <Skeleton className="h-64" />
      ) : rows.length ? (
        <Card className="py-2">
          <CardContent className="px-3">
            <div className="flex items-center gap-3 border-b py-2 text-sm text-muted-foreground">
              <Checkbox
                aria-label="Hatırlatılacakların hepsini seç"
                checked={
                  picked.length > 0 &&
                  picked.length === rows.filter((r) => sendable(r) && due(r)).length
                }
                onCheckedChange={(c) =>
                  setSelected(
                    new Set(
                      c === true ? rows.filter((r) => sendable(r) && due(r)).map(rowKey) : [],
                    ),
                  )
                }
              />
              <span>
                {rows.length} kişi · {rows.filter((r) => r.lastMessageAt).length} kişiye gönderildi
                {again ? ` · ${again} tekrar hatırlatılacak` : ""}
              </span>
            </div>
            <ul className="divide-y">
              {pages.rows.map((r) => {
                const key = rowKey(r)
                const ok = sendable(r)
                return (
                  <li
                    key={key}
                    className={cn(
                      "flex items-start gap-3 py-3",
                      r.reminderState === "reminded" && "opacity-70",
                    )}
                  >
                    <Checkbox
                      className="mt-0.5"
                      aria-label={`${r.patient.firstName} ${r.patient.lastName} seç`}
                      disabled={!ok}
                      checked={selected.has(key)}
                      onCheckedChange={(c) =>
                        setSelected((s) => {
                          const next = new Set(s)
                          if (c === true) next.add(key)
                          else next.delete(key)
                          return next
                        })
                      }
                    />
                    <div className="grid min-w-0 flex-1 gap-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <Link
                          href={`/patients/${r.patient.id}`}
                          className="text-sm font-medium hover:underline"
                        >
                          {r.owner !== undefined
                            ? `${r.patient.firstName}${r.owner ? ` — ${r.owner}` : ""}`
                            : `${r.patient.firstName} ${r.patient.lastName}`}
                        </Link>
                        <span className="text-xs text-muted-foreground">
                          {r.phoneE164 ? formatPhone(r.phoneE164) : "Telefon yok"}
                        </span>
                        <ReminderBadge
                          state={r.reminderState}
                          count={r.reminderCount}
                          lastAt={r.lastMessageAt}
                        />
                        {data?.commercial && !r.consent ? (
                          <Badge variant="outline">İzin yok</Badge>
                        ) : null}
                      </div>
                      <span className="text-xs text-muted-foreground">{r.detail}</span>
                      {template ? (
                        <p
                          className={cn(
                            "line-clamp-2 text-sm text-muted-foreground/80",
                            !ok && "opacity-60",
                          )}
                        >
                          {renderMessage(template.body, r.vars)}
                        </p>
                      ) : null}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 shrink-0"
                      disabled={!ok || !template || busy}
                      onClick={() => void prepare([r])}
                    >
                      <Send /> {CHANNEL_LABELS[channel]}
                    </Button>
                  </li>
                )
              })}
            </ul>
            <ListPager {...pages} />
          </CardContent>
        </Card>
      ) : (
        <p className="py-6 text-center text-sm text-muted-foreground">Bu listede kimse yok.</p>
      )}

      {queue ? <SendQueue messages={queue} onClose={() => setQueue(null)} /> : null}
    </div>
  )
}
