"use client"

import { Settings, SquarePen } from "lucide-react"
import Link from "next/link"
import { AssistantChat } from "@/components/assistant/assistant-chat"
import { PageHeader } from "@/components/page-header"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { useCan } from "@/hooks/use-me"
import { useAssistant } from "@/lib/assistant"

/** Full-page view of the same conversation as the corner widget (K-026). */
export function Assistant() {
  const { chat, reset, status, ready } = useAssistant()
  const canManage = useCan("clinic.settings.manage")

  if (!status) return <Skeleton className="h-96" />

  if (!ready)
    return (
      <>
        <PageHeader title="AI asistan" />
        <Card className="max-w-2xl gap-3 p-6">
          <p className="font-medium">
            {status.configured ? "Asistan bu klinikte kapalı." : "Asistan şu an kullanılamıyor."}
          </p>
          <p className="text-sm text-muted-foreground">
            {status.configured
              ? "Asistan, sorularınızı cevaplamak için kliniğin verilerinden özetleri bir yapay zekâ servisine (OpenAI) gönderir. Bu yüzden klinik sahibi veya yöneticisi açmadıkça kapalıdır."
              : "Sunucuda yapay zekâ modeli tanımlı değil (OPENAI_API_KEY)."}
          </p>
          {status.configured ? (
            canManage ? (
              <div>
                <Button asChild variant="outline">
                  <Link href="/settings">
                    <Settings /> Klinik ayarlarında aç
                  </Link>
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Açılması için klinik yöneticinize başvurun.
              </p>
            )
          ) : null}
        </Card>
      </>
    )

  return (
    <>
      <PageHeader
        title="AI asistan"
        description="Randevular, hastalar, tedaviler ve finans hakkında soru sorun; yalnız okuma yapar."
        actions={
          <Button variant="outline" onClick={reset}>
            <SquarePen /> Yeni sohbet
          </Button>
        }
      />
      <Card className="mx-auto h-[calc(100svh-12rem)] min-h-96 w-full max-w-3xl gap-0 overflow-hidden py-0">
        <AssistantChat chat={chat} className="h-full" />
      </Card>
    </>
  )
}
