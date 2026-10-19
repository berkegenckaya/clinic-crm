"use client"

import {
  PERMANENT_TEETH,
  PRIMARY_TEETH,
  type ToothFindingKind,
  type ToothSurface,
} from "@clinic/contracts"
import {
  DONE_COLOR,
  FINDING_COLOR,
  FINDING_LABELS,
  ITEM_STATUS_LABELS,
  PLANNED_COLOR,
  surfacesText,
  type Finding,
  type PlanItem,
} from "@/lib/clinical"
import { cn } from "@/lib/utils"

export type Selection = ReadonlyMap<number, ReadonlySet<ToothSurface>>
export type Layers = { findings: boolean; treatments: boolean }

type ToothState = {
  findings: Finding[]
  items: PlanItem[]
  whole: Set<ToothFindingKind>
  surface: Partial<Record<ToothSurface, ToothFindingKind>>
  plannedWhole: boolean
  doneWhole: boolean
  planned: Set<ToothSurface>
  done: Set<ToothSurface>
}

/** Caries outranks older restorations on the same surface. */
const SURFACE_PRIORITY: ToothFindingKind[] = ["caries", "fracture", "filling"]

function toothStates(findings: Finding[], items: PlanItem[], layers: Layers) {
  const map = new Map<number, ToothState>()
  const get = (t: number) => {
    let s = map.get(t)
    if (!s) {
      s = {
        findings: [],
        items: [],
        whole: new Set(),
        surface: {},
        plannedWhole: false,
        doneWhole: false,
        planned: new Set(),
        done: new Set(),
      }
      map.set(t, s)
    }
    return s
  }
  if (layers.findings) {
    for (const f of findings) {
      const s = get(f.tooth)
      s.findings.push(f)
      if (!f.surfaces.length) s.whole.add(f.kind)
      for (const surf of f.surfaces) {
        const cur = s.surface[surf]
        if (!cur || SURFACE_PRIORITY.indexOf(f.kind) < SURFACE_PRIORITY.indexOf(cur))
          s.surface[surf] = f.kind
      }
    }
  }
  if (layers.treatments) {
    for (const i of items) {
      if (!i.tooth || i.status === "cancelled") continue
      const s = get(i.tooth)
      s.items.push(i)
      const done = i.status === "done"
      if (!i.surfaces.length) {
        if (done) s.doneWhole = true
        else s.plannedWhole = true
      }
      for (const surf of i.surfaces) (done ? s.done : s.planned).add(surf)
    }
  }
  return map
}

// --- anatomy ----------------------------------------------------------------
// Drawn for the upper jaw (roots up) in a 40×100 box; the lower jaw is mirrored.

type Kind = "incisor" | "canine" | "premolar" | "molar"

function toothKind(n: number): Kind {
  const i = n % 10
  if (Math.floor(n / 10) >= 5) return i <= 2 ? "incisor" : i === 3 ? "canine" : "molar"
  return i <= 2 ? "incisor" : i === 3 ? "canine" : i <= 5 ? "premolar" : "molar"
}

const CROWNS: Record<Kind, string> = {
  incisor: "M12 57 Q10 78 13 92 Q20 97 27 92 Q30 78 28 57 Z",
  canine: "M11 57 Q9 76 14 89 L20 96 L26 89 Q31 76 29 57 Z",
  premolar: "M8 57 Q6 80 11 92 Q15 95 20 91 Q25 95 29 92 Q34 80 32 57 Z",
  molar: "M3 57 Q2 80 7 92 Q12 96 16 92 Q20 95 24 92 Q28 96 33 92 Q38 80 37 57 Z",
}

const ROOTS: Record<Kind, { upper: string[]; lower: string[] }> = {
  incisor: {
    upper: ["M13 59 Q14 22 20 9 Q26 22 27 59 Z"],
    lower: ["M14 59 Q15 22 20 10 Q25 22 26 59 Z"],
  },
  canine: {
    upper: ["M12 59 Q14 14 20 2 Q26 14 28 59 Z"],
    lower: ["M13 59 Q15 18 20 5 Q25 18 27 59 Z"],
  },
  premolar: {
    upper: ["M10 59 Q11 26 15 14 Q19 26 20 59 Z", "M20 59 Q21 26 25 14 Q29 26 30 59 Z"],
    lower: ["M11 59 Q13 22 20 10 Q27 22 29 59 Z"],
  },
  molar: {
    upper: [
      "M5 59 Q4 32 9 16 Q14 32 16 59 Z",
      "M24 59 Q26 32 31 16 Q36 32 35 59 Z",
      "M15 59 Q17 26 20 12 Q23 26 25 59 Z",
    ],
    lower: ["M5 59 Q5 30 10 14 Q16 30 18 59 Z", "M22 59 Q24 30 30 14 Q35 30 35 59 Z"],
  },
}

/** Canal lines drawn when the tooth has a root canal filling. */
const CANALS: Record<Kind, { upper: string[]; lower: string[] }> = {
  incisor: { upper: ["M20 58 L20 14"], lower: ["M20 58 L20 15"] },
  canine: { upper: ["M20 58 L20 8"], lower: ["M20 58 L20 10"] },
  premolar: { upper: ["M15 58 L15 19", "M25 58 L25 19"], lower: ["M20 58 L20 15"] },
  molar: {
    upper: ["M10 58 L9 21", "M30 58 L31 21", "M20 58 L20 17"],
    lower: ["M11 58 L10 19", "M29 58 L30 19"],
  },
}

function SideView({ tooth, state }: { tooth: number; state?: ToothState }) {
  const kind = toothKind(tooth)
  const jaw = [1, 2, 5, 6].includes(Math.floor(tooth / 10)) ? "upper" : "lower"
  const whole = state?.whole ?? new Set<ToothFindingKind>()
  const missing = whole.has("missing")
  const implant = whole.has("implant")
  const outline = "var(--muted-foreground)"
  const crownFill = whole.has("crown") || whole.has("bridge") ? FINDING_COLOR.crown : undefined
  const treatment = state?.doneWhole ? DONE_COLOR : state?.plannedWhole ? PLANNED_COLOR : undefined
  const dashed = whole.has("impacted") ? "3 2" : undefined

  return (
    <svg viewBox="0 0 40 100" className="h-[4.5rem] w-full xl:h-24" aria-hidden>
      <g transform={jaw === "lower" ? "translate(0 100) scale(1 -1)" : undefined}>
        <g opacity={missing ? 0.25 : 1}>
          {implant ? (
            <g stroke={FINDING_COLOR.implant} strokeWidth="1.5" fill="var(--background)">
              <path d="M15 59 L15 18 L20 10 L25 18 L25 59 Z" />
              {[22, 29, 36, 43, 50].map((y) => (
                <path key={y} d={`M13 ${y} L27 ${y - 3}`} />
              ))}
            </g>
          ) : (
            ROOTS[kind][jaw].map((d) => (
              <path
                key={d}
                d={d}
                fill="var(--background)"
                stroke={outline}
                strokeWidth="1.2"
                strokeDasharray={dashed}
              />
            ))
          )}
          {whole.has("root_canal") && !implant
            ? CANALS[kind][jaw].map((d) => (
                <path
                  key={d}
                  d={d}
                  stroke={FINDING_COLOR.root_canal}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
              ))
            : null}
          <path
            d={CROWNS[kind]}
            fill={crownFill ?? "var(--background)"}
            fillOpacity={crownFill ? 0.55 : 1}
            stroke={outline}
            strokeWidth="1.2"
            strokeDasharray={dashed}
          />
          {whole.has("bridge") ? (
            <path d="M0 70 L40 70" stroke={FINDING_COLOR.bridge} strokeWidth="3" />
          ) : null}
          {whole.has("fracture") ? (
            <path
              d="M8 66 L15 74 L21 67 L27 76 L33 69"
              fill="none"
              stroke={FINDING_COLOR.fracture}
              strokeWidth="2"
              strokeLinejoin="round"
            />
          ) : null}
          {whole.has("caries") ? (
            <path d={CROWNS[kind]} fill={FINDING_COLOR.caries} fillOpacity={0.5} />
          ) : null}
        </g>
        {treatment ? (
          <path
            d={CROWNS[kind]}
            fill={treatment}
            fillOpacity={0.35}
            stroke={treatment}
            strokeWidth="2"
          />
        ) : null}
        {missing ? (
          <path
            d="M6 30 L34 90 M34 30 L6 90"
            stroke={outline}
            strokeWidth="2"
            strokeLinecap="round"
          />
        ) : null}
      </g>
    </svg>
  )
}

// --- occlusal view: five clickable surfaces ----------------------------------

const C = 20
const R_OUT = 17
const R_IN = 7

function sector(fromDeg: number, toDeg: number) {
  const p = (r: number, deg: number) => {
    const a = (deg * Math.PI) / 180
    return `${(C + r * Math.cos(a)).toFixed(2)} ${(C + r * Math.sin(a)).toFixed(2)}`
  }
  return `M${p(R_OUT, fromDeg)} A${R_OUT} ${R_OUT} 0 0 1 ${p(R_OUT, toDeg)} L${p(R_IN, toDeg)} A${R_IN} ${R_IN} 0 0 0 ${p(R_IN, fromDeg)} Z`
}

const SECTORS = {
  top: sector(-135, -45),
  right: sector(-45, 45),
  bottom: sector(45, 135),
  left: sector(135, 225),
}

/**
 * Which surface sits where on the chart. Buccal faces the outside of the
 * chart; mesial faces the midline (patient's right is drawn on the left).
 */
function surfaceAt(tooth: number, pos: keyof typeof SECTORS): ToothSurface {
  const q = Math.floor(tooth / 10)
  const upper = [1, 2, 5, 6].includes(q)
  const rightSide = [1, 4, 5, 8].includes(q)
  if (pos === "top") return upper ? "B" : "L"
  if (pos === "bottom") return upper ? "L" : "B"
  if (pos === "right") return rightSide ? "M" : "D"
  return rightSide ? "D" : "M"
}

function OcclusalView({
  tooth,
  state,
  selected,
  onSurface,
}: {
  tooth: number
  state?: ToothState
  selected?: ReadonlySet<ToothSurface>
  onSurface?: (s: ToothSurface) => void
}) {
  const missing = state?.whole.has("missing")
  const fill = (s: ToothSurface) => {
    if (state?.done.has(s)) return DONE_COLOR
    if (state?.planned.has(s)) return PLANNED_COLOR
    const f = state?.surface[s]
    return f ? FINDING_COLOR[f] : "var(--background)"
  }
  const part = (s: ToothSurface, d: string | null) => {
    const color = fill(s)
    const props = {
      fill: color,
      fillOpacity: color === "var(--background)" ? 1 : 0.75,
      stroke: "var(--muted-foreground)",
      strokeWidth: 1,
      className: cn(onSurface && "cursor-pointer hover:opacity-70"),
      onClick: onSurface
        ? (e: React.MouseEvent) => {
            e.stopPropagation()
            onSurface(s)
          }
        : undefined,
    }
    return (
      <g key={s}>
        {d ? <path d={d} {...props} /> : <circle cx={C} cy={C} r={R_IN} {...props} />}
        {selected?.has(s) ? (
          d ? (
            <path d={d} fill="var(--foreground)" fillOpacity={0.3} pointerEvents="none" />
          ) : (
            <circle
              cx={C}
              cy={C}
              r={R_IN}
              fill="var(--foreground)"
              fillOpacity={0.3}
              pointerEvents="none"
            />
          )
        ) : null}
      </g>
    )
  }
  return (
    <svg viewBox="0 0 40 40" className="size-8 xl:size-10" opacity={missing ? 0.3 : 1}>
      {(Object.keys(SECTORS) as (keyof typeof SECTORS)[]).map((pos) =>
        part(surfaceAt(tooth, pos), SECTORS[pos]),
      )}
      {part("O", null)}
    </svg>
  )
}

// --- chart ------------------------------------------------------------------

function describe(tooth: number, state?: ToothState): string {
  const lines = [`Diş ${tooth}`]
  for (const f of state?.findings ?? [])
    lines.push(
      `• ${FINDING_LABELS[f.kind]}${f.surfaces.length ? ` (${surfacesText(f.surfaces)})` : ""}`,
    )
  for (const i of state?.items ?? [])
    lines.push(
      `• ${i.name}${i.surfaces.length ? ` (${surfacesText(i.surfaces)})` : ""} — ${ITEM_STATUS_LABELS[i.status]}`,
    )
  return lines.join("\n")
}

function ToothColumn({
  tooth,
  state,
  selection,
  onToggleTooth,
  onToggleSurface,
}: {
  tooth: number
  state?: ToothState
  selection: Selection
  onToggleTooth?: (t: number, range: boolean) => void
  onToggleSurface?: (t: number, s: ToothSurface) => void
}) {
  const upper = [1, 2, 5, 6].includes(Math.floor(tooth / 10))
  const selected = selection.has(tooth)
  const number = (
    <span
      className={cn(
        "text-[11px] font-medium tabular-nums",
        selected ? "text-primary" : "text-muted-foreground",
      )}
    >
      {tooth}
    </span>
  )
  const occlusal = (
    <OcclusalView
      tooth={tooth}
      state={state}
      selected={selection.get(tooth)}
      onSurface={onToggleSurface ? (s) => onToggleSurface(tooth, s) : undefined}
    />
  )
  return (
    <div
      role={onToggleTooth ? "button" : undefined}
      tabIndex={onToggleTooth ? 0 : undefined}
      aria-pressed={onToggleTooth ? selected : undefined}
      aria-label={`Diş ${tooth}`}
      title={describe(tooth, state)}
      onClick={(e) => onToggleTooth?.(tooth, e.shiftKey)}
      onKeyDown={(e) => {
        if (onToggleTooth && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault()
          onToggleTooth(tooth, e.shiftKey)
        }
      }}
      className={cn(
        "flex w-10 shrink-0 xl:w-12 flex-col items-center gap-1 rounded-md py-1 transition outline-none",
        onToggleTooth &&
          "cursor-pointer hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
        selected && "bg-primary/10 ring-1 ring-primary",
      )}
    >
      {upper ? (
        <>
          {number}
          <SideView tooth={tooth} state={state} />
          {occlusal}
        </>
      ) : (
        <>
          {occlusal}
          <SideView tooth={tooth} state={state} />
          {number}
        </>
      )}
    </div>
  )
}

function Row({
  teeth,
  states,
  ...props
}: {
  teeth: number[]
  states: Map<number, ToothState>
  selection: Selection
  onToggleTooth?: (t: number, range: boolean) => void
  onToggleSurface?: (t: number, s: ToothSurface) => void
}) {
  const half = teeth.length / 2
  return (
    <div className="flex justify-center gap-0.5">
      {teeth.map((t, i) => (
        <div key={t} className={cn("flex", i === half && "ml-1.5 border-l pl-1.5")}>
          <ToothColumn tooth={t} state={states.get(t)} {...props} />
        </div>
      ))}
    </div>
  )
}

export function Odontogram({
  findings,
  items,
  layers,
  primary,
  selection,
  onToggleTooth,
  onToggleSurface,
}: {
  findings: Finding[]
  items: PlanItem[]
  layers: Layers
  primary: boolean
  selection: Selection
  onToggleTooth?: (t: number, range: boolean) => void
  onToggleSurface?: (t: number, s: ToothSurface) => void
}) {
  const states = toothStates(findings, items, layers)
  const chart = primary ? PRIMARY_TEETH : PERMANENT_TEETH
  const props = { states, selection, onToggleTooth, onToggleSurface }
  return (
    <div className="overflow-x-auto">
      <div className="mx-auto grid w-max gap-2 py-1">
        <div className="flex justify-between px-1 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
          <span>Sağ</span>
          <span>Üst çene</span>
          <span>Sol</span>
        </div>
        <Row teeth={chart.upper} {...props} />
        <div className="border-t border-dashed" />
        <Row teeth={chart.lower} {...props} />
        <div className="flex justify-between px-1 text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
          <span>Sağ</span>
          <span>Alt çene</span>
          <span>Sol</span>
        </div>
      </div>
    </div>
  )
}

/** Small swatches explaining the colours. */
export function OdontogramLegend({ layers }: { layers: Layers }) {
  const swatch = (color: string, label: string) => (
    <span key={label} className="inline-flex items-center gap-1.5">
      <span className="size-2.5 rounded-sm" style={{ background: color }} />
      {label}
    </span>
  )
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {layers.findings
        ? [
            swatch(FINDING_COLOR.caries, "Çürük"),
            swatch(FINDING_COLOR.fracture, "Kırık"),
            swatch(FINDING_COLOR.filling, "Mevcut restorasyon"),
          ]
        : null}
      {layers.treatments
        ? [swatch(PLANNED_COLOR, "Planlanan tedavi"), swatch(DONE_COLOR, "Yapılan tedavi")]
        : null}
    </div>
  )
}
