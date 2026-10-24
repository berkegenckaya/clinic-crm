import { describe, expect, it } from "vitest"
import { messageLink, reminderRule, reminderState, renderMessage } from "./messaging.js"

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

describe("reminderState", () => {
  const rule = reminderRule({})
  const now = Date.parse("2026-10-23T12:00:00Z")
  const daysAgo = (n: number) => new Date(now - n * 86_400_000).toISOString()

  it("follows a row from first reminder to no answer", () => {
    expect(rule).toEqual({ repeatDays: 7, maxCount: 2 })
    expect(reminderState({ count: 0, lastAt: null }, rule, now)).toBe("pending")
    expect(reminderState({ count: 1, lastAt: daysAgo(6) }, rule, now)).toBe("reminded")
    expect(reminderState({ count: 1, lastAt: daysAgo(7) }, rule, now)).toBe("remind_again")
    expect(reminderState({ count: 2, lastAt: daysAgo(3) }, rule, now)).toBe("reminded")
    expect(reminderState({ count: 2, lastAt: daysAgo(8) }, rule, now)).toBe("gave_up")
  })

  it("puts a booked appointment first and reads the clinic's rule", () => {
    expect(reminderState({ count: 2, lastAt: daysAgo(30), scheduled: true }, rule, now)).toBe(
      "scheduled",
    )
    const strict = reminderRule({ reminderRepeatDays: 3, reminderMaxCount: 3 })
    expect(reminderState({ count: 2, lastAt: daysAgo(3) }, strict, now)).toBe("remind_again")
  })
})
