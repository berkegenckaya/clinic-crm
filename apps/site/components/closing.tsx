import { Logo } from "@/components/logo"
import { contactHref, SITE } from "@/site.config"

/** Brand-coloured call to action with outlined geometric shapes (dio-style). */
export function ClosingCta() {
  return (
    <section className="px-2 pt-2 md:px-0 md:pt-0">
      <div className="relative overflow-hidden rounded-2xl bg-linear-to-br from-primary to-accent-foreground px-6 py-16 text-center text-white md:py-20 dark:to-accent">
        <svg
          aria-hidden="true"
          viewBox="0 0 1200 400"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 size-full"
          fill="none"
          stroke="white"
          strokeOpacity="0.22"
        >
          <path
            d="M300 0 L260 40 H1040 Q1120 40 1120 120 Q1120 160 1080 200 L940 340 H340 Q260 340 230 280 Q200 220 260 160 Z"
            fill="white"
            fillOpacity="0.06"
          />
          <path d="M1240 120 L960 400" />
          <path d="M1000 340 V400" />
          <path d="M300 0 L340 -40" />
        </svg>
        <div className="relative mx-auto flex max-w-2xl flex-col items-center gap-6">
          <h2 className="text-3xl font-semibold tracking-tighter text-balance md:text-5xl">
            Kliniğinizi dijitale taşımaya hazır mısınız?
          </h2>
          <a
            href={contactHref(`Merhaba, ${SITE.name} demosu istiyorum.`)}
            className="mt-4 inline-flex h-11 items-center rounded-full bg-white px-6 text-sm font-semibold text-accent-foreground shadow-lg transition active:scale-95 hover:bg-white/90"
          >
            Demo isteyin
          </a>
          <p className="text-sm text-white/80">
            Kurulum ve eğitim bizden · Hasta listeniz aktarılır
          </p>
        </div>
      </div>
    </section>
  )
}

function Column({ title, links }: { title: string; links: { label: string; href?: string }[] }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      <ul className="flex flex-col gap-2.5 text-sm text-muted-foreground">
        {links.map((l) => (
          <li key={l.label}>
            {l.href ? (
              <a href={l.href} className="transition-colors hover:text-foreground">
                {l.label}
              </a>
            ) : (
              // Legal texts pending (docs/ACIK_SORULAR.md #16).
              <span>{l.label}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function SiteFooter() {
  const contact = [
    ...(SITE.email ? [{ label: "E-posta", href: `mailto:${SITE.email}` }] : []),
    ...(SITE.whatsapp ? [{ label: "WhatsApp", href: `https://wa.me/${SITE.whatsapp}` }] : []),
    {
      label: "Teklif alın",
      href: contactHref(`Merhaba, ${SITE.name} için teklif almak istiyorum.`),
    },
    ...(SITE.demoUrl ? [{ label: "Canlı demo", href: SITE.demoUrl }] : []),
  ]
  return (
    <footer className="relative">
      <div className="grid gap-10 px-6 py-14 md:grid-cols-[minmax(0,1.6fr)_repeat(4,minmax(0,1fr))] md:px-10">
        <div className="flex flex-col gap-4">
          <Logo name={SITE.name} vetName={SITE.vetName} />
          <p className="max-w-xs text-sm leading-relaxed text-muted-foreground">
            Diş ve veteriner klinikleri için randevu, hasta kartı, tahsilat ve hatırlatmalar — yapay
            zekâ asistanıyla tek ekranda.
          </p>
        </div>
        <Column
          title="Çözümler"
          links={[
            { label: "Diş klinikleri", href: "#ozellikler" },
            { label: "Veteriner klinikleri", href: "#ozellikler" },
            { label: "Çok şubeli klinikler", href: "#paketler" },
          ]}
        />
        <Column
          title="Ürün"
          links={[
            { label: "Özellikler", href: "#ozellikler" },
            { label: "Nasıl başlarız", href: "#nasil" },
            { label: "Paketler", href: "#paketler" },
            { label: "Sık sorulanlar", href: "#sss" },
          ]}
        />
        <Column title="İletişim" links={contact} />
        <Column
          title="Yasal"
          links={[
            { label: "KVKK aydınlatma metni" },
            { label: "Gizlilik politikası" },
            { label: "Kullanım koşulları" },
          ]}
        />
      </div>
      <div className="flex flex-col gap-2 border-t px-6 py-5 text-xs text-muted-foreground md:flex-row md:justify-between md:px-10">
        <span>
          © {new Date().getFullYear()} {SITE.name}. Tüm hakları saklıdır.
        </span>
        <span>Türkiye&apos;de tasarlandı ve geliştirildi.</span>
      </div>
      <div
        aria-hidden="true"
        className="h-40 bg-[radial-gradient(var(--muted-foreground)_1px,transparent_1px)] [background-size:6px_6px] opacity-30 [mask-image:linear-gradient(to_bottom,black,transparent)]"
      />
    </footer>
  )
}
