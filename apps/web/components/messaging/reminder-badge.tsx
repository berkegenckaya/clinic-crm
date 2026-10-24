import type { ReminderState } from "@clinic/contracts"
import { Check, RotateCw, X } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { ago } from "@/lib/messaging"
import { cn } from "@/lib/utils"

/**
 * Where a reminder list row stands (V2.1); nothing for "pending" and
 * "scheduled". Phones get the icon (and the reminder number) so table rows
 * do not widen; the full text is the title.
 */
export function ReminderBadge({
  state,
  count,
  lastAt,
  className,
}: {
  state: ReminderState
  count: number
  lastAt: string | null
  className?: string
}) {
  if (state === "reminded") {
    const text = `Hatırlatıldı${lastAt ? ` · ${ago(lastAt)}` : ""}`
    return (
      <Badge variant="secondary" className={cn("font-normal", className)} title={text}>
        <Check /> <span className="hidden sm:inline">{text}</span>
      </Badge>
    )
  }
  if (state === "remind_again") {
    const text = `${count + 1}. hatırlatma${lastAt ? ` · son ${ago(lastAt)}` : ""}`
    return (
      <Badge className={cn("bg-primary/10 font-normal text-primary", className)} title={text}>
        <RotateCw /> <span className="sm:hidden">{count + 1}.</span>
        <span className="hidden sm:inline">{text}</span>
      </Badge>
    )
  }
  if (state === "gave_up") {
    const text = `${count} kez hatırlatıldı, dönüş yok`
    return (
      <Badge
        variant="outline"
        className={cn("font-normal text-muted-foreground", className)}
        title={text}
      >
        <X /> <span className="hidden sm:inline">{text}</span>
      </Badge>
    )
  }
  return null
}
