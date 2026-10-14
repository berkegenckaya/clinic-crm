import type { Metadata } from "next"
import { JetBrains_Mono, Lora, Plus_Jakarta_Sans } from "next/font/google"
import { Providers } from "@/components/providers"
import { THEME_SCRIPT } from "@/lib/theme-script"
import "./globals.css"

// latin-ext carries Turkish letters (ş ğ ı İ ç ö ü); with "latin" only they
// would fall back to another font.
const fontSans = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-sans" })
const fontSerif = Lora({ subsets: ["latin", "latin-ext"], variable: "--font-serif" })
const fontMono = JetBrains_Mono({ subsets: ["latin", "latin-ext"], variable: "--font-mono" })

export const metadata: Metadata = {
  title: { default: "Clinic CRM", template: "%s · Clinic CRM" },
  description: "Diş kliniği yönetim sistemi",
  robots: { index: false, follow: false },
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="tr" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body
        className={`${fontSans.variable} ${fontSerif.variable} ${fontMono.variable} font-sans antialiased`}
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
