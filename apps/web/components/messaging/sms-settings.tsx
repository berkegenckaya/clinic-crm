"use client"

import type { SmsSettings as Settings } from "@clinic/contracts"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CheckCircle2, Send, TriangleAlert } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { api } from "@/lib/api"
import { errorMessage, smsErrorText } from "@/lib/errors"
import { formatDateTime } from "@/lib/format"

const KEY = ["integrations", "sms"]

/**
 * The clinic's own Netgsm account (K-041). With it on, SMS reminders from
 * İletişim go out directly; WhatsApp is still opened by hand.
 */
export function SmsSettings() {
  const q = useQuery({ queryKey: KEY, queryFn: () => api.get<Settings>("/integrations/sms") })
  if (q.isPending) return <Skeleton className="h-80" />
  return <SmsForm key={q.data ? "saved" : "new"} saved={q.data ?? null} />
}

function SmsForm({ saved }: { saved: Settings }) {
  const queryClient = useQueryClient()
  const [username, setUsername] = useState(saved?.username ?? "")
  const [password, setPassword] = useState("")
  const [header, setHeader] = useState(saved?.header ?? "")
  const [enabled, setEnabled] = useState(saved?.enabled ?? false)
  const [phone, setPhone] = useState("")
  const update = (s: Settings) => {
    queryClient.setQueryData(KEY, s)
    void queryClient.invalidateQueries({ queryKey: ["messages", "status"] })
  }

  const save = useMutation({
    mutationFn: () =>
      api.put<Settings>("/integrations/sms", {
        provider: "netgsm",
        username: username.trim(),
        password: password || undefined,
        header: header.trim(),
        enabled,
      }),
    onSuccess: (s) => {
      update(s)
      setPassword("")
      toast.success("SMS ayarları kaydedildi")
    },
    onError: (e) => toast.error(errorMessage(e)),
  })
  const test = useMutation({
    mutationFn: () => api.post<Settings>("/integrations/sms/test", { phone }),
    onSuccess: (s) => {
      update(s)
      toast.success("Test SMS'i gönderildi")
    },
    onError: (e) => {
      toast.error(errorMessage(e))
      void queryClient.invalidateQueries({ queryKey: KEY })
    },
  })

  const ready = username.trim() && header.trim() && (saved || password)

  return (
    <Card>
      <CardHeader>
        <CardTitle>SMS gönderimi</CardTitle>
        <CardDescription>
          Kliniğinizin Netgsm hesabı. Açıkken İletişim&apos;teki SMS hatırlatmaları doğrudan
          gönderilir; WhatsApp mesajları yine sizin tarafınızdan açılır.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        {saved?.lastError ? (
          <Alert variant="destructive">
            <TriangleAlert />
            <AlertTitle>Son gönderim başarısız</AlertTitle>
            <AlertDescription>{smsErrorText(saved.lastError)}</AlertDescription>
          </Alert>
        ) : saved?.verifiedAt ? (
          <Alert>
            <CheckCircle2 />
            <AlertTitle>Hesap çalışıyor</AlertTitle>
            <AlertDescription>
              Son başarılı test: {formatDateTime(saved.verifiedAt)}
            </AlertDescription>
          </Alert>
        ) : null}
        <form
          className="grid gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            if (ready) save.mutate()
          }}
        >
          <FieldGroup className="grid gap-4 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="sms-user">Netgsm kullanıcı adı</FieldLabel>
              <Input
                id="sms-user"
                autoComplete="off"
                value={username}
                maxLength={64}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="850xxxxxxx"
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="sms-pass">API şifresi</FieldLabel>
              <Input
                id="sms-pass"
                type="password"
                autoComplete="new-password"
                value={password}
                maxLength={128}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={saved ? "Kayıtlı — değiştirmek için yazın" : ""}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="sms-header">SMS başlığı</FieldLabel>
              <Input
                id="sms-header"
                value={header}
                maxLength={11}
                onChange={(e) => setHeader(e.target.value.replace(/\s/g, ""))}
                placeholder="KLINIKADI"
              />
              <FieldDescription>
                Netgsm&apos;de onaylı gönderici adı (en çok 11 karakter, boşluksuz).
              </FieldDescription>
            </Field>
            <Field orientation="horizontal" className="items-center self-start sm:pt-7">
              <Switch id="sms-on" checked={enabled} onCheckedChange={setEnabled} />
              <FieldLabel htmlFor="sms-on">SMS&apos;leri bu hesaptan gönder</FieldLabel>
            </Field>
          </FieldGroup>
          <div>
            <Button type="submit" disabled={!ready || save.isPending}>
              {save.isPending ? <Spinner /> : null}
              Kaydet
            </Button>
          </div>
        </form>
        {saved ? (
          <form
            className="grid gap-2 border-t pt-5"
            onSubmit={(e) => {
              e.preventDefault()
              if (phone.trim()) test.mutate()
            }}
          >
            <FieldLabel htmlFor="sms-test">Test SMS&apos;i gönder</FieldLabel>
            <div className="flex flex-wrap gap-2">
              <Input
                id="sms-test"
                className="w-56"
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="05xx xxx xx xx"
              />
              <Button type="submit" variant="outline" disabled={!phone.trim() || test.isPending}>
                {test.isPending ? <Spinner /> : <Send />}
                Gönder
              </Button>
            </div>
            <FieldDescription>
              Kendi numaranıza kısa bir test mesajı gider; hasta kaydı oluşmaz.
            </FieldDescription>
          </form>
        ) : null}
      </CardContent>
    </Card>
  )
}
