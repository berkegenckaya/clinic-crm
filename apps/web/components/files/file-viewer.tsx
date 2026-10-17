"use client"

import { useQuery } from "@tanstack/react-query"
import type { PatientFile } from "@clinic/contracts"
import {
  ChevronLeft,
  ChevronRight,
  Contrast,
  Download,
  Maximize,
  RotateCw,
  Sun,
  ZoomIn,
  ZoomOut,
} from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { Toggle } from "@/components/ui/toggle"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import { FILE_KIND_LABELS, formatBytes, isXray, openFile } from "@/lib/files"
import { formatDate } from "@/lib/format"

type View = { zoom: number; x: number; y: number; rotate: number }
const FIT: View = { zoom: 1, x: 0, y: 0, rotate: 0 }

function Tool({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8" aria-label={label} onClick={onClick}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/**
 * Image viewer for X-rays and photos: zoom (wheel, buttons), pan (drag),
 * rotate, brightness/contrast and negative. Adjustments only change the
 * display, never the stored file. ← → move between the images of the list.
 */
export function FileViewer({
  files,
  index,
  onIndex,
  onClose,
}: {
  files: PatientFile[]
  index: number
  onIndex: (i: number) => void
  onClose: () => void
}) {
  const file = files[index]!
  const [view, setView] = useState(FIT)
  const [brightness, setBrightness] = useState(100)
  const [contrast, setContrast] = useState(100)
  const [invert, setInvert] = useState(false)
  const drag = useRef<{ x: number; y: number } | null>(null)

  // Every opening is recorded (patient data view); the link lives 15 minutes.
  const url = useQuery({
    queryKey: ["patient-files", "view", file.id],
    queryFn: () => api.get<{ url: string }>(`/patient-files/${file.id}/url`),
    staleTime: 10 * 60_000,
    gcTime: 10 * 60_000,
  })

  // A new image starts fitted; brightness etc. carry over (comparing films).
  const go = useCallback(
    (i: number) => {
      setView(FIT)
      onIndex(i)
    },
    [onIndex],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" && index < files.length - 1) go(index + 1)
      if (e.key === "ArrowLeft" && index > 0) go(index - 1)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [index, files.length, go])

  const zoomBy = (f: number) =>
    setView((v) => ({ ...v, zoom: Math.min(8, Math.max(0.5, v.zoom * f)) }))
  const reset = () => {
    setView(FIT)
    setBrightness(100)
    setContrast(100)
    setInvert(false)
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex h-[92svh] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-3 pr-12">
          <div className="grid min-w-0 flex-1 gap-0.5">
            <DialogTitle className="truncate text-base">{file.title}</DialogTitle>
            <DialogDescription className="flex flex-wrap items-center gap-x-2 text-xs">
              <span>{FILE_KIND_LABELS[file.kind]}</span>
              <span>· {formatDate(file.takenOn)}</span>
              <span>· {formatBytes(file.sizeBytes)}</span>
              {file.uploadedByName ? <span>· {file.uploadedByName}</span> : null}
            </DialogDescription>
          </div>
          {file.teeth.length ? (
            <div className="flex flex-wrap gap-1">
              {file.teeth.map((t) => (
                <Badge key={t} variant="secondary" className="font-mono">
                  {t}
                </Badge>
              ))}
            </div>
          ) : null}
          <span className="text-xs text-muted-foreground tabular-nums">
            {index + 1} / {files.length}
          </span>
        </div>

        <div
          className="relative flex-1 touch-none overflow-hidden bg-black select-none"
          onWheel={(e) => zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15)}
          onPointerDown={(e) => {
            drag.current = { x: e.clientX - view.x, y: e.clientY - view.y }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            if (!drag.current) return
            const start = drag.current
            setView((v) => ({ ...v, x: e.clientX - start.x, y: e.clientY - start.y }))
          }}
          onPointerUp={() => (drag.current = null)}
          onDoubleClick={() => setView((v) => (v.zoom > 1 ? FIT : { ...v, zoom: 2.5 }))}
        >
          {url.data ? (
            // eslint-disable-next-line @next/next/no-img-element -- signed URL, not optimisable
            <img
              src={url.data.url}
              alt={file.title}
              draggable={false}
              className="absolute inset-0 m-auto max-h-full max-w-full cursor-grab object-contain active:cursor-grabbing"
              style={{
                transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom}) rotate(${view.rotate}deg)`,
                filter: `brightness(${brightness}%) contrast(${contrast}%)${invert ? " invert(1)" : ""}`,
              }}
            />
          ) : url.isError ? (
            <p className="absolute inset-0 m-auto h-fit text-center text-sm text-white/70">
              {errorMessage(url.error)}
            </p>
          ) : (
            <Skeleton className="absolute inset-8 bg-white/10" />
          )}
          {index > 0 ? (
            <Button
              variant="secondary"
              size="icon"
              className="absolute top-1/2 left-3 -translate-y-1/2 rounded-full opacity-80"
              aria-label="Önceki"
              onClick={() => go(index - 1)}
            >
              <ChevronLeft />
            </Button>
          ) : null}
          {index < files.length - 1 ? (
            <Button
              variant="secondary"
              size="icon"
              className="absolute top-1/2 right-3 -translate-y-1/2 rounded-full opacity-80"
              aria-label="Sonraki"
              onClick={() => go(index + 1)}
            >
              <ChevronRight />
            </Button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t px-3 py-2">
          <div className="flex items-center">
            <Tool label="Uzaklaştır" onClick={() => zoomBy(1 / 1.25)}>
              <ZoomOut />
            </Tool>
            <span className="w-12 text-center text-xs tabular-nums">
              %{Math.round(view.zoom * 100)}
            </span>
            <Tool label="Yakınlaştır" onClick={() => zoomBy(1.25)}>
              <ZoomIn />
            </Tool>
            <Tool label="Döndür" onClick={() => setView((v) => ({ ...v, rotate: v.rotate + 90 }))}>
              <RotateCw />
            </Tool>
            <Tool label="Sığdır ve sıfırla" onClick={reset}>
              <Maximize />
            </Tool>
          </div>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Sun className="size-4" aria-hidden />
            <span className="sr-only">Parlaklık</span>
            <input
              type="range"
              min={40}
              max={200}
              value={brightness}
              onChange={(e) => setBrightness(Number(e.target.value))}
              className="w-24 accent-primary"
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-muted-foreground">
            <Contrast className="size-4" aria-hidden />
            <span className="sr-only">Kontrast</span>
            <input
              type="range"
              min={40}
              max={250}
              value={contrast}
              onChange={(e) => setContrast(Number(e.target.value))}
              className="w-24 accent-primary"
            />
          </label>
          {isXray(file.kind) || invert ? (
            <Toggle size="sm" pressed={invert} onPressedChange={setInvert} aria-label="Negatif">
              Negatif
            </Toggle>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            onClick={() => openFile(file, true).catch((e) => toast.error(errorMessage(e)))}
          >
            <Download /> İndir
          </Button>
        </div>
        {file.notes ? (
          <p className="border-t px-4 py-2 text-sm whitespace-pre-line text-muted-foreground">
            {file.notes}
          </p>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
