// Everything the owner fills in before publishing (docs/ACIK_SORULAR.md).
// NEXT_PUBLIC_* values are baked in at build time.

export const SITE = {
  name: "Clinic CRM",
  vetName: process.env.NEXT_PUBLIC_VET_BRAND_NAME || "Clinic CRM Vet",
  /** International format without "+", e.g. 905321234567; empty = no WhatsApp button. */
  whatsapp: process.env.NEXT_PUBLIC_WHATSAPP ?? "",
  email: process.env.NEXT_PUBLIC_CONTACT_EMAIL ?? "",
  /** The live demo (sign-in with the demo account); empty = button hidden. */
  demoUrl: process.env.NEXT_PUBLIC_DEMO_URL ?? "",
  /** Showcase builds of the panel (K-047), one host per vertical; "" = poster only. */
  showcase: {
    dental: process.env.NEXT_PUBLIC_SHOWCASE_URL ?? "http://localhost:3200",
    vet: process.env.NEXT_PUBLIC_SHOWCASE_VET_URL ?? "http://vet.localhost:3200",
  },
}

/** "Teklif alın" / "Demo isteyin": WhatsApp when set, else e-mail, else the packages. */
export function contactHref(text: string) {
  if (SITE.whatsapp) return `https://wa.me/${SITE.whatsapp}?text=${encodeURIComponent(text)}`
  if (SITE.email) return `mailto:${SITE.email}?subject=${encodeURIComponent(text)}`
  return "#paketler"
}
