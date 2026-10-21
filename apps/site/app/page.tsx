import { Check, ChevronDown, FileClock, KeyRound, Lock, Users } from "lucide-react"
import { AssistantDemo } from "@/components/assistant-demo"
import { ClosingCta, SiteFooter } from "@/components/closing"
import { Features } from "@/components/features"
import { Showcase } from "@/components/showcase"
import { SiteHeader } from "@/components/site-header"
import { Steps } from "@/components/steps"
import { Support } from "@/components/support"
import { contactHref, SITE } from "@/site.config"

const NAV = [
  { href: "#ozellikler", label: "Özellikler" },
  { href: "#nasil", label: "Nasıl başlarız" },
  { href: "#paketler", label: "Paketler" },
  { href: "#sss", label: "Sorular" },
]

const SECURITY = [
  {
    Icon: Lock,
    title: "Klinikler birbirinden ayrık",
    text: "Her kayıt veritabanı seviyesinde kliniğinize bağlı; başka bir klinik verinizi göremez.",
  },
  {
    Icon: KeyRound,
    title: "İki adımlı giriş",
    text: "Şifrenin yanında doğrulama uygulamasından tek kullanımlık kod.",
  },
  {
    Icon: Users,
    title: "Rol bazlı yetki",
    text: "Hekim, asistan ve muhasebe yalnız kendi işini görür.",
  },
  {
    Icon: FileClock,
    title: "İşlem geçmişi",
    text: "Hasta kaydını kimin açtığı ve neyi değiştirdiği kayıt altında.",
  },
]

const PACKAGES = [
  {
    name: "Başlangıç",
    who: "Tek hekimli klinikler",
    items: [
      "Randevu ve hasta kartı",
      "Diş şeması / aşı karnesi",
      "Tahsilat ve borç takibi",
      "AI asistan",
    ],
  },
  {
    name: "Klinik",
    who: "Birden çok hekim ve asistan",
    items: [
      "Başlangıç'taki her şey",
      "Taksit, kasa, gider, hakediş",
      "Stok, hatırlatmalar, raporlar",
      "Geniş AI kullanımı",
    ],
    featured: true,
  },
  {
    name: "Çok şubeli",
    who: "Şube ve ünite yönetimi",
    items: [
      "Klinik'teki her şey",
      "Şubeler ve üniteler",
      "Şube bazında raporlar",
      "En geniş AI kullanımı",
    ],
  },
]

const FAQ = [
  {
    q: "Kurulum ne kadar sürer?",
    a: "Şube, ekip ve fiyat listesi birkaç gün içinde hazır olur. Hasta listenizi Excel'den aktarırız.",
  },
  {
    q: "Verilerim nerede, güvende mi?",
    a: "Her klinik verisi veritabanı seviyesinde ayrı tutulur, giriş iki adımlı doğrulamayla yapılır, hasta kaydına yapılan her erişim işlem geçmişine yazılır. Kişisel verilerin korunmasıyla ilgili ayrıntıları görüşmede paylaşırız.",
  },
  {
    q: "Veteriner klinikleri için de uygun mu?",
    a: "Evet. Sahip ve hayvan kartı, aşı takvimi, aşı hatırlatmaları ve hizmet listesi veterinerlere göre hazırlandı.",
  },
  {
    q: "Telefondan kullanılabilir mi?",
    a: "Evet, panel tarayıcıda çalışır; bilgisayar, tablet ve telefonda aynı hesapla kullanılır. Kurulum gerekmez.",
  },
  {
    q: "AI asistan verimi kendi başına değiştirir mi?",
    a: "Hayır. Asistan randevu ya da tahsilat önerdiğinde siz onaylamadan hiçbir kayıt yapılmaz.",
  },
  {
    q: "Fiyatlar nasıl belirleniyor?",
    a: "Hekim ve şube sayısına göre. Kliniğinize uygun teklifi görüşmede hazırlıyoruz.",
  },
]

const ctaPrimary =
  "inline-flex h-10 items-center justify-center rounded-full bg-primary px-6 text-sm font-medium text-primary-foreground shadow-sm transition active:scale-95 hover:bg-primary/90"
const ctaSecondary =
  "inline-flex h-10 items-center justify-center rounded-full border bg-card px-6 text-sm font-medium transition active:scale-95 hover:bg-muted"

function Section({
  id,
  title,
  lead,
  children,
}: {
  id?: string
  title: string
  lead?: string
  children: React.ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-16 border-b px-4 py-16 md:px-10 md:py-20">
      <div className="mx-auto mb-10 flex max-w-xl flex-col items-center gap-3 text-center">
        <h2 className="text-3xl font-semibold tracking-tighter text-balance md:text-4xl">
          {title}
        </h2>
        {lead && <p className="font-medium text-balance text-muted-foreground">{lead}</p>}
      </div>
      {children}
    </section>
  )
}

export default function Home() {
  const quote = contactHref(`Merhaba, ${SITE.name} için teklif almak istiyorum.`)
  return (
    <>
      <SiteHeader
        name={SITE.name}
        vetName={SITE.vetName}
        nav={NAV}
        quote={quote}
        ctaClass={ctaPrimary}
      />

      <div className="mx-auto max-w-6xl border-x border-dashed">
        <main>
          <section className="@container relative border-b px-4 pt-16 pb-12 md:px-10 md:pt-24">
            {/* Fades into the brand colour and ends a quarter of the way down the
              panel frame; the frame's height follows the section width (16:10). */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-2 top-0 rounded-b-3xl bg-linear-to-b from-transparent from-25% via-primary/10 to-primary/35 md:inset-x-3 dark:via-primary/15 dark:to-primary/50"
              style={{ bottom: "calc(84px + 0.72 * (62.5cqw + 41px))" }}
            />
            <div className="relative mx-auto flex max-w-3xl flex-col items-center gap-6 text-center">
              <span className="rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
                Diş ve veteriner klinikleri için
              </span>
              <h1 className="text-4xl font-semibold tracking-tighter text-balance md:text-6xl">
                Kliniğinizi formlarla değil, tek ekrandan yönetin
              </h1>
              <p className="max-w-2xl text-base leading-relaxed font-medium text-balance text-muted-foreground md:text-lg">
                Randevu, hasta kartı, tedavi planı, tahsilat, stok ve hatırlatmalar bir arada. Yapay
                zekâ asistanı günü özetler, sorularınızı kliniğinizin verisiyle yanıtlar.
              </p>
              <div className="flex flex-wrap justify-center gap-2.5">
                <a
                  href={contactHref(`Merhaba, ${SITE.name} demosu istiyorum.`)}
                  className={ctaPrimary}
                >
                  Demo isteyin
                </a>
                {SITE.demoUrl ? (
                  <a href={SITE.demoUrl} target="_blank" rel="noopener" className={ctaSecondary}>
                    Canlı demoyu açın
                  </a>
                ) : (
                  <a href="#ozellikler" className={ctaSecondary}>
                    Özellikleri inceleyin
                  </a>
                )}
              </div>
              <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground md:text-sm">
                {[
                  "Kurulum ve eğitim bizden",
                  "Hasta listeniz aktarılır",
                  "Bilgisayar, tablet, telefon",
                ].map((t) => (
                  <li key={t} className="inline-flex items-center gap-1.5">
                    <Check className="size-3.5 text-primary" />
                    {t}
                  </li>
                ))}
              </ul>
            </div>
            <div className="relative mt-12">
              <Showcase />
            </div>
          </section>

          <Features />

          <Section
            id="asistan"
            title="Asistan hazırlar, siz onaylarsınız"
            lead="Yazın ya da sorun; kliniğinizin verisiyle cevap verir, işlemi onayınıza sunar."
          >
            <AssistantDemo />
          </Section>

          <Section
            id="nasil"
            title="Dört adımda başlayın"
            lead="Kurulumdan ilk randevuya kadar yanınızdayız."
          >
            <Steps />
          </Section>

          <Section
            title="Hasta verisi için tasarlandı"
            lead="Sağlık verisi özel nitelikli kişisel veridir; sistem buna göre kuruldu."
          >
            <div className="grid gap-4 sm:grid-cols-2">
              {SECURITY.map(({ Icon, title, text }) => (
                <div key={title} className="flex gap-4 rounded-xl border bg-card p-6">
                  <Icon className="mt-0.5 size-5 shrink-0 text-primary" />
                  <div className="flex flex-col gap-1">
                    <h3 className="font-semibold tracking-tight">{title}</h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">{text}</p>
                  </div>
                </div>
              ))}
            </div>
          </Section>

          <Section
            title="Kurulumdan sonra da yanınızdayız"
            lead="Destek, yazılımı geliştirenlerden; bakım ve güncellemeler pakete dahil."
          >
            <Support />
          </Section>

          <Section
            id="paketler"
            title="Kliniğinize göre paket"
            lead="Hekim ve şube sayınıza göre teklif hazırlıyoruz."
          >
            <div className="grid gap-4 md:grid-cols-3">
              {PACKAGES.map((p) => (
                <div
                  key={p.name}
                  className={`relative flex flex-col gap-5 rounded-xl border p-6 md:p-8 ${
                    p.featured
                      ? "border-primary bg-sidebar text-sidebar-foreground shadow-lg"
                      : "bg-card"
                  }`}
                >
                  {p.featured && (
                    <span className="absolute top-6 right-6 rounded-full bg-primary px-2.5 py-0.5 text-xs font-medium text-primary-foreground">
                      En çok tercih edilen
                    </span>
                  )}
                  <div>
                    <h3 className="text-xl font-semibold tracking-tight">{p.name}</h3>
                    <p className={`text-sm ${p.featured ? "opacity-70" : "text-muted-foreground"}`}>
                      {p.who}
                    </p>
                  </div>
                  <ul className="flex flex-col gap-2.5 text-sm">
                    {p.items.map((i) => (
                      <li key={i} className="flex items-start gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                        {i}
                      </li>
                    ))}
                  </ul>
                  <a
                    href={quote}
                    className={`${p.featured ? ctaPrimary : ctaSecondary} mt-auto w-full`}
                  >
                    Teklif alın
                  </a>
                </div>
              ))}
            </div>
          </Section>

          <Section id="sss" title="Sık sorulan sorular">
            <div className="mx-auto flex max-w-2xl flex-col divide-y rounded-xl border bg-card">
              {FAQ.map((f) => (
                <details key={f.q} className="group px-5 py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold tracking-tight">
                    {f.q}
                    <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{f.a}</p>
                </details>
              ))}
            </div>
          </Section>
        </main>
        <ClosingCta />
        <SiteFooter />
      </div>
    </>
  )
}
