import type { Metadata } from "next"
import { JetBrains_Mono, Lora, Plus_Jakarta_Sans } from "next/font/google"
import { notFound } from "next/navigation"
import { vertical as verticalParam } from "next/root-params"
import { CLINIC_VERTICALS } from "@clinic/contracts"
import { Providers } from "@/components/providers"
import { THEME_SCRIPT } from "@/lib/theme-script"
import { BRANDS, type ClinicVertical } from "@/lib/vertical"
import "../globals.css"

// latin-ext carries Turkish letters (ş ğ ı İ ç ö ü); with "latin" only they
// would fall back to another font.
const fontSans = Plus_Jakarta_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-sans" })
const fontSerif = Lora({ subsets: ["latin", "latin-ext"], variable: "--font-serif" })
const fontMono = JetBrains_Mono({ subsets: ["latin", "latin-ext"], variable: "--font-mono" })

// The proxy rewrites every page to /<vertical>/… by host (K-044), so both
// brands are prerendered instead of reading the host header on each request.
export function generateStaticParams() {
  return CLINIC_VERTICALS.map((vertical) => ({ vertical }))
}

async function hostVertical(): Promise<ClinicVertical> {
  const value = await verticalParam()
  return CLINIC_VERTICALS.find((v) => v === value) ?? notFound()
}

export async function generateMetadata(): Promise<Metadata> {
  const brand = BRANDS[await hostVertical()]
  return {
    title: { default: brand.name, template: `%s · ${brand.name}` },
    description: brand.description,
    robots: { index: false, follow: false },
  }
}

export default async function RootLayout({ children }: LayoutProps<"/[vertical]">) {
  const vertical = await hostVertical()
  return (
    // data-vertical is set on the server, so the brand colours never flash (K-044).
    <html lang="tr" data-vertical={vertical} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body
        className={`${fontSans.variable} ${fontSerif.variable} ${fontMono.variable} font-sans antialiased`}
      >
        <Providers vertical={vertical}>{children}</Providers>
      </body>
    </html>
  )
}
