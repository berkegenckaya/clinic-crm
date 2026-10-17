import { z } from "zod"

// --- notifications (K-025) --------------------------------------------------
/** Computed from the data; each member marks them read or snoozes them. */
export const NOTIFICATION_KINDS = [
  "installment_overdue",
  "installment_due",
  "appointments_today",
  "appointments_tomorrow",
  "appointment_no_show",
  "treatment_waiting",
  "stock_low",
] as const
export type NotificationKind = (typeof NOTIFICATION_KINDS)[number]

const key = z.string().min(3).max(120)

export const markNotificationsSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read"), keys: z.array(key).min(1).max(500) }),
  z.object({ action: z.literal("unread"), keys: z.array(key).min(1).max(500) }),
  z.object({
    action: z.literal("snooze"),
    keys: z.array(key).min(1).max(500),
    until: z.iso.datetime({ offset: true }),
  }),
])
export type MarkNotificationsInput = z.infer<typeof markNotificationsSchema>
