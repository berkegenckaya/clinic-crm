"use client"

import type { PatientFile } from "@clinic/contracts"
import {
  Box,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  ImageIcon,
  MoreHorizontal,
  Pencil,
  ScanLine,
  Trash2,
  Upload,
} from "lucide-react"
import { useCallback, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import { ListPager, usePages } from "@/components/list-pager"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { errorMessage } from "@/lib/errors"
import {
  canPreview,
  FILE_GROUPS,
  FILE_KIND_LABELS,
  isXray,
  openFile,
  parseTeeth,
  usePatientFiles,
  useRefreshFiles,
} from "@/lib/files"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"
import { KindSelect, TeethField } from "./file-fields"
import { FileViewer } from "./file-viewer"
import { toPending, UploadDialog, type Pending } from "./upload-dialog"

function KindIcon({ file, className }: { file: PatientFile; className?: string }) {
  const Icon =
    file.kind === "cbct"
      ? ScanLine
      : file.kind === "scan"
        ? Box
        : file.mimeType.startsWith("image/")
          ? ImageIcon
          : FileText
  return <Icon className={className} aria-hidden />
}

/**
 * Dosyalar tab (K-035): X-rays, photos and documents. Drop files anywhere on
 * the card or use the button; click a picture to open the viewer.
 */
export function PatientFiles({ patientId }: { patientId: string }) {
  const files = usePatientFiles(patientId)
  const canWrite = useCan("patients.write")
  const refresh = useRefreshFiles(patientId)
  const input = useRef<HTMLInputElement>(null)
  const [group, setGroup] = useState("all")
  const [tooth, setTooth] = useState("all")
  const [pending, setPending] = useState<Pending[] | null>(null)
  const [dragging, setDragging] = useState(false)
  const [viewing, setViewing] = useState<number | null>(null)
  const [editing, setEditing] = useState<PatientFile | null>(null)
  const [deleting, setDeleting] = useState<PatientFile | null>(null)

  const teeth = useMemo(
    () => [...new Set((files.data ?? []).flatMap((f) => f.teeth))].sort((a, b) => a - b),
    [files.data],
  )
  const shown = useMemo(() => {
    const kinds = FILE_GROUPS.find((g) => g.id === group)?.kinds
    return (files.data ?? []).filter(
      (f) =>
        (!kinds || kinds.includes(f.kind)) && (tooth === "all" || f.teeth.includes(Number(tooth))),
    )
  }, [files.data, group, tooth])
  const pages = usePages(shown, 24)
  const pictures = useMemo(() => shown.filter((f) => canPreview(f.mimeType)), [shown])

  const choose = (list: FileList | null) => {
    if (list?.length) setPending(toPending([...list]))
  }
  const closeUpload = useCallback(() => setPending(null), [])

  const open = (f: PatientFile) => {
    const i = pictures.findIndex((p) => p.id === f.id)
    if (i >= 0) setViewing(i)
    else openFile(f).catch((e) => toast.error(errorMessage(e)))
  }

  return (
    <Card
      className="relative"
      onDragOver={(e) => {
        if (!canWrite || !e.dataTransfer.types.includes("Files")) return
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false)
      }}
      onDrop={(e) => {
        if (!canWrite) return
        e.preventDefault()
        setDragging(false)
        choose(e.dataTransfer.files)
      }}
    >
      {dragging ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-primary bg-background/85 text-sm font-medium">
          Yüklemek için bırakın
        </div>
      ) : null}
      <CardHeader>
        <CardTitle>Dosyalar</CardTitle>
        <CardDescription>Röntgen, fotoğraf, tarama ve belgeler</CardDescription>
        {canWrite ? (
          <CardAction>
            <Button onClick={() => input.current?.click()}>
              <Upload /> Dosya yükle
            </Button>
            <input
              ref={input}
              type="file"
              multiple
              className="hidden"
              accept="image/*,application/pdf,.dcm,.zip,.stl"
              onChange={(e) => {
                choose(e.target.files)
                e.target.value = ""
              }}
            />
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-4">
        {files.data?.length ? (
          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={group}
              onValueChange={(v) => v && setGroup(v)}
            >
              <ToggleGroupItem value="all">Tümü</ToggleGroupItem>
              {FILE_GROUPS.map((g) => (
                <ToggleGroupItem key={g.id} value={g.id}>
                  {g.label}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            {teeth.length ? (
              <Select value={tooth} onValueChange={setTooth}>
                <SelectTrigger size="sm" className="w-32" aria-label="Diş">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Tüm dişler</SelectItem>
                  {teeth.map((t) => (
                    <SelectItem key={t} value={String(t)}>
                      Diş {t}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
          </div>
        ) : null}

        {files.isPending ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="aspect-[4/3]" />
            ))}
          </div>
        ) : files.isError ? (
          <p className="text-sm text-destructive">{errorMessage(files.error)}</p>
        ) : !files.data?.length ? (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FolderOpen />
              </EmptyMedia>
              <EmptyTitle>Henüz dosya yok</EmptyTitle>
              <EmptyDescription>
                {canWrite
                  ? "Röntgen, fotoğraf veya belgeleri buraya sürükleyin ya da seçin. En fazla 100 MB."
                  : "Bu hastaya yüklenmiş dosya bulunmuyor."}
              </EmptyDescription>
            </EmptyHeader>
            {canWrite ? (
              <EmptyContent>
                <Button variant="outline" onClick={() => input.current?.click()}>
                  <Upload /> Dosya seç
                </Button>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : !shown.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Bu filtrede dosya yok.</p>
        ) : (
          <>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {pages.rows.map((f) => (
                <li key={f.id} className="group relative overflow-hidden rounded-lg border">
                  <button
                    type="button"
                    className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => open(f)}
                  >
                    <div
                      className={cn(
                        "flex aspect-[4/3] items-center justify-center overflow-hidden",
                        isXray(f.kind) ? "bg-black" : "bg-muted",
                      )}
                    >
                      {f.thumbUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element -- signed preview URL
                        <img
                          src={f.thumbUrl}
                          alt=""
                          loading="lazy"
                          className={cn(
                            "size-full transition group-hover:scale-[1.03]",
                            isXray(f.kind) ? "object-contain" : "object-cover",
                          )}
                        />
                      ) : (
                        <KindIcon file={f} className="size-10 text-muted-foreground" />
                      )}
                    </div>
                    <div className="grid gap-0.5 p-2.5 pr-9">
                      <span className="truncate text-sm font-medium">{f.title}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {FILE_KIND_LABELS[f.kind]} · {formatDate(f.takenOn)}
                      </span>
                      {f.teeth.length ? (
                        <span className="truncate font-mono text-xs text-muted-foreground">
                          Diş {f.teeth.join(", ")}
                        </span>
                      ) : null}
                    </div>
                  </button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="absolute right-1 bottom-1.5 size-7"
                        aria-label="Dosya işlemleri"
                      >
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onClick={() => openFile(f).catch((e) => toast.error(errorMessage(e)))}
                      >
                        <ExternalLink /> Yeni sekmede aç
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => openFile(f, true).catch((e) => toast.error(errorMessage(e)))}
                      >
                        <Download /> İndir
                      </DropdownMenuItem>
                      {canWrite ? (
                        <>
                          <DropdownMenuItem onClick={() => setEditing(f)}>
                            <Pencil /> Düzenle
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem variant="destructive" onClick={() => setDeleting(f)}>
                            <Trash2 /> Sil
                          </DropdownMenuItem>
                        </>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              ))}
            </ul>
            <ListPager {...pages} />
          </>
        )}
      </CardContent>

      {pending ? (
        <UploadDialog patientId={patientId} initial={pending} onClose={closeUpload} />
      ) : null}
      {viewing !== null && pictures[viewing] ? (
        <FileViewer
          files={pictures}
          index={viewing}
          onIndex={setViewing}
          onClose={() => setViewing(null)}
        />
      ) : null}
      {editing ? (
        <EditFileDialog
          file={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            refresh()
            setEditing(null)
          }}
        />
      ) : null}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Dosya silinsin mi?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.title} listeden kaldırılır. Yasal saklama süresi boyunca arşivde tutulur.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Vazgeç</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={async () => {
                if (!deleting) return
                try {
                  await api.delete(`/patient-files/${deleting.id}`)
                  refresh()
                  toast.success("Dosya silindi")
                } catch (e) {
                  toast.error(errorMessage(e))
                }
              }}
            >
              Sil
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  )
}

function EditFileDialog({
  file,
  onClose,
  onSaved,
}: {
  file: PatientFile
  onClose: () => void
  onSaved: () => void
}) {
  const [kind, setKind] = useState(file.kind)
  const [title, setTitle] = useState(file.title)
  const [teeth, setTeeth] = useState(file.teeth.join(" "))
  const [takenOn, setTakenOn] = useState(file.takenOn ?? "")
  const [notes, setNotes] = useState(file.notes ?? "")
  const [saving, setSaving] = useState(false)
  const parsed = teeth.trim() ? parseTeeth(teeth) : []

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Dosyayı düzenle</DialogTitle>
          <DialogDescription className="truncate">{file.fileName}</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!parsed) return
            setSaving(true)
            try {
              await api.patch(`/patient-files/${file.id}`, {
                kind,
                title: title.trim() || null,
                teeth: parsed,
                takenOn: takenOn || null,
                notes: notes.trim() || null,
              })
              toast.success("Dosya güncellendi")
              onSaved()
            } catch (err) {
              toast.error(errorMessage(err))
            } finally {
              setSaving(false)
            }
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="file-title">Başlık</FieldLabel>
              <Input
                id="file-title"
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field>
                <FieldLabel htmlFor="file-kind">Tür</FieldLabel>
                <KindSelect id="file-kind" value={kind} onChange={setKind} />
              </Field>
              <Field>
                <FieldLabel htmlFor="file-taken">Çekim tarihi</FieldLabel>
                <Input
                  id="file-taken"
                  type="date"
                  value={takenOn}
                  onChange={(e) => setTakenOn(e.target.value)}
                />
              </Field>
            </div>
            <TeethField id="file-teeth" value={teeth} onChange={setTeeth} />
            <Field>
              <FieldLabel htmlFor="file-notes">Not</FieldLabel>
              <Textarea
                id="file-notes"
                maxLength={2000}
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
          </FieldGroup>
          <DialogFooter className="mt-6">
            <Button type="button" variant="outline" onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={saving || !parsed}>
              Kaydet
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
