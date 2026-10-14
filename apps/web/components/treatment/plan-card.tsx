"use client"

import { Check, MoreHorizontal, Pencil, Printer, RotateCcw, Trash2, Undo2, X } from "lucide-react"
import { useState } from "react"
import { Badge } from "@/components/ui/badge"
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  formatMoney,
  ITEM_STATUS_LABELS,
  itemLocation,
  moneyInput,
  parseMoney,
  PLAN_STATUS_LABELS,
  type ItemStatus,
  type PlanItem,
  type PlanStatus,
  type TreatmentPlan,
} from "@/lib/clinical"
import { formatDate } from "@/lib/format"
import { cn } from "@/lib/utils"

export type PlanActions = {
  setStatus: (plan: TreatmentPlan, status: PlanStatus) => void
  edit: (plan: TreatmentPlan) => void
  remove: (plan: TreatmentPlan) => void
  setItemStatus: (item: PlanItem, status: ItemStatus) => void
  setItemPrice: (item: PlanItem, price: number) => void
  removeItem: (item: PlanItem) => void
}

const STATUS_BADGE: Record<PlanStatus, string> = {
  draft: "",
  approved: "border-chart-2/40 bg-chart-2/10 text-chart-2",
  rejected: "text-muted-foreground",
}

function PriceEditor({ item, onSave }: { item: PlanItem; onSave: (price: number) => void }) {
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState("")
  const parsed = parseMoney(value)
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) setValue(moneyInput(item.price))
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="rounded px-1 tabular-nums underline decoration-dotted underline-offset-4 hover:bg-accent"
          aria-label="Fiyatı değiştir"
        >
          {formatMoney(item.price)}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-56" align="end">
        <form
          className="grid gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (parsed === null) return
            onSave(parsed)
            setOpen(false)
          }}
        >
          <Input
            autoFocus
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label="Fiyat (₺)"
            aria-invalid={parsed === null}
          />
          <Button type="submit" size="sm" disabled={parsed === null}>
            Kaydet
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  )
}

export function PlanCard({
  plan,
  canWrite,
  actions,
}: {
  plan: TreatmentPlan
  canWrite: boolean
  actions: PlanActions
}) {
  const live = plan.items.filter((i) => i.status !== "cancelled")
  const total = live.reduce((s, i) => s + i.price, 0)
  const done = live.filter((i) => i.status === "done").reduce((s, i) => s + i.price, 0)
  const hasDone = live.some((i) => i.status === "done")
  const editable = canWrite && plan.status !== "rejected"

  return (
    <Card className={cn(plan.status === "rejected" && "opacity-70")}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2">
          {plan.name}
          <Badge variant="outline" className={STATUS_BADGE[plan.status]}>
            {PLAN_STATUS_LABELS[plan.status]}
          </Badge>
        </CardTitle>
        <CardDescription>
          {[
            plan.doctorName ?? "Hekim atanmadı",
            `Oluşturma: ${formatDate(plan.createdAt)}`,
            plan.approvedAt ? `Onay: ${formatDate(plan.approvedAt)}` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </CardDescription>
        <CardAction className="flex items-center gap-2">
          <Button size="sm" variant="outline" asChild>
            <a
              href={`/print/patients/${plan.patientId}?doc=plan&plan=${plan.id}`}
              target="_blank"
              rel="noopener"
              aria-label="Teklifi yazdır / PDF"
            >
              <Printer /> <span className="hidden sm:inline">Yazdır</span>
            </a>
          </Button>
          {canWrite && plan.status === "draft" ? (
            <Button size="sm" onClick={() => actions.setStatus(plan, "approved")}>
              <Check /> Onayla
            </Button>
          ) : null}
          {canWrite ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" aria-label="Plan işlemleri">
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => actions.edit(plan)}>
                  <Pencil /> Planı düzenle (ad, hekim)
                </DropdownMenuItem>
                {plan.status === "draft" ? (
                  <DropdownMenuItem onSelect={() => actions.setStatus(plan, "rejected")}>
                    <X /> Hasta reddetti
                  </DropdownMenuItem>
                ) : null}
                {plan.status !== "draft" ? (
                  <DropdownMenuItem
                    disabled={hasDone}
                    onSelect={() => actions.setStatus(plan, "draft")}
                  >
                    <RotateCcw /> Taslağa geri al
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={hasDone}
                  onSelect={() => actions.remove(plan)}
                >
                  <Trash2 /> Planı sil
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </CardAction>
      </CardHeader>
      <CardContent>
        {plan.items.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-28">Diş / bölge</TableHead>
                <TableHead>Tedavi</TableHead>
                <TableHead className="text-right">Fiyat</TableHead>
                <TableHead className="w-24">Durum</TableHead>
                {editable ? <TableHead className="w-20" /> : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {plan.items.map((i) => (
                <TableRow
                  key={i.id}
                  className={cn(i.status === "cancelled" && "text-muted-foreground line-through")}
                >
                  <TableCell className="font-medium tabular-nums">{itemLocation(i)}</TableCell>
                  <TableCell className="whitespace-normal">{i.name}</TableCell>
                  <TableCell className="text-right">
                    {editable && i.status === "planned" ? (
                      <PriceEditor item={i} onSave={(p) => actions.setItemPrice(i, p)} />
                    ) : (
                      <span className="tabular-nums">{formatMoney(i.price)}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={cn(
                        i.status === "done" && "border-chart-2/40 bg-chart-2/10 text-chart-2",
                        i.status === "planned" && "border-chart-1/40 bg-chart-1/10 text-chart-1",
                      )}
                    >
                      {ITEM_STATUS_LABELS[i.status]}
                    </Badge>
                  </TableCell>
                  {editable ? (
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        {i.status === "planned" ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7 text-chart-2"
                            title="Yapıldı olarak işaretle"
                            aria-label="Yapıldı olarak işaretle"
                            onClick={() => actions.setItemStatus(i, "done")}
                          >
                            <Check />
                          </Button>
                        ) : null}
                        {i.status !== "planned" ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7"
                            title="Planlandı durumuna geri al"
                            aria-label="Planlandı durumuna geri al"
                            onClick={() => actions.setItemStatus(i, "planned")}
                          >
                            <Undo2 />
                          </Button>
                        ) : plan.status === "draft" ? (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7 text-destructive hover:text-destructive"
                            title="Kalemi sil"
                            aria-label="Kalemi sil"
                            onClick={() => actions.removeItem(i)}
                          >
                            <Trash2 />
                          </Button>
                        ) : (
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-7"
                            title="İptal et"
                            aria-label="İptal et"
                            onClick={() => actions.setItemStatus(i, "cancelled")}
                          >
                            <X />
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={2}>
                  Toplam
                  {hasDone ? (
                    <span className="ml-2 font-normal text-muted-foreground">
                      (yapılan {formatMoney(done)})
                    </span>
                  ) : null}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(total)}</TableCell>
                <TableCell colSpan={editable ? 2 : 1} />
              </TableRow>
            </TableFooter>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">
            Henüz tedavi yok. Şemadan diş seçip “Tedavi ekle” ile başlayın.
          </p>
        )}
        {plan.status === "draft" && plan.items.length ? (
          <p className="mt-3 text-xs text-muted-foreground">
            Bir tedaviyi ✓ ile “yapıldı” işaretlediğinizde plan onaylanır.
          </p>
        ) : null}
      </CardContent>
    </Card>
  )
}
