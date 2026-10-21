import { ShieldCheck } from "lucide-react"
import { Brand } from "@/components/brand"

export default function AdminAuthLayout({ children }: LayoutProps<"/[vertical]/admin">) {
  return (
    <main className="flex min-h-svh flex-col bg-muted/40 p-6 sm:p-10">
      <div className="flex items-center justify-between gap-3">
        <Brand subtitle="Platform yönetimi" />
        <span className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground">
          <ShieldCheck className="size-3.5" /> Yalnız platform ekibi
        </span>
      </div>
      <div className="flex flex-1 items-center justify-center py-10">
        <div className="w-full max-w-sm rounded-xl border bg-card p-6 shadow-sm sm:p-8">
          {children}
        </div>
      </div>
    </main>
  )
}
