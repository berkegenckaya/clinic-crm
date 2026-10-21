import {
  Activity,
  Check,
  CheckCheck,
  DatabaseBackup,
  Lightbulb,
  MessageCircle,
  RefreshCw,
} from "lucide-react"

// What happens after setup. Only promises that hold today: no hours, no
// response times (one developer). Backups follow docs/DR.md.

const ITEMS = [
  {
    Icon: MessageCircle,
    title: "Doğrudan destek",
    text: "WhatsApp ve telefonla, yazılımı geliştirenlere ulaşırsınız; arada çağrı merkezi yok.",
  },
  {
    Icon: RefreshCw,
    title: "Ücretsiz güncellemeler",
    text: "Yeni özellikler pakete dahil; kurulum ya da indirme gerekmeden panelinize gelir.",
  },
  {
    Icon: DatabaseBackup,
    title: "Otomatik yedek",
    text: "Verileriniz her gün yedeklenir; yedekten geri dönüş her hafta test edilir.",
  },
  {
    Icon: Activity,
    title: "Hata izleme",
    text: "Sistemde bir hata oluştuğunda haberimiz olur; çoğu sorunu siz bildirmeden görürüz.",
  },
  {
    Icon: Lightbulb,
    title: "İsteklerinizi dinliyoruz",
    text: "Klinikte eksik bulduğunuz bir şeyi söyleyin; yeni özellikleri kliniklerle birlikte belirliyoruz.",
  },
]

/** Drawn scene: a support chat, release notes and the last backup. Names are made up. */
function SupportScene() {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border bg-muted/50 p-5 md:p-8">
      <div className="flex flex-col gap-2 rounded-xl border bg-card p-4 text-sm shadow-md">
        <div className="max-w-[85%] self-start rounded-2xl rounded-tl-sm bg-muted px-3.5 py-2">
          Makbuzda klinik adresi eksik çıkıyor.
          <span className="mt-0.5 block text-right text-[10px] text-muted-foreground">10:12</span>
        </div>
        <div className="max-w-[85%] self-end rounded-2xl rounded-tr-sm bg-[#dcf8c6] px-3.5 py-2 text-[#111b21] dark:bg-[#005c4b] dark:text-[#e9edef]">
          Düzelttik, yeniden yazdırabilirsiniz.
          <span className="mt-0.5 flex items-center justify-end gap-1 text-[10px] opacity-70">
            10:31 <CheckCheck className="size-3.5 text-[#53bdeb]" />
          </span>
        </div>
      </div>

      <div className="rounded-xl border bg-card p-4 text-sm shadow-sm">
        <div className="flex items-center justify-between">
          <span className="font-semibold">Yeni sürüm</span>
          <span className="rounded-full bg-accent px-2 py-0.5 text-xs font-medium text-accent-foreground">
            Otomatik yüklendi
          </span>
        </div>
        <ul className="mt-3 flex flex-col gap-1.5 text-muted-foreground">
          {[
            "Aşı karnesi baskısı",
            "Takvimde süreyi sürükleyerek değiştirme",
            "Excel'den hasta aktarma",
          ].map((t) => (
            <li key={t} className="flex items-center gap-2">
              <span className="font-mono text-xs text-primary">+</span>
              {t}
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 shadow-sm">
          <Check className="size-3.5 text-chart-2" />
          Son yedek: bugün 03:00
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 shadow-sm">
          <Check className="size-3.5 text-chart-2" />
          Geri yükleme testi başarılı
        </span>
      </div>
    </div>
  )
}

export function Support() {
  return (
    <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
      <SupportScene />
      <ul className="flex flex-col gap-6">
        {ITEMS.map(({ Icon, title, text }) => (
          <li key={title} className="flex gap-4">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
              <Icon className="size-5" />
            </span>
            <span className="flex flex-col gap-1">
              <span className="font-semibold tracking-tight">{title}</span>
              <span className="text-sm leading-relaxed text-muted-foreground">{text}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
