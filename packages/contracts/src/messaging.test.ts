import { describe, expect, it } from "vitest"
import { messageLink, renderMessage } from "./messaging.js"

describe("renderMessage", () => {
  it("fills known placeholders and drops unknown ones", () => {
    expect(
      renderMessage("Sayın {ad} {soyad}, {tarih} {yok} randevu. {klinik}", {
        ad: "Ayşe",
        soyad: "Yılmaz",
        tarih: "17 Ekim",
        klinik: "Gülüş",
      }),
    ).toBe("Sayın Ayşe Yılmaz, 17 Ekim randevu. Gülüş")
  })

  it("leaves no space before punctuation when a placeholder is empty", () => {
    // An organisation owner has no surname (K-046).
    expect(
      renderMessage("Sayın {ad} {soyad}, {hayvan} için.", { ad: "Barınak", hayvan: "Pamuk" }),
    ).toBe("Sayın Barınak, Pamuk için.")
  })
})

describe("messageLink", () => {
  it("builds wa.me and sms links with the text", () => {
    expect(messageLink("whatsapp", "+905321234567", "Merhaba Ayşe")).toBe(
      "https://wa.me/905321234567?text=Merhaba%20Ay%C5%9Fe",
    )
    expect(messageLink("sms", "+905321234567", "a&b")).toBe("sms:+905321234567?&body=a%26b")
  })
})
