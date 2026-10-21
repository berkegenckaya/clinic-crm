import type { Metadata } from "next"
import { Plus_Jakarta_Sans } from "next/font/google"
import { THEME_SCRIPT } from "@/components/theme"
import { SITE } from "@/site.config"
import "./globals.css"

// latin-ext carries Turkish letters (ş ğ ı İ ç ö ü).
const fontSans = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-sans" })

export const metadata: Metadata = {
  title: `${SITE.name} · Diş ve veteriner klinikleri için yönetim sistemi`,
  description:
    "Randevu, hasta kartı, tedavi planı, tahsilat, stok ve hatırlatmalar tek ekranda; yapay zekâ asistanıyla.",
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className={`${fontSans.variable} font-sans antialiased`}>{children}</body>
    </html>
  )
}
