"use client"

import { Printer, X } from "lucide-react"
import { useEffect } from "react"
import { Button } from "@/components/ui/button"

/**
 * Chrome for print pages: a screen-only toolbar and an A4 sheet. The page is
 * always light (the dark class is removed while it is open) and keeps chart
 * colours when printed.
 */
export function PrintShell({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const root = document.documentElement
    const wasDark = root.classList.contains("dark")
    const scheme = root.style.colorScheme
    root.classList.remove("dark")
    root.style.colorScheme = "light"
    return () => {
      root.classList.toggle("dark", wasDark)
      root.style.colorScheme = scheme
    }
  }, [])

  return (
    <div className="min-h-svh bg-muted print:bg-background">
      <style>{`
        @page { size: A4; margin: 12mm; }
        @media print { html, body { background: white !important; } }
        .print-sheet * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      `}</style>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-background/95 px-4 py-2 backdrop-blur print:hidden">
        <p className="text-sm text-muted-foreground">
          Yazdır penceresinde hedef olarak “PDF olarak kaydet”i seçebilirsiniz.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => window.close()}>
            <X /> Kapat
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            <Printer /> Yazdır / PDF
          </Button>
        </div>
      </div>
      <main className="print-sheet mx-auto my-6 w-full max-w-[210mm] bg-background p-[12mm] text-[13px] leading-relaxed text-foreground shadow-sm print:m-0 print:max-w-none print:p-0 print:shadow-none">
        {children}
      </main>
    </div>
  )
}
