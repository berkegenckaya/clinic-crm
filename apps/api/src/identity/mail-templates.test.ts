import { describe, expect, it } from "vitest"
import { invitationMail, resetPasswordMail } from "./mail-templates.js"

describe("mail templates (K-040)", () => {
  it("puts the link in the text and escapes names in the HTML", () => {
    const m = invitationMail("a@b.test", "https://x.test/invite?token=abc", "<Diş & Ağız>")
    expect(m.kind).toBe("invitation")
    expect(m.text).toContain("https://x.test/invite?token=abc")
    expect(m.html).toContain("&lt;Diş &amp; Ağız&gt;")
    expect(m.html).not.toContain("<Diş")
  })

  it("reset mail has its own subject", () => {
    expect(resetPasswordMail("a@b.test", "https://x.test/r").subject).toBe("Şifre sıfırlama")
  })
})
