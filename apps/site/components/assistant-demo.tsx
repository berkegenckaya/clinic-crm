"use client"

import { Check, Lock, Sparkles } from "lucide-react"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"

// A scripted chat that plays itself: the question is typed, the assistant
// answers with a card, its button is pressed, the result shows. Names are made up.

const SCENARIOS = [
  {
    title: "Randevu ve tahsilat",
    text: "Yazın, asistan hazırlasın; onayladığınızda takvime ve kasaya işlenir.",
    ask: "Ece Uçar'a yarın 12:00'ye kontrol ver, 2.500 ₺ tahsilat gir.",
    head: "2 işlem onayınızı bekliyor",
    rows: [
      ["Randevu", "Yarın 12:00 · Kontrol"],
      ["Tahsilat", "2.500,00 ₺ · Nakit"],
    ],
    action: "Hepsini onayla",
    done: "Randevu takvime eklendi, makbuz #1043 hazır.",
  },
  {
    title: "Borçlular",
    text: "Sorun, kliniğinizin verisiyle cevaplasın; gereken işlemi de hazırlasın.",
    ask: "Bu ay borcu en yüksek hastalar kim?",
    head: "3 hastanın borcu 6.000 ₺ üzerinde",
    rows: [
      ["Mert Kaya", "12.400 ₺ · 2 taksit gecikti"],
      ["Selin Ak", "8.750 ₺"],
      ["Can Er", "6.200 ₺"],
    ],
    action: "Mert Kaya'ya 4 taksit planı yap",
    done: "4 taksitlik plan oluşturuldu, ilk vade gelecek ay.",
  },
  {
    title: "Günün brifingi",
    text: "Güne başlarken randevuları, uyarıları ve vadesi gelen ödemeleri özetler.",
    ask: "Bugün neler var?",
    head: "Günün brifingi",
    rows: [
      ["Randevu", "14 hasta · 11:30 boş"],
      ["Uyarı", "2 hastada alerji kaydı"],
      ["Tahsilat", "5 taksitin vadesi bugün"],
    ],
    action: "Uyarılı hastaları göster",
    done: "Bugünkü randevularda 2 hasta işaretlendi.",
  },
]

const DURATION = 9000
const TICK = 50
const TYPE_MS = 35

/** What is on screen `t` ms into a scenario. */
function timeline(t: number, ask: string) {
  const typed = Math.max(0, Math.min(ask.length, Math.floor((t - 300) / TYPE_MS)))
  const asked = 300 + ask.length * TYPE_MS
  const card = asked + 1000
  const press = card + 1800
  return {
    typed,
    thinking: t > asked + 150 && t < card,
    card: t >= card,
    pressing: t >= press && t < press + 350,
    done: t >= press + 350,
  }
}

const noSubscribe = () => () => {}
const prefersStill = () => matchMedia("(prefers-reduced-motion: reduce)").matches

export function AssistantDemo() {
  const [active, setActive] = useState(0)
  const [t, setT] = useState(0)
  const [running, setRunning] = useState(false)
  const still = useSyncExternalStore(noSubscribe, prefersStill, () => false)
  const box = useRef<HTMLDivElement>(null)

  // Plays only while the chat is on screen; with reduced motion every answer is shown whole.
  useEffect(() => {
    const el = box.current
    if (!el || still) return
    const io = new IntersectionObserver(([e]) => setRunning(e!.isIntersecting), {
      threshold: 0.4,
    })
    io.observe(el)
    return () => io.disconnect()
  }, [still])

  useEffect(() => {
    if (!running) return
    const id = setInterval(() => setT((v) => v + TICK), TICK)
    return () => clearInterval(id)
  }, [running])

  if (running && t >= DURATION) {
    setT(0)
    setActive((active + 1) % SCENARIOS.length)
  }

  const pick = (i: number) => {
    setActive(i)
    setT(0)
  }

  const s = SCENARIOS[active]!
  const at = timeline(still ? DURATION : t, s.ask)

  return (
    <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12">
      <div className="flex flex-col gap-6">
        <ol className="flex flex-col gap-2">
          {SCENARIOS.map((sc, i) => {
            const open = i === active
            return (
              <li key={sc.title}>
                <button
                  type="button"
                  onClick={() => pick(i)}
                  aria-expanded={open}
                  className={`relative w-full overflow-hidden rounded-xl border px-5 py-4 text-left transition-colors ${
                    open
                      ? "border-border bg-card shadow-sm"
                      : "border-transparent hover:bg-muted/60"
                  }`}
                >
                  <span className="flex items-baseline gap-3">
                    <span className="font-mono text-xs text-primary">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="font-semibold tracking-tight">{sc.title}</span>
                  </span>
                  <span
                    className={`grid transition-[grid-template-rows] duration-300 ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
                  >
                    <span className="overflow-hidden">
                      <span className="block pt-2 pl-8 text-sm leading-relaxed text-muted-foreground">
                        {sc.text}
                      </span>
                    </span>
                  </span>
                  {open && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-muted">
                      <span
                        className="block h-full bg-primary"
                        style={{ width: `${Math.min(100, (t / DURATION) * 100)}%` }}
                      />
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ol>
        <p className="flex items-center gap-2 px-5 text-sm font-medium text-muted-foreground">
          <Lock className="size-4 shrink-0 text-primary" />
          Siz onaylamadan hiçbir kayıt yapılmaz.
        </p>
      </div>

      <div ref={box} className="overflow-hidden rounded-2xl border bg-card shadow-xl">
        <div className="flex items-center gap-2 border-b bg-muted/40 px-4 py-3 text-sm font-semibold">
          <span className="flex size-6 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <Sparkles className="size-3.5" />
          </span>
          Asistan
          <span className="ml-auto text-xs font-normal text-muted-foreground">
            Kliniğinizin verisiyle
          </span>
        </div>

        <div className="flex h-[23rem] flex-col gap-3 p-4 sm:p-6" aria-live="off">
          {at.typed > 0 && (
            <div className="max-w-[85%] self-end rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground shadow-md">
              {s.ask.slice(0, at.typed)}
              {at.typed < s.ask.length && (
                <span className="ml-px inline-block h-4 w-px translate-y-0.5 animate-pulse bg-current" />
              )}
            </div>
          )}

          {(at.thinking || at.card) && (
            <div className="flex items-start gap-2">
              <span className="mt-1 flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-accent-foreground">
                <Sparkles className="size-3.5" />
              </span>
              {at.card ? (
                <div className="w-full animate-[assistant-in_300ms_ease-out] overflow-hidden rounded-2xl rounded-tl-sm border bg-card text-sm shadow-sm">
                  <div className="border-b bg-accent/60 px-3 py-2 text-xs font-semibold">
                    {s.head}
                  </div>
                  {s.rows.map(([k, v]) => (
                    <div
                      key={k}
                      className="flex justify-between gap-3 border-b px-3 py-2 last:border-b-0"
                    >
                      <span className="text-muted-foreground">{k}</span>
                      <span className="text-right">{v}</span>
                    </div>
                  ))}
                  <div className="flex justify-end border-t px-3 py-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-all duration-200 ${
                        at.done
                          ? "bg-muted text-muted-foreground"
                          : "bg-primary text-primary-foreground"
                      } ${at.pressing ? "scale-95 ring-4 ring-primary/30" : ""}`}
                    >
                      <Check className="size-3" /> {s.action}
                    </span>
                  </div>
                </div>
              ) : (
                <span className="flex gap-1 rounded-2xl rounded-tl-sm border bg-card px-4 py-3 shadow-sm">
                  {[0, 150, 300].map((d) => (
                    <span
                      key={d}
                      className="size-1.5 animate-bounce rounded-full bg-muted-foreground/60"
                      style={{ animationDelay: `${d}ms` }}
                    />
                  ))}
                </span>
              )}
            </div>
          )}

          {at.done && (
            <div className="ml-9 inline-flex w-fit animate-[assistant-in_300ms_ease-out] items-center gap-2 rounded-full bg-chart-2/15 px-3 py-1.5 text-xs font-medium text-chart-2">
              <Check className="size-3.5" />
              {s.done}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
