"use client"

import { Download, Info } from "lucide-react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { usePeriod } from "@/components/finance/period-picker"
import { PageHeader } from "@/components/page-header"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { useCan } from "@/hooks/use-me"
import { exportCsv } from "@/lib/csv"
import { errorMessage } from "@/lib/errors"
import { CHANNEL_LABELS, PURPOSE_LABELS, STATUS_LABELS } from "@/lib/messaging"
import { HistoryTab, useMessageLog, when } from "./history-tab"
import { RemindersTab } from "./reminders-tab"
import { TemplatesTab } from "./templates-tab"

const TABS = { reminders: "Hatırlatmalar", history: "Gönderilenler", templates: "Şablonlar" }
type Tab = keyof typeof TABS

/** İletişim (K-032): who to remind, the message log and templates. */
export function Messages() {
  const canSend = useCan("messages.send")
  const search = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const tab = (Object.keys(TABS) as Tab[]).find((t) => t === search.get("tab")) ?? "reminders"
  const period = usePeriod("this_month")
  const log = useMessageLog(period.range)

  if (!canSend)
    return <PageHeader title="İletişim" description="Bu sayfa için mesaj yetkisi gerekir." />

  return (
    <>
      <PageHeader
        title="İletişim"
        description="Randevu, borç ve taksit hatırlatmaları; kontrol çağrısı ve doğum günü mesajları."
        actions={
          tab === "history" ? (
            <Button
              variant="outline"
              disabled={!log.data?.length}
              onClick={() =>
                exportCsv(
                  "messages",
                  "mesajlar",
                  ["Tarih", "Hasta", "Dosya no", "Konu", "Kanal", "Durum", "Kim"],
                  (log.data ?? []).map((m) => [
                    when(m.createdAt),
                    `${m.patient.firstName} ${m.patient.lastName}`,
                    m.patient.fileNo,
                    PURPOSE_LABELS[m.purpose],
                    CHANNEL_LABELS[m.channel],
                    STATUS_LABELS[m.status],
                    m.memberName,
                  ]),
                ).catch((e) => toast.error(errorMessage(e)))
              }
            >
              <Download /> Excel&apos;e aktar
            </Button>
          ) : null
        }
      />
      <Alert>
        <Info />
        <AlertDescription>
          Mesajlar şimdilik WhatsApp ya da telefonunuzun SMS uygulamasında metni hazır açılır,
          gönder&apos;e siz basarsınız. SMS veya WhatsApp Business hesabı bağlandığında aynı
          ekrandan otomatik gönderilecek.
        </AlertDescription>
      </Alert>
      <Tabs
        value={tab}
        onValueChange={(t) => router.replace(`${pathname}?tab=${t}`, { scroll: false })}
      >
        <TabsList>
          {(Object.keys(TABS) as Tab[]).map((t) => (
            <TabsTrigger key={t} value={t}>
              {TABS[t]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="reminders" className="mt-4">
          <RemindersTab />
        </TabsContent>
        <TabsContent value="history" className="mt-4">
          <HistoryTab period={period} />
        </TabsContent>
        <TabsContent value="templates" className="mt-4">
          <TemplatesTab />
        </TabsContent>
      </Tabs>
    </>
  )
}
