"use client"

import { Maximize2 } from "lucide-react"
import { useEffect, useRef, useState } from "react"
import { applyUrlVertical, useVertical, type Vertical, VerticalSwitch } from "@/components/vertical"
import { SITE } from "@/site.config"

// The panel is drawn at a desktop size and scaled down to the frame, so it
// looks like the real screen; below md a scaled panel is unusable, so the
// poster stays and "Tam ekran" opens it in a new tab. Without a showcase host
// (NEXT_PUBLIC_SHOWCASE_URL="") only the poster is shown.
const PANEL_W = 1440
const PANEL_H = 900

export function Showcase() {
  const vertical = useVertical()
  const [scale, setScale] = useState(0)
  const [desktop, setDesktop] = useState(false)
  const [ready, setReady] = useState<Partial<Record<Vertical, boolean>>>({})
  // An iframe is created the first time its vertical is shown, then kept.
  const [opened, setOpened] = useState<Vertical[]>([])
  const live = Boolean(SITE.showcase[vertical])
  if (desktop && live && !opened.includes(vertical)) setOpened([...opened, vertical])
  const box = useRef<HTMLDivElement>(null)

  // Before the frame effect, so a ?v=vet link never loads the dental frame.
  useEffect(applyUrlVertical, [])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setScale(e!.contentRect.width / PANEL_W))
    ro.observe(el)
    const mq = matchMedia("(min-width: 768px)")
    const sync = () => setDesktop(mq.matches)
    sync()
    mq.addEventListener("change", sync)
    return () => {
      ro.disconnect()
      mq.removeEventListener("change", sync)
    }
  }, [])

  const url = `${SITE.showcase[vertical]}/dashboard`

  return (
    <div className="flex flex-col items-center gap-4">
      <VerticalSwitch label="Önizleme" />

      <div className="w-full overflow-hidden rounded-xl border bg-card shadow-2xl">
        <div className="flex items-center gap-1.5 border-b bg-muted/40 px-4 py-2.5">
          <span className="size-2.5 rounded-full bg-[#ff5f57]" />
          <span className="size-2.5 rounded-full bg-[#febc2e]" />
          <span className="size-2.5 rounded-full bg-[#28c840]" />
          <span className="mx-auto hidden truncate rounded-md bg-background px-3 py-0.5 text-xs text-muted-foreground sm:block">
            {vertical === "vet" ? SITE.vetName : SITE.name} · Örnek klinik
          </span>
          {live && (
            <a
              href={url}
              target="_blank"
              rel="noopener"
              className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground sm:ml-0"
            >
              <Maximize2 className="size-3.5" />
              Tam ekran
            </a>
          )}
        </div>

        <div ref={box} className="relative aspect-[16/10] bg-muted">
          {/* eslint-disable-next-line @next/next/no-img-element -- static export, no optimizer */}
          <img
            src={`/showcase-${vertical}.png`}
            alt={`${vertical === "vet" ? "Veteriner" : "Diş"} kliniği paneli: gösterge paneli`}
            className="absolute inset-0 size-full object-cover object-top"
          />
          {desktop &&
            scale > 0 &&
            opened.map((v) => (
              <iframe
                key={v}
                src={`${SITE.showcase[v]}/dashboard`}
                title={`${v === "vet" ? "Veteriner" : "Diş"} kliniği paneli (önizleme)`}
                loading="lazy"
                // Chrome's Local Network Access check (local dev: site and showcase on localhost).
                allow="local-network-access"
                onLoad={() => setReady((r) => ({ ...r, [v]: true }))}
                className="absolute top-0 left-0 origin-top-left border-0 bg-background transition-opacity duration-300"
                style={{
                  width: PANEL_W,
                  height: PANEL_H,
                  transform: `scale(${scale})`,
                  opacity: v === vertical && ready[v] ? 1 : 0,
                  pointerEvents: v === vertical ? "auto" : "none",
                }}
              />
            ))}
        </div>
      </div>
      <p className="text-center text-xs text-muted-foreground md:text-sm">
        {live
          ? "Menüleri gezebilirsiniz. Veriler örnektir, kayıt yapılamaz."
          : "Ekrandaki veriler örnektir."}
      </p>
    </div>
  )
}
