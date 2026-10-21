"use client"

import { CheckCircle2, MailWarning, ShieldCheck, ShieldOff } from "lucide-react"
import { useState } from "react"
import { toast } from "sonner"
import { PageHeader } from "@/components/page-header"
import { TotpEnrollment } from "@/components/totp-enrollment"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useMe } from "@/hooks/use-me"

export function Security() {
  const { data: me } = useMe()
  const [enrolling, setEnrolling] = useState(false)

  if (!me) return <Skeleton className="h-64" />
  const { user } = me

  return (
    <>
      <PageHeader title="Güvenlik" description="Hesabınızın giriş ve doğrulama ayarları." />

      <div className="grid max-w-3xl gap-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {user.totpEnabled ? (
                <ShieldCheck className="size-4 text-chart-2" />
              ) : (
                <ShieldOff className="size-4 text-chart-3" />
              )}
              İki adımlı doğrulama
            </CardTitle>
            <CardDescription>
              Girişte şifrenize ek olarak telefonunuzdaki doğrulama uygulamasının ürettiği kod
              istenir.
            </CardDescription>
            <CardAction>
              {user.totpEnabled ? (
                <Badge variant="secondary">Açık</Badge>
              ) : (
                <Badge variant="outline">Kapalı</Badge>
              )}
            </CardAction>
          </CardHeader>
          {!user.totpEnabled ? (
            <CardContent>
              {enrolling ? (
                <TotpEnrollment
                  onDone={() => {
                    setEnrolling(false)
                    toast.success("İki adımlı doğrulama açıldı")
                  }}
                />
              ) : (
                <Button onClick={() => setEnrolling(true)}>Şimdi aç</Button>
              )}
            </CardContent>
          ) : null}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {user.emailVerified ? (
                <CheckCircle2 className="size-4 text-chart-2" />
              ) : (
                <MailWarning className="size-4 text-chart-3" />
              )}
              E-posta adresi
            </CardTitle>
            <CardDescription>{user.email}</CardDescription>
            <CardAction>
              {user.emailVerified ? (
                <Badge variant="secondary">Doğrulandı</Badge>
              ) : (
                <Badge variant="outline">Doğrulanmadı</Badge>
              )}
            </CardAction>
          </CardHeader>
          {!user.emailVerified ? (
            <CardContent className="text-sm text-muted-foreground">
              Kayıt sırasında gönderilen e-postadaki bağlantıya tıklayın. Şifre sıfırlama
              e-postaları yalnız doğrulanmış adrese güvenle ulaşır.
            </CardContent>
          ) : null}
        </Card>
      </div>
    </>
  )
}
