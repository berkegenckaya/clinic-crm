#!/usr/bin/env node
// Creates the shared demo account in the local database (README / TEST_SENARYOLARI).
// The API must be running (pnpm dev). Two-factor is NOT set up here: the first
// login asks for it, so every tester enrols their own authenticator app.
const API = process.env.API_URL ?? "http://localhost:4000/api/v1"
const account = {
  clinicName: "Demo Klinik",
  fullName: "Dr. Demo",
  email: "demo@klinik.test",
  password: "DemoKlinik2026!",
}

let res
try {
  res = await fetch(`${API}/auth/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(account),
  })
} catch {
  console.error(`API'ye ulaşılamadı (${API}). Önce başka bir terminalde "pnpm dev" çalıştırın.`)
  process.exit(1)
}

if (res.status === 201) {
  console.log("Demo hesabı oluşturuldu.")
} else if (res.status === 409) {
  console.log("Demo hesabı zaten var, dokunulmadı.")
} else {
  console.error(`Hesap oluşturulamadı (HTTP ${res.status}): ${await res.text()}`)
  process.exit(1)
}
console.log(`\n  E-posta: ${account.email}\n  Şifre:   ${account.password}\n`)
console.log(
  process.env.DEMO_MODE === "true"
    ? "Demo sunucusu: iki adımlı doğrulama istenmez."
    : "İlk girişte iki adımlı doğrulama kurulumu istenir: QR kodu kendi doğrulayıcı uygulamanızla okutun.",
)
