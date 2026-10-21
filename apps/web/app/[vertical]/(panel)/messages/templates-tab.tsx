"use client"

import {
  MESSAGE_PURPOSES,
  MESSAGE_VARIABLES,
  renderMessage,
  VET_VARIABLE_LABELS,
  type MessageChannel,
  type MessagePurpose,
  type MessageTemplate,
  type MessageVariable,
} from "@clinic/contracts"
import { Pencil, Plus, Trash2 } from "lucide-react"
import { useRef, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useVertical } from "@/components/vertical-provider"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import {
  CHANNEL_LABELS,
  PURPOSE_LABELS,
  SAMPLE_VARS,
  useRefreshMessages,
  useTemplates,
} from "@/lib/messaging"

function TemplateDialog({
  template,
  onClose,
}: {
  template: MessageTemplate | null
  onClose: () => void
}) {
  const refresh = useRefreshMessages()
  const [name, setName] = useState(template?.name ?? "")
  const [purpose, setPurpose] = useState<MessagePurpose>(template?.purpose ?? "general")
  const [channel, setChannel] = useState<MessageChannel>(template?.channel ?? "whatsapp")
  const [body, setBody] = useState(template?.body ?? "")
  const [saving, setSaving] = useState(false)
  const box = useRef<HTMLTextAreaElement>(null)
  const valid = !!name.trim() && !!body.trim() && body.length <= 1000
  const vet = useVertical() === "vet"
  // {hayvan} and {asi} only mean something in a vet clinic (K-046).
  const variables = (Object.keys(MESSAGE_VARIABLES) as MessageVariable[]).filter(
    (v) => vet || (v !== "hayvan" && v !== "asi"),
  )
  const purposes = MESSAGE_PURPOSES.filter((p) => vet || p !== "vaccine_due")

  const insert = (v: MessageVariable) => {
    const el = box.current
    const token = `{${v}}`
    if (!el) return setBody((b) => b + token)
    const start = el.selectionStart
    const next = body.slice(0, start) + token + body.slice(el.selectionEnd)
    setBody(next)
    requestAnimationFrame(() => {
      el.focus()
      el.setSelectionRange(start + token.length, start + token.length)
    })
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{template ? "Şablonu düzenle" : "Yeni şablon"}</DialogTitle>
          <DialogDescription>Süslü parantezli alanlar her hasta için doldurulur.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!valid) return
            setSaving(true)
            const payload = { name: name.trim(), purpose, channel, body: body.trim() }
            try {
              if (template) await api.patch(`/messages/templates/${template.id}`, payload)
              else await api.post("/messages/templates", payload)
              refresh()
              toast.success("Şablon kaydedildi")
              onClose()
            } catch (err) {
              toast.error(errorMessage(err))
            } finally {
              setSaving(false)
            }
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="tpl-name">Ad</FieldLabel>
              <Input
                id="tpl-name"
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel>Konu</FieldLabel>
                <Select value={purpose} onValueChange={(v) => setPurpose(v as MessagePurpose)}>
                  <SelectTrigger className="w-full" aria-label="Konu">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {purposes.map((p) => (
                      <SelectItem key={p} value={p}>
                        {PURPOSE_LABELS[p]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              <Field>
                <FieldLabel>Varsayılan kanal</FieldLabel>
                <Select value={channel} onValueChange={(v) => setChannel(v as MessageChannel)}>
                  <SelectTrigger className="w-full" aria-label="Kanal">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="whatsapp">WhatsApp</SelectItem>
                    <SelectItem value="sms">SMS</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="tpl-body">Metin</FieldLabel>
              <Textarea
                id="tpl-body"
                ref={box}
                rows={4}
                maxLength={1000}
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
              <div className="flex flex-wrap gap-1">
                {variables.map((v) => (
                  <Button
                    key={v}
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-6 rounded-full px-2 text-xs"
                    title={(vet && VET_VARIABLE_LABELS[v]) || MESSAGE_VARIABLES[v]}
                    onClick={() => insert(v)}
                  >
                    {`{${v}}`}
                  </Button>
                ))}
              </div>
              <FieldDescription>
                {body.length}/1000 · SMS&apos;te 160 karakter bir mesaj sayılır.
              </FieldDescription>
            </Field>
            {body.trim() ? (
              <div className="rounded-lg bg-muted p-3 text-sm">
                <span className="mb-1 block text-xs text-muted-foreground">Önizleme</span>
                {renderMessage(body, SAMPLE_VARS)}
              </div>
            ) : null}
          </FieldGroup>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={!valid || saving}>
              Kaydet
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function TemplatesTab() {
  const templates = useTemplates()
  const refresh = useRefreshMessages()
  const [editing, setEditing] = useState<MessageTemplate | "new" | null>(null)
  const patch = async (t: MessageTemplate, body: Partial<MessageTemplate>) => {
    try {
      await api.patch(`/messages/templates/${t.id}`, body)
      refresh()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }
  const remove = async (t: MessageTemplate) => {
    try {
      await api.delete(`/messages/templates/${t.id}`)
      refresh()
      toast.success("Şablon silindi")
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <div className="grid gap-4">
      <div className="flex">
        <Button className="ml-auto" onClick={() => setEditing("new")}>
          <Plus /> Yeni şablon
        </Button>
      </div>
      {templates.isPending ? (
        <Skeleton className="h-64" />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {(templates.data ?? []).map((t) => (
            <Card key={t.id} className={t.isActive ? "" : "opacity-60"}>
              <CardHeader>
                <CardTitle className="text-base">{t.name}</CardTitle>
                <div className="flex flex-wrap gap-1">
                  <Badge variant="secondary">{PURPOSE_LABELS[t.purpose]}</Badge>
                  <Badge variant="outline">{CHANNEL_LABELS[t.channel]}</Badge>
                </div>
                <CardAction className="flex items-center gap-1">
                  <Switch
                    aria-label="Kullanımda"
                    checked={t.isActive}
                    onCheckedChange={(c) => void patch(t, { isActive: c })}
                  />
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-8"
                    aria-label="Düzenle"
                    onClick={() => setEditing(t)}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-8"
                    aria-label="Sil"
                    onClick={() => void remove(t)}
                  >
                    <Trash2 />
                  </Button>
                </CardAction>
              </CardHeader>
              <CardContent>
                <p className="text-sm whitespace-pre-line text-muted-foreground">{t.body}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      {editing ? (
        <TemplateDialog
          key={editing === "new" ? "new" : editing.id}
          template={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  )
}
