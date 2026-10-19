"use client"

import type { MessageRecord } from "@clinic/contracts"
import { Check, ExternalLink, SkipForward } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { api } from "@/lib/api"
import { errorMessage, smsErrorText } from "@/lib/errors"
import { formatPhone } from "@/lib/format"
import { CHANNEL_LABELS, STATUS_LABELS, useRefreshMessages } from "@/lib/messaging"

/**
 * Manual sending (K-032): each prepared message opens in WhatsApp or the SMS
 * app with its text filled in; opening it marks it sent, "Atla" cancels it.
 */
export function SendQueue({
  messages: initial,
  onClose,
}: {
  messages: MessageRecord[]
  onClose: () => void
}) {
  const refresh = useRefreshMessages()
  const [rows, setRows] = useState(initial)
  const done = rows.filter((r) => r.status !== "prepared").length
  // SMS through the clinic's provider (K-041) arrive already sent or failed.
  const automatic = rows.every((r) => r.provider !== "manual")
  const failed = rows.filter((r) => r.status === "failed").length
  const set = async (m: MessageRecord, status: "sent" | "cancelled") => {
    try {
      const next = await api.patch<MessageRecord>(`/messages/${m.id}`, { status })
      setRows((rs) => rs.map((r) => (r.id === m.id ? next : r)))
      refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{automatic ? "SMS gönderimi" : "Mesajları gönderin"}</DialogTitle>
          <DialogDescription>
            {automatic ? (
              <>
                {rows.length - failed} SMS gönderildi
                {failed ? `, ${failed} gönderilemedi` : ""}.
              </>
            ) : (
              <>
                Her mesaj {CHANNEL_LABELS[rows[0]?.channel ?? "whatsapp"]}&apos;ta metni hazır
                açılır; orada gönder&apos;e basın. {done}/{rows.length} tamamlandı.
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        <ul className="grid gap-2">
          {rows.map((m) => (
            <li key={m.id} className="grid gap-2 rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {m.patient.firstName} {m.patient.lastName}
                  <span className="ml-2 text-xs font-normal text-muted-foreground">
                    {formatPhone(m.toPhone)}
                  </span>
                </span>
                {m.status === "prepared" ? null : (
                  <Badge
                    variant={
                      m.status === "sent"
                        ? "secondary"
                        : m.status === "failed"
                          ? "destructive"
                          : "outline"
                    }
                  >
                    {STATUS_LABELS[m.status]}
                  </Badge>
                )}
              </div>
              <p className="line-clamp-3 text-sm whitespace-pre-line text-muted-foreground">
                {m.body}
              </p>
              {m.status === "failed" && m.error ? (
                <p className="text-xs text-destructive">{smsErrorText(m.error)}</p>
              ) : null}
              {m.status === "prepared" && m.link ? (
                <div className="flex gap-2">
                  <Button asChild size="sm" className="h-8">
                    <a
                      href={m.link}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => void set(m, "sent")}
                    >
                      <ExternalLink /> {CHANNEL_LABELS[m.channel]}&apos;ta aç
                    </a>
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8"
                    onClick={() => void set(m, "cancelled")}
                  >
                    <SkipForward /> Atla
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button variant={done === rows.length ? "default" : "outline"} onClick={onClose}>
            {done === rows.length ? (
              <>
                <Check /> Bitti
              </>
            ) : (
              "Sonra devam et"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
