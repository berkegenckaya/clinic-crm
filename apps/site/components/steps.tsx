"use client"

import { useEffect, useState } from "react"

// Vet copies of the screenshots come from the vet showcase (public/steps/vet).
// Both sets are in the HTML; the `vet:` variant shows the right one.
const STEPS = [
  {
    title: "Kliniğinizi tanımlayın",
    text: "Şubeler, üniteler ve çalışma saatleri. Kurulumu sizinle birlikte yapıyoruz.",
    image: "branches.png",
  },
  {
    title: "Fiyat listenizi girin",
    text: "Hazır tedavi kataloğu gelir; fiyatları kendi listenize göre düzenlersiniz.",
    vetText: "Hazır hizmet ve aşı listesi gelir; fiyatları kendi listenize göre düzenlersiniz.",
    image: "catalog.png",
  },
  {
    title: "Hastalarınızı aktarın",
    text: "Eski programınızdan aldığınız Excel dosyasıyla hastalar ve randevular aktarılır.",
    image: "import.png",
  },
  {
    title: "Kullanmaya başlayın",
    text: "Ekibinizi davet edin; kısa bir eğitimden sonra randevular ve tahsilatlar sistemde.",
    image: "calendar.png",
  },
]
const DURATION = 6000

/** Horizontal stepper over a wide screen: the line fills, then the next step opens. */
export function Steps() {
  const [active, setActive] = useState(0)

  useEffect(() => {
    const t = setTimeout(() => setActive((a) => (a + 1) % STEPS.length), DURATION)
    return () => clearTimeout(t)
  }, [active])

  const s = STEPS[active]!

  return (
    <div className="flex flex-col gap-8 md:gap-10">
      <ol className="relative grid grid-cols-4">
        {/* Track behind the dots: done segments full, the open one filling. */}
        <span className="absolute top-4 right-[12.5%] left-[12.5%] h-0.5 bg-border" />
        <span
          className="absolute top-4 left-[12.5%] h-0.5 bg-primary transition-[width] duration-500"
          style={{ width: `${(active / STEPS.length) * 100}%` }}
        />
        {active < STEPS.length - 1 && (
          <span
            className="absolute top-4 h-0.5 overflow-hidden"
            style={{ left: `${12.5 + active * 25}%`, width: "25%" }}
          >
            <span
              key={active}
              className="block h-full origin-left bg-primary"
              style={{ animation: `step-progress ${DURATION}ms linear forwards` }}
            />
          </span>
        )}
        {STEPS.map((st, i) => {
          const open = i === active
          return (
            <li key={st.title} className="relative flex flex-col items-center text-center">
              <button
                type="button"
                onClick={() => setActive(i)}
                aria-current={open ? "step" : undefined}
                className="group flex flex-col items-center gap-3 px-1"
              >
                <span
                  className={`flex size-8 items-center justify-center rounded-full border-2 font-mono text-xs font-semibold transition-all duration-300 ${
                    i <= active
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-background text-muted-foreground group-hover:border-primary/50"
                  } ${open ? "scale-110 ring-4 ring-primary/20" : ""}`}
                >
                  {i + 1}
                </span>
                <span
                  className={`text-sm font-semibold tracking-tight text-balance transition-colors md:text-base ${
                    open ? "text-foreground" : "text-muted-foreground"
                  }`}
                >
                  {st.title}
                </span>
              </button>
            </li>
          )
        })}
      </ol>

      <p
        key={active}
        className="mx-auto max-w-xl animate-[assistant-in_300ms_ease-out] text-center text-sm leading-relaxed text-muted-foreground md:text-base"
      >
        {s.vetText ? (
          <>
            <span className="vet:hidden">{s.text}</span>
            <span className="hidden vet:inline">{s.vetText}</span>
          </>
        ) : (
          s.text
        )}
      </p>

      <div className="relative mx-auto aspect-[16/10] w-full max-w-5xl overflow-hidden rounded-2xl border-4 border-foreground/10 bg-muted shadow-2xl">
        {STEPS.map((st, i) =>
          ["", "vet/"].map((dir) => (
            // eslint-disable-next-line @next/next/no-img-element -- static export, no optimizer
            <img
              key={dir + st.image}
              src={`/steps/${dir}${st.image}`}
              alt={`${st.title}: panel ekranı`}
              loading="lazy"
              className={`absolute inset-0 size-full object-cover object-top transition-opacity duration-500 ${
                dir ? "hidden vet:block" : "vet:hidden"
              } ${i === active ? "opacity-100" : "opacity-0"}`}
            />
          )),
        )}
      </div>
    </div>
  )
}
