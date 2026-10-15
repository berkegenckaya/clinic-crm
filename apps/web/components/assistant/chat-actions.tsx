"use client"

import { useQuery } from "@tanstack/react-query"
import {
  CalendarPlus,
  ExternalLink,
  MessageCircle,
  MoreHorizontal,
  Phone,
  Wallet,
} from "lucide-react"
import Link from "next/link"
import { createContext, useContext, useState } from "react"
import { AppointmentDialog, type CalendarResources } from "@/components/appointment-dialog"
import { PaymentDialog } from "@/components/finance/payment-dialogs"
import type { PickedPatient } from "@/components/patient-picker"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useCan } from "@/hooks/use-me"
import { api } from "@/lib/api"
import { patientName } from "@/lib/finance"
import type { Branch, Clinic, Member, Unit } from "@/lib/types"

const TREATING = new Set(["owner", "admin", "doctor"])

type Patient = PickedPatient

type Actions = {
  /** Send a question as if the member typed it. */
  ask: (text: string) => void
  /** Answer a write tool's approval request. */
  respond: (approvalId: string, approved: boolean) => void
  takePayment: (p: Patient) => void
  book: (p: Patient) => void
  busy: boolean
}

const ActionsContext = createContext<Actions | null>(null)

export function useChatActions(): Actions {
  const a = useContext(ActionsContext)
  if (!a) throw new Error("useChatActions outside ChatActionsProvider")
  return a
}

/** Same lists the calendar uses to fill the appointment dialog. */
function useCalendarResources(enabled: boolean): CalendarResources | null {
  const clinic = useQuery({
    queryKey: ["clinic"],
    queryFn: () => api.get<Clinic>("/clinic"),
    enabled,
  })
  const branches = useQuery({
    queryKey: ["branches"],
    queryFn: () => api.get<Branch[]>("/branches"),
    enabled,
  })
  const units = useQuery({ queryKey: ["units"], queryFn: () => api.get<Unit[]>("/units"), enabled })
  const members = useQuery({
    queryKey: ["members"],
    queryFn: () => api.get<Member[]>("/members"),
    enabled,
  })
  if (!branches.data || !units.data || !members.data) return null
  return {
    branches: branches.data.filter((b) => b.isActive),
    units: units.data,
    doctors: members.data.filter((m) => m.isActive && TREATING.has(m.role)),
    slotMinutes: clinic.data?.settings.slotMinutes ?? 15,
  }
}

/** Next free-looking start: the next grid step at least 30 minutes from now. */
function nextStart(slot: number) {
  const now = new Date()
  const minutes = Math.ceil((now.getHours() * 60 + now.getMinutes() + 30) / slot) * slot
  return minutes < 20 * 60
    ? { date: now, startMinutes: Math.max(minutes, 9 * 60) }
    : { date: new Date(now.getTime() + 86_400_000), startMinutes: 9 * 60 }
}

/**
 * Lets result cards act without leaving the chat: the same payment and
 * appointment dialogs as the rest of the panel, plus ask / approve.
 */
export function ChatActionsProvider({
  ask,
  respond,
  busy,
  children,
}: {
  ask: Actions["ask"]
  respond: Actions["respond"]
  busy: boolean
  children: React.ReactNode
}) {
  const [paying, setPaying] = useState<Patient | null>(null)
  const [booking, setBooking] = useState<Patient | null>(null)
  const resources = useCalendarResources(!!booking)

  return (
    <ActionsContext.Provider
      value={{ ask, respond, busy, takePayment: setPaying, book: setBooking }}
    >
      {children}
      {paying ? (
        <PaymentDialog
          open
          onOpenChange={(o) => !o && setPaying(null)}
          patientId={paying.id}
          patientName={patientName(paying)}
        />
      ) : null}
      {booking && resources ? (
        <AppointmentDialog
          open
          onOpenChange={(o) => !o && setBooking(null)}
          draft={{ ...nextStart(resources.slotMinutes), patient: booking }}
          resources={resources}
        />
      ) : null}
    </ActionsContext.Provider>
  )
}

const whatsapp = (e164: string) => `https://wa.me/${e164.replace(/\D/g, "")}`

/** "⋯" menu on a patient row: call, WhatsApp, take payment, book, open card. */
export function RowActions({
  patient,
  phone,
  children,
}: {
  patient: Omit<Patient, "phoneE164">
  phone?: string | null
  /** Extra items shown first (e.g. appointment status). */
  children?: React.ReactNode
}) {
  const { takePayment, book } = useChatActions()
  const canCollect = useCan("finance.collect")
  const canBook = useCan("appointments.write")
  const full = { ...patient, phoneE164: phone ?? null }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="size-7 shrink-0"
          aria-label={`${patientName(patient)} için işlemler`}
        >
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {children ? (
          <>
            {children}
            <DropdownMenuSeparator />
          </>
        ) : null}
        {phone ? (
          <>
            <DropdownMenuItem asChild>
              <a href={`tel:${phone}`}>
                <Phone /> Ara
              </a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={whatsapp(phone)} target="_blank" rel="noreferrer">
                <MessageCircle /> WhatsApp
              </a>
            </DropdownMenuItem>
          </>
        ) : null}
        {canCollect ? (
          <DropdownMenuItem onSelect={() => takePayment(full)}>
            <Wallet /> Tahsilat al
          </DropdownMenuItem>
        ) : null}
        {canBook ? (
          <DropdownMenuItem onSelect={() => book(full)}>
            <CalendarPlus /> Randevu ver
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem asChild>
          <Link href={`/patients/${patient.id}`}>
            <ExternalLink /> Hasta kartı
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** The same actions as buttons, for a single-patient card. */
export function PatientButtons({ patient }: { patient: Patient }) {
  const { takePayment, book } = useChatActions()
  const canCollect = useCan("finance.collect")
  const canBook = useCan("appointments.write")
  return (
    <div className="flex flex-wrap gap-1.5">
      {patient.phoneE164 ? (
        <>
          <Button asChild size="sm" variant="outline" className="h-7">
            <a href={`tel:${patient.phoneE164}`}>
              <Phone /> Ara
            </a>
          </Button>
          <Button asChild size="sm" variant="outline" className="h-7">
            <a href={whatsapp(patient.phoneE164)} target="_blank" rel="noreferrer">
              <MessageCircle /> WhatsApp
            </a>
          </Button>
        </>
      ) : null}
      {canCollect ? (
        <Button size="sm" variant="outline" className="h-7" onClick={() => takePayment(patient)}>
          <Wallet /> Tahsilat al
        </Button>
      ) : null}
      {canBook ? (
        <Button size="sm" variant="outline" className="h-7" onClick={() => book(patient)}>
          <CalendarPlus /> Randevu ver
        </Button>
      ) : null}
    </div>
  )
}
