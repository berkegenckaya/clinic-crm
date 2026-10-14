import { CalendarDays, ShieldCheck, Users } from "lucide-react"
import { Brand } from "@/components/brand"

const highlights = [
  { icon: CalendarDays, text: "Randevu, tedavi planı ve tahsilat tek ekranda" },
  { icon: Users, text: "Hekim, asistan ve muhasebe için ayrı yetkiler" },
  { icon: ShieldCheck, text: "KVKK uyumlu: şifreli veri, iki adımlı doğrulama, işlem kaydı" },
]

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden overflow-hidden bg-sidebar p-10 text-sidebar-foreground lg:flex lg:flex-col">
        <div
          aria-hidden
          className="pointer-events-none absolute -top-40 -right-40 size-[28rem] rounded-full bg-sidebar-primary/20 blur-3xl"
        />
        <Brand subtitle="Diş kliniği yönetimi" />
        <div className="relative mt-auto grid max-w-md gap-8">
          <p className="text-3xl leading-tight font-semibold tracking-tight">
            Kliniğinizi yönetmenin sade ve güvenli yolu.
          </p>
          <ul className="grid gap-4">
            {highlights.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3 text-sm text-sidebar-foreground/80">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-sidebar-accent text-sidebar-primary">
                  <Icon className="size-4" />
                </span>
                <span className="pt-1.5">{text}</span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
      <main className="flex flex-col p-6 sm:p-10">
        <div className="lg:hidden">
          <Brand />
        </div>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </main>
    </div>
  )
}
