"use client"

import type { PlanDiscountInput } from "@clinic/contracts"
import {
  CalendarPlus,
  Check,
  MoreHorizontal,
  Pencil,
  Percent,
  Printer,
  RotateCcw,
  Trash2,
  Undo2,
  X,
} from "lucide-react"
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  formatMoney,
  ITEM_STATUS_LABELS,
  itemLocation,
  itemNet,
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
import { useVertical } from "@/components/vertical-provider"

export type PlanActions = {
  setStatus: (plan: TreatmentPlan, status: PlanStatus) => void
  edit: (plan: TreatmentPlan) => void
  remove: (plan: TreatmentPlan) => void
  setItemStatus: (item: PlanItem, status: ItemStatus) => void
  setItemPrice: (item: PlanItem, v: { price: number; discount: number }) => void
  discount: (plan: TreatmentPlan, input: PlanDiscountInput) => Promise<boolean>
  removeItem: (item: PlanItem) => void
}

const STATUS_BADGE: Record<PlanStatus, string> = {
  draft: "",
  approved: "border-chart-2/40 bg-chart-2/10 text-chart-2",
  rejected: "text-muted-foreground",
}

function Amount({ item }: { item: PlanItem }) {
  return item.discount ? (
    <span className="grid justify-items-end leading-tight">
      <span className="tabular-nums">{formatMoney(itemNet(item))}</span>
      <span className="text-xs text-muted-foreground tabular-nums line-through">
        {formatMoney(item.price)}
      </span>
    </span>
  ) : (
    <span className="tabular-nums">{formatMoney(item.price)}</span>
  )
}

/** Who accepts and pays: the patient, or the animal's owner (K-045). */
const usePayer = () => (useVertical() === "vet" ? "Sahibi" : "Hasta")

function PriceEditor({
  item,
  onSave,
}: {
  item: PlanItem
  onSave: (v: { price: number; discount: number }) => void
}) {
  const payer = usePayer()
  const [open, setOpen] = useState(false)
  const [price, setPrice] = useState("")
  const [discount, setDiscount] = useState("")
  const p = parseMoney(price)
  const d = discount.trim() ? parseMoney(discount) : 0
  const valid = p !== null && d !== null && d <= p
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) {
          setPrice(moneyInput(item.price))
          setDiscount(item.discount ? moneyInput(item.discount) : "")
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="rounded px-1 underline decoration-dotted underline-offset-4 hover:bg-accent"
          aria-label="Fiyatı veya indirimi değiştir"
        >
          <Amount item={item} />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-60" align="end">
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            if (!valid) return
            onSave({ price: p, discount: d })
            setOpen(false)
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor={`price-${item.id}`}>Fiyat (₺)</Label>
            <Input
              id={`price-${item.id}`}
              autoFocus
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              aria-invalid={p === null}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={`discount-${item.id}`}>İndirim (₺)</Label>
            <Input
              id={`discount-${item.id}`}
              inputMode="decimal"
              placeholder="0"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              aria-invalid={d === null || (p !== null && d !== null && d > p)}
            />
          </div>
          {valid && d ? (
            <p className="text-xs text-muted-foreground">
              {payer} öder: {formatMoney(p - d)}
            </p>
          ) : null}
          <Button type="submit" size="sm" disabled={!valid}>
            Kaydet
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  )
}

/** Plan-wide discount, spread over the planned lines by the API (K-024). */
function DiscountDialog({
  plan,
  open,
  onOpenChange,
  onApply,
}: {
  plan: TreatmentPlan
  open: boolean
  onOpenChange: (o: boolean) => void
  onApply: (input: PlanDiscountInput) => Promise<boolean>
}) {
  const payer = usePayer()
  const [type, setType] = useState<"percent" | "amount">("percent")
  const [value, setValue] = useState("")
  const planned = plan.items.filter((i) => i.status === "planned")
  const base = planned.reduce((s, i) => s + i.price, 0)
  const pct = Number(value.replace(",", "."))
  const amount =
    type === "percent"
      ? value.trim() && pct >= 0 && pct <= 100
        ? Math.round((base * pct) / 100)
        : null
      : parseMoney(value)
  const valid = amount !== null && amount <= base
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Plana indirim uygula</DialogTitle>
          <DialogDescription>
            Planlanan {planned.length} tedaviye fiyatları oranında dağıtılır; önceki indirimlerin
            yerine geçer. Yapılmış tedaviler değişmez.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!valid) return
            const ok = await onApply(
              type === "percent" ? { type, value: pct } : { type, value: amount },
            )
            if (ok) {
              setValue("")
              onOpenChange(false)
            }
          }}
        >
          <ToggleGroup
            type="single"
            variant="outline"
            value={type}
            onValueChange={(v) => v && setType(v as "percent" | "amount")}
            className="w-full"
          >
            <ToggleGroupItem value="percent" className="flex-1">
              Yüzde (%)
            </ToggleGroupItem>
            <ToggleGroupItem value="amount" className="flex-1">
              Tutar (₺)
            </ToggleGroupItem>
          </ToggleGroup>
          <Input
            autoFocus
            inputMode="decimal"
            placeholder={type === "percent" ? "Örn. 10" : "Örn. 1.000"}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label={type === "percent" ? "İndirim yüzdesi" : "İndirim tutarı"}
            aria-invalid={!!value.trim() && !valid}
          />
          <dl className="grid grid-cols-2 gap-1 text-sm">
            <dt className="text-muted-foreground">Planlanan toplam</dt>
            <dd className="text-right tabular-nums">{formatMoney(base)}</dd>
            <dt className="text-muted-foreground">İndirim</dt>
            <dd className="text-right tabular-nums">{valid ? `−${formatMoney(amount)}` : "—"}</dd>
            <dt className="font-medium">{payer} öder</dt>
            <dd className="text-right font-medium tabular-nums">
              {valid ? formatMoney(base - amount) : "—"}
            </dd>
          </dl>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Vazgeç
            </Button>
            <Button type="submit" disabled={!valid}>
              Uygula
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function PlanCard({
  plan,
  canWrite,
  actions,
  onBook,
}: {
  plan: TreatmentPlan
  canWrite: boolean
  actions: PlanActions
  /** Accepted plan, work left and no upcoming appointment: offer to book (K-039). */
  onBook?: () => void
}) {
  const live = plan.items.filter((i) => i.status !== "cancelled")
  const total = live.reduce((s, i) => s + itemNet(i), 0)
  const done = live.filter((i) => i.status === "done").reduce((s, i) => s + itemNet(i), 0)
  const discount = live.reduce((s, i) => s + i.discount, 0)
  const hasDone = live.some((i) => i.status === "done")
  const editable = canWrite && plan.status !== "rejected"
  const [discounting, setDiscounting] = useState(false)
  // Vet services have no tooth or jaw (K-045).
  const dental = useVertical() === "dental"
  const payer = usePayer()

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
            plan.approvedAt ? `Kabul: ${formatDate(plan.approvedAt)}` : null,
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
              <Check /> {payer} kabul etti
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
                {editable ? (
                  <DropdownMenuItem
                    disabled={!plan.items.some((i) => i.status === "planned" && i.price > 0)}
                    onSelect={() => setDiscounting(true)}
                  >
                    <Percent /> İndirim uygula
                  </DropdownMenuItem>
                ) : null}
                {plan.status === "draft" ? (
                  <DropdownMenuItem onSelect={() => actions.setStatus(plan, "rejected")}>
                    <X /> {payer} kabul etmedi
                  </DropdownMenuItem>
                ) : null}
                {plan.status !== "draft" ? (
                  <DropdownMenuItem
                    disabled={hasDone}
                    onSelect={() => actions.setStatus(plan, "draft")}
                  >
                    <RotateCcw /> Teklife geri al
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
                {dental ? <TableHead className="w-28">Diş / bölge</TableHead> : null}
                <TableHead>{dental ? "Tedavi" : "Hizmet"}</TableHead>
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
                  {dental ? (
                    <TableCell className="font-medium tabular-nums">{itemLocation(i)}</TableCell>
                  ) : null}
                  <TableCell className="whitespace-normal">{i.name}</TableCell>
                  <TableCell className="text-right">
                    {editable && i.status === "planned" ? (
                      <PriceEditor item={i} onSave={(v) => actions.setItemPrice(i, v)} />
                    ) : (
                      <Amount item={i} />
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
                <TableCell colSpan={dental ? 2 : 1}>
                  Toplam
                  {hasDone || discount ? (
                    <span className="ml-2 font-normal text-muted-foreground">
                      (
                      {[
                        hasDone ? `yapılan ${formatMoney(done)}` : null,
                        discount ? `indirim ${formatMoney(discount)}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      )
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
            {dental
              ? "Henüz tedavi yok. Şemadan diş seçip “Tedavi ekle” ile başlayın."
              : "Henüz hizmet yok. Aşağıdan teklife hizmet ekleyin."}
          </p>
        )}
        {onBook ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-chart-3/40 bg-chart-3/10 px-3 py-2 text-sm">
            <span className="mr-auto">
              {payer} planı kabul etti ama ileri tarihli randevusu yok.
            </span>
            <Button size="sm" variant="outline" onClick={onBook}>
              <CalendarPlus /> Randevu ver
            </Button>
          </div>
        ) : null}
        {plan.status === "draft" && plan.items.length ? (
          <p className="mt-3 text-xs text-muted-foreground">
            Bir tedaviyi ✓ ile “yapıldı” işaretlediğinizde plan kabul edilmiş sayılır.
          </p>
        ) : null}
      </CardContent>
      {editable ? (
        <DiscountDialog
          plan={plan}
          open={discounting}
          onOpenChange={setDiscounting}
          onApply={(input) => actions.discount(plan, input)}
        />
      ) : null}
    </Card>
  )
}
