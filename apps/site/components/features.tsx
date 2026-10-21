import { Check, CheckCheck, PawPrint, Printer, Sparkles } from "lucide-react"
import { Logo, ToothIcon } from "@/components/logo"

// Small drawn scenes of the product (no screenshots): they stay sharp, follow
// the theme and never show a real person. Names are made up. Where the vet
// product differs, both versions are in the HTML and the `vet:` variant picks.

/** Dental text, or the vet one while the vet look is on. */
function V({ d, v }: { d: React.ReactNode; v: React.ReactNode }) {
  return (
    <>
      <span className="vet:hidden">{d}</span>
      <span className="hidden vet:inline">{v}</span>
    </>
  )
}

function Scene({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex h-64 items-center justify-center overflow-hidden px-6 [mask-image:linear-gradient(to_bottom,black_88%,transparent)]">
      {children}
    </div>
  )
}

function AssistantScene() {
  return (
    <Scene>
      <div className="flex w-full max-w-sm flex-col gap-3">
        <div className="self-end rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground shadow-md">
          Ece Uçar&apos;a yarın 12:00&apos;ye kontrol ver, 2.500 ₺ tahsilat gir.
        </div>
        <div className="flex items-start gap-2">
          <span className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <Sparkles className="size-3.5" />
          </span>
          <div className="w-full overflow-hidden rounded-2xl rounded-tl-sm border bg-card text-sm shadow-sm">
            <div className="border-b bg-accent/60 px-3 py-2 text-xs font-semibold">
              2 işlem onayınızı bekliyor
            </div>
            <div className="flex justify-between px-3 py-2">
              <span className="text-muted-foreground">Randevu</span>
              <span>Yarın 12:00 · Kontrol</span>
            </div>
            <div className="flex justify-between border-t px-3 py-2">
              <span className="text-muted-foreground">Tahsilat</span>
              <span>2.500,00 ₺ · Nakit</span>
            </div>
            <div className="flex justify-end border-t px-3 py-2">
              <span className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground">
                <Check className="size-3" /> Hepsini onayla
              </span>
            </div>
          </div>
        </div>
      </div>
    </Scene>
  )
}

function CalendarScene() {
  const days = ["Pzt", "Sal", "Çar", "Per", "Cum"]
  return (
    <Scene>
      <div className="w-full max-w-md">
        <div className="grid grid-cols-5 border-b pb-2 text-center text-xs text-muted-foreground">
          {days.map((d) => (
            <span key={d} className={d === "Çar" ? "font-semibold text-primary" : ""}>
              {d}
            </span>
          ))}
        </div>
        <div className="relative grid h-48 grid-cols-5">
          {days.map((d) => (
            <span key={d} className="border-r border-dashed last:border-r-0" />
          ))}
          <span className="absolute top-1 left-[40%] h-full w-px bg-primary/60" />
          <span className="absolute top-0 left-[40%] -translate-x-1/2 rounded-full border bg-card px-2 py-0.5 text-[10px] font-medium shadow-sm">
            14:00
          </span>
          <span className="absolute top-8 left-[2%] w-[36%] rounded-md border-l-4 border-primary bg-accent px-2 py-1.5 text-xs font-medium text-accent-foreground shadow-sm">
            <V d="Dolgu — Ayşe Y." v="Aşı — Pamuk" />
          </span>
          <span className="absolute top-20 left-[22%] w-[36%] rounded-md border-l-4 border-chart-2 bg-chart-2/15 px-2 py-1.5 text-xs font-medium shadow-sm">
            <V d="Kanal tedavisi — Mert K." v="Kısırlaştırma — Karabaş" />
          </span>
          <span className="absolute top-32 left-[61%] w-[37%] rounded-md border border-dashed border-primary/60 px-2 py-1.5 text-center text-xs font-medium text-primary">
            + Yeni randevu
          </span>
        </div>
      </div>
    </Scene>
  )
}

function ReportScene() {
  return (
    <Scene>
      <svg viewBox="0 0 400 180" className="absolute inset-x-0 bottom-6 w-full" aria-hidden="true">
        <defs>
          <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--primary)" stopOpacity="0.35" />
            <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M0 140 C40 128 70 120 100 126 S150 132 175 112 S220 86 250 96 S300 92 330 70 S380 40 400 30 V180 H0Z"
          fill="url(#area)"
        />
        <path
          d="M0 140 C40 128 70 120 100 126 S150 132 175 112 S220 86 250 96 S300 92 330 70 S380 40 400 30"
          fill="none"
          stroke="var(--primary)"
          strokeWidth="2.5"
        />
        <line x1="250" x2="250" y1="96" y2="180" stroke="var(--primary)" strokeOpacity="0.5" />
        <circle cx="250" cy="96" r="9" fill="var(--primary)" fillOpacity="0.2" />
        <circle cx="250" cy="96" r="4" fill="var(--primary)" />
      </svg>
      <div className="absolute top-10 left-1/2 flex -translate-x-[10%] flex-col items-center gap-0.5 rounded-xl border bg-card px-3 py-1.5 shadow-md">
        <span className="text-[10px] text-muted-foreground">Ekim tahsilatı</span>
        <span className="font-mono text-sm font-semibold">₺184.500</span>
      </div>
      <div className="absolute top-8 left-6 flex flex-col gap-1 text-xs">
        <span className="font-semibold text-chart-2">▲ %12</span>
        <span className="text-muted-foreground">geçen aya göre</span>
      </div>
    </Scene>
  )
}

function ReminderScene() {
  return (
    <Scene>
      <div className="flex w-full max-w-sm flex-col gap-3">
        <div className="flex flex-wrap justify-center gap-1.5 text-[11px] font-medium">
          {["Randevu", "Borç", "Taksit", "Aşı", "Doğum günü"].map((t, i) => (
            <span
              key={t}
              className={`rounded-full border px-2.5 py-1 ${i === 0 ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground"}`}
            >
              {t}
            </span>
          ))}
        </div>
        <div className="rounded-2xl rounded-tl-sm bg-[#dcf8c6] px-4 py-3 text-sm text-[#111b21] shadow-md dark:bg-[#005c4b] dark:text-[#e9edef]">
          <V
            d="Sayın Ayşe Yılmaz, yarın 14:00'teki randevunuzu hatırlatırız. Gelemeyecekseniz lütfen bize bildirin. Gülüş Diş"
            v="Sayın Zeynep Arslan, Pamuk'un karma aşısının zamanı geldi (24 Ekim). Randevu için bize yazabilirsiniz. Patiler Veteriner"
          />
          <span className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-70">
            09:30 <CheckCheck className="size-3.5 text-[#53bdeb]" />
          </span>
        </div>
        <div className="self-center rounded-full border bg-card px-3 py-1 text-xs text-muted-foreground shadow-sm">
          Yarın randevusu olan <span className="font-semibold text-foreground">14 hasta</span> · tek
          tıkla
        </div>
      </div>
    </Scene>
  )
}

function ChartScene() {
  // Upper jaw, 18 → 28; a few teeth carry findings.
  const teeth = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28]
  const mark: Record<number, string> = {
    16: "bg-destructive/80",
    14: "bg-primary",
    11: "bg-primary",
    24: "bg-chart-3",
    26: "bg-muted-foreground/60",
  }
  return (
    <Scene>
      <div className="flex w-full max-w-md flex-col items-center gap-4">
        <div className="flex items-end gap-0.5 sm:gap-1">
          {teeth.map((t) => (
            <div key={t} className="flex flex-col items-center gap-1">
              <span
                className={`flex h-10 w-5 items-center justify-center rounded-b-lg rounded-t-md border sm:w-6 max-sm:w-4 ${mark[t] ? `${mark[t]} border-transparent text-white` : "bg-card"}`}
              >
                <ToothIcon className="size-3 opacity-60" />
              </span>
              <span className="text-[9px] text-muted-foreground">{t}</span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap justify-center gap-3 text-[11px] text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-destructive/80" /> Çürük
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-primary" /> Dolgu
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-chart-3" /> Kanal
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2 rounded-full bg-muted-foreground/60" /> İmplant
          </span>
        </div>
        <div className="flex w-full items-center justify-between rounded-xl border bg-card px-4 py-2.5 text-sm shadow-sm">
          <span>
            <span className="font-medium">Tedavi planı</span>
            <span className="text-muted-foreground"> · 4 işlem</span>
          </span>
          <span className="rounded-full bg-chart-2/15 px-2 py-0.5 text-xs font-medium text-chart-2">
            Onaylandı
          </span>
        </div>
      </div>
    </Scene>
  )
}

function VetCardScene() {
  const doses = [
    { label: "Karma 1/3", date: "12 Eyl", done: true },
    { label: "Karma 2/3", date: "3 Eki", done: true },
    { label: "Karma 3/3", date: "24 Eki", done: false },
  ]
  return (
    <Scene>
      <div className="flex w-full max-w-sm flex-col gap-3">
        <div className="rounded-xl border bg-card p-3 shadow-md">
          <div className="flex items-center justify-between text-sm">
            <span className="font-semibold">Zeynep Arslan</span>
            <span className="text-xs text-muted-foreground">Sahip · 2 hayvan</span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            {[
              ["Pamuk", "Kedi · 3 yaş"],
              ["Karabaş", "Köpek · 5 ay"],
            ].map(([n, d], i) => (
              <div
                key={n}
                className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 ${i === 0 ? "border-primary bg-accent/60" : ""}`}
              >
                <PawPrint className="size-3.5 text-primary" />
                <span>
                  <span className="block font-medium">{n}</span>
                  <span className="text-muted-foreground">{d}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-xl border bg-card p-3 text-xs shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-semibold">Pamuk · Aşılar</span>
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Printer className="size-3.5" /> Aşı karnesi
            </span>
          </div>
          <ol className="relative flex justify-between">
            <span className="absolute top-2.5 right-6 left-6 h-px bg-border" />
            {doses.map((d) => (
              <li key={d.label} className="relative flex flex-col items-center gap-1">
                <span
                  className={`flex size-5 items-center justify-center rounded-full ${
                    d.done
                      ? "bg-primary text-primary-foreground"
                      : "border-2 border-dashed border-primary bg-card"
                  }`}
                >
                  {d.done && <Check className="size-3" />}
                </span>
                <span className="font-medium">{d.label}</span>
                <span className={d.done ? "text-muted-foreground" : "font-semibold text-primary"}>
                  {d.date}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </Scene>
  )
}

/** Tooth chart for dental, owner + pets + vaccines for vet. */
function PatientScene() {
  return (
    <>
      <div className="vet:hidden">
        <ChartScene />
      </div>
      <div className="hidden vet:block">
        <VetCardScene />
      </div>
    </>
  )
}

function FinanceScene() {
  return (
    <Scene>
      <div className="flex w-full max-w-sm flex-col gap-3">
        <div className="rounded-xl border bg-card p-4 text-sm shadow-md">
          <div className="flex items-center justify-between">
            <span className="font-semibold">Tahsilat makbuzu</span>
            <span className="font-mono text-xs text-muted-foreground">#1042</span>
          </div>
          <div className="mt-3 flex justify-between text-muted-foreground">
            <span>
              <V d="Zirkonyum kron × 2" v="Kısırlaştırma + yatış" />
            </span>
            <span>₺24.000</span>
          </div>
          <div className="mt-1 flex justify-between text-muted-foreground">
            <span>İndirim</span>
            <span>−₺2.000</span>
          </div>
          <div className="mt-3 flex justify-between border-t pt-3 font-semibold">
            <span>Kart ile ödendi</span>
            <span className="font-mono">₺22.000</span>
          </div>
        </div>
        <div className="rounded-xl border bg-card px-4 py-3 text-xs shadow-sm">
          <div className="flex justify-between">
            <span className="font-medium">Taksit planı</span>
            <span className="text-muted-foreground">4 / 10 ödendi</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
            <div className="h-full w-2/5 rounded-full bg-primary" />
          </div>
        </div>
      </div>
    </Scene>
  )
}

const CARDS = [
  {
    Scene: AssistantScene,
    title: "AI asistan",
    text: "Yazın ya da sorun: randevu ve tahsilatı hazırlar, siz onaylayınca kaydeder. Günün brifingini ve hasta özetini çıkarır.",
  },
  {
    Scene: CalendarScene,
    title: "Randevu takvimi",
    text: "Ünit ve hekim sütunlarıyla gün ve hafta görünümü; sürükleyip taşıyın, çakışmada uyarı alın.",
  },
  {
    Scene: PatientScene,
    title: <V d="Hasta kartı ve diş şeması" v="Sahip–hayvan kartı ve aşılar" />,
    text: (
      <V
        d="Bulgular, tedavi planı ve teklif, anamnez uyarıları, röntgen ve dosyalar."
        v="Sahibin bütün hayvanları tek hesapta; aşı serileri, sonraki doz önerisi, aşı karnesi ve hatırlatması."
      />
    ),
  },
  {
    Scene: FinanceScene,
    title: "Tahsilat ve finans",
    text: "Makbuz, taksit, borçlu takibi, gider ve kasa. Hekim hakedişleri kendiliğinden hesaplanır.",
  },
  {
    Scene: ReminderScene,
    title: "Hatırlatmalar",
    text: "Randevu, borç, taksit ve aşı hatırlatmaları hazır şablonlarla WhatsApp ya da SMS üzerinden.",
  },
  {
    Scene: ReportScene,
    title: "Raporlar",
    text: "Ciro, hekim, tedavi ve randevu raporları; azalan stok uyarısı; Excel ve PDF dışa aktarma.",
  },
]

/** Bento of drawn feature scenes inside hatched side gutters, then the brand note. */
export function Features() {
  return (
    <section
      id="ozellikler"
      className="scroll-mt-20 border-b bg-[repeating-linear-gradient(135deg,var(--border)_0_1px,transparent_1px_9px)] md:px-10"
    >
      <div className="border-x bg-background">
        <div className="flex flex-col items-center gap-3 border-b px-4 py-16 text-center md:py-20">
          <h2 className="text-3xl font-semibold tracking-tighter text-balance md:text-4xl">
            Klinikte her gün yaptığınız işler, tek yerde
          </h2>
          <p className="max-w-md font-medium text-balance text-muted-foreground">
            Ayrı program, defter ve Excel tablosu yerine kliniğinizin her alanını yöneten tek
            sistem.
          </p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2">
          {CARDS.map(({ Scene: Art, title, text }, i) => (
            <div
              key={i}
              className={`flex flex-col border-b ${i % 2 === 0 ? "md:border-r" : ""} ${i >= CARDS.length - 2 ? "md:border-b-0" : ""} ${i === CARDS.length - 1 ? "border-b-0" : ""}`}
            >
              <Art />
              <div className="flex flex-col gap-1.5 px-6 pb-8 md:px-8">
                <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{text}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t bg-muted px-6 py-14 md:px-20 md:py-16 dark:bg-card">
        <div className="mx-auto flex max-w-2xl flex-col gap-6">
          <p className="text-xl leading-relaxed font-medium tracking-tight text-balance md:text-2xl">
            Hekimler hastaya, ekip işine odaklansın diye geliştirdik: randevudan tahsilata,
            hatırlatmadan rapora kadar kliniğin bütün işi tek ekranda.
          </p>
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            <Logo name="" />
            Diş ve veteriner klinikleri için
          </div>
        </div>
      </div>
    </section>
  )
}
