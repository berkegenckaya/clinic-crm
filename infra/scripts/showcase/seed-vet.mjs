#!/usr/bin/env node
// Fills the vet showcase clinic with FAKE data through the API (K-047):
// owners and animals, vaccinations, services, appointments, payments,
// expenses and stock. Run after vet-team.sql (see seed.sh).
import { login, rng } from "./client.mjs"

const [email = "vitrin-vet@klinik.test", password = "VitrinVet2026!x"] = process.argv.slice(2)
const api = await login(email, password)
const r = rng(4242)

// RESUME=appointments continues a run that stopped there (local re-runs only).
const resume = process.env.RESUME
if (!resume && (await api.get("/patients?limit=1")).items.length) {
  console.log("Klinikte zaten hasta var; veri eklenmedi.")
  process.exit(0)
}

const DAY = 86_400_000
const now = Date.now()
const isoDay = (t) => new Date(t).toISOString().slice(0, 10)
/** Istanbul wall-clock time on day offset `d` (UTC+3, no DST). */
const at = (d, hh, mm = 0) => {
  const day = new Date(now + d * DAY).toISOString().slice(0, 10)
  return new Date(`${day}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00+03:00`)
}

// Prices (TL) ---------------------------------------------------------------------
const PRICES = {
  Muayene: 900,
  "Kontrol muayenesi": 450,
  "Acil muayene": 1800,
  "Karma aşı (köpek)": 1400,
  "Karma aşı (kedi)": 1300,
  "Kuduz aşısı": 750,
  "Bronşin aşısı": 900,
  "Lösemi aşısı (FeLV)": 1200,
  "İç parazit uygulaması": 450,
  "Dış parazit uygulaması": 650,
  "Mikroçip uygulaması": 600,
  "Kan tahlili (hemogram)": 1100,
  "Biyokimya paneli": 1900,
  Röntgen: 1500,
  Ultrason: 1700,
  Kısırlaştırma: 6500,
  "Diş taşı temizliği": 3500,
  "Tırnak kesimi": 250,
  "Serum tedavisi": 1200,
  Yatış: 2000,
}
const catalog = await api.get("/treatment-catalog")
if (!resume)
  for (const item of catalog) {
    const tl = PRICES[item.name] ?? (item.price === null ? 800 + r.int(0, 12) * 100 : null)
    if (tl) await api.patch(`/treatment-catalog/${item.id}`, { price: tl * 100 })
  }
const priced = await api.get("/treatment-catalog")
const byName = Object.fromEntries(priced.map((i) => [i.name, i]))
const pickService = () =>
  r.pick(
    [
      "Muayene",
      "Muayene",
      "Kontrol muayenesi",
      "İç parazit uygulaması",
      "Dış parazit uygulaması",
      "Kan tahlili (hemogram)",
      "Biyokimya paneli",
      "Röntgen",
      "Ultrason",
      "Tırnak kesimi",
      "Serum tedavisi",
    ].filter((n) => byName[n]),
  )

// Units and team ----------------------------------------------------------------------
const [branch] = await api.get("/branches")
if (!resume)
  for (const name of ["Muayene 1", "Muayene 2", "Ameliyathane"])
    await api.post("/units", { branchId: branch.id, name })
const units = await api.get("/units")
const members = await api.get("/members")
const doctors = members.filter((m) => m.role === "owner" || m.role === "doctor")

// Owners and animals --------------------------------------------------------------------
const OWNERS = [
  [
    "Ayşe",
    "Yılmaz",
    [
      ["Pamuk", "cat", "British Shorthair", "female", true, ["Isırır"]],
      ["Duman", "cat", "Tekir", "male", true],
    ],
  ],
  ["Mehmet", "Kaya", [["Karabaş", "dog", "Kangal", "male", false]]],
  [
    "Zeynep",
    "Demir",
    [
      ["Fıstık", "dog", "Golden Retriever", "female", true],
      ["Limon", "bird", "Muhabbet kuşu", "male", false],
    ],
  ],
  ["Can", "Şahin", [["Tarçın", "cat", "Scottish Fold", "female", true]]],
  ["Elif", "Çelik", [["Max", "dog", "Labrador", "male", true, ["Penisilin alerjisi"]]]],
  [
    "Burak",
    "Öztürk",
    [
      ["Zeytin", "cat", "Van kedisi", "female", false],
      ["Boncuk", "rabbit", "Hollanda lop", "female", false],
    ],
  ],
  ["Selin", "Aydın", [["Leo", "dog", "Pomeranian", "male", true]]],
  ["Emre", "Arslan", [["Mia", "cat", "Ankara kedisi", "female", true]]],
  ["Deniz", "Koç", [["Rocky", "dog", "Alman çoban köpeği", "male", false, ["Ağızlık takılmalı"]]]],
  [
    "Merve",
    "Kurt",
    [
      ["Bal", "dog", "Maltese", "female", true],
      ["Şeker", "cat", "Tekir", "female", true],
    ],
  ],
  ["Onur", "Polat", [["Paşa", "dog", "Beagle", "male", true]]],
  [
    "Gizem",
    "Aksoy",
    [
      ["Kiraz", "cat", "Sfenks", "female", true],
      ["Pıtırcık", "rodent", "Hamster", "male", false],
    ],
  ],
  [
    "Patiler Sokak Hayvanları Derneği",
    null,
    [
      ["Sarı", "dog", "Melez", "male", true],
      ["Benekli", "cat", "Melez", "female", true],
    ],
  ],
  ["Kerem", "Tekin", [["Kaplan", "reptile", "Kaplumbağa", "male", false]]],
  ["Cansu", "Bulut", [["Oscar", "cat", "Persian", "male", true]]],
  ["Murat", "Güneş", [["Toprak", "dog", "Husky", "male", false]]],
]
const animals = resume
  ? (await api.get("/patients?limit=100")).items.map((p) => ({ ...p, species: p.animal.species }))
  : []
if (!resume)
  for (const [first, last, pets] of OWNERS) {
    let clientId
    for (const [name, species, breed, gender, neutered, alerts = []] of pets) {
      const age = r.int(1, 11)
      const body = {
        name,
        species,
        breed,
        gender,
        neutered,
        alerts,
        birthDate: isoDay(now - age * 365 * DAY - r.int(0, 300) * DAY),
        ...(species === "dog" || species === "cat"
          ? { microchipNo: `900${String(r.int(1e11, 9e11))}` }
          : {}),
      }
      const phone = `05${r.int(30, 55)} ${r.int(100, 999)} ${r.int(10, 99)} ${r.int(10, 99)}`
      const a = await api.post(
        "/animals",
        clientId
          ? { ...body, clientId }
          : {
              ...body,
              client: last
                ? { firstName: first, lastName: last, phone, kvkkConsent: true }
                : { kind: "organization", firstName: first, phone, kvkkConsent: true },
            },
      )
      clientId ??= (await api.get(`/patients/${a.id}/animal`)).owner.id
      animals.push({ ...a, species })
    }
  }

// Vaccinations: a history for dogs and cats, some due soon or overdue ----------------------
const types = await api.get("/vaccine-types")
if (!resume)
  for (const a of animals.filter((x) => x.species === "dog" || x.species === "cat")) {
    for (const t of types.filter((x) => x.species.includes(a.species))) {
      if (!r.chance(t.seriesDoses > 1 ? 0.9 : 0.75)) continue
      // Last dose from two weeks to one booster interval (+1 month) ago: most
      // reminders are coming up, a few are a little overdue.
      const last = r.int(14, (t.boosterDays ?? 365) + 30)
      // A series started long ago was finished; a recent one may still be running.
      const doses = t.seriesDoses === 1 || last > 60 ? t.seriesDoses : r.int(1, t.seriesDoses)
      for (let d = 1; d <= doses; d++) {
        const daysAgo = last + (doses - d) * (t.seriesIntervalDays ?? 0)
        await api.post(`/patients/${a.id}/vaccinations`, {
          vaccineTypeId: t.id,
          givenOn: isoDay(now - daysAgo * DAY),
          ...(t.seriesDoses > 1 ? { dose: d } : {}),
          doctorId: r.pick(doctors).id,
          lotNo: `L${r.int(10000, 99999)}`,
        })
      }
    }
  }

// Services (dated later in SQL) and payments --------------------------------------------------
if (!resume)
  for (const a of animals) {
    const n = r.int(1, 4)
    for (let i = 0; i < n; i++)
      await api.post(`/patients/${a.id}/services`, {
        catalogId: byName[pickService()].id,
        doctorId: r.pick(doctors).id,
      })
  }
if (!resume)
  for (const a of animals) {
    const { summary } = await api.get(`/patients/${a.id}/account`)
    if (summary.balance <= 0) continue
    const share = r.chance(0.25) ? 0 : r.chance(0.6) ? 1 : 0.5
    const amount = Math.round((summary.balance * share) / 1000) * 1000
    if (amount > 0)
      await api.post(`/patients/${a.id}/payments`, {
        method: r.pick(["card", "card", "cash", "transfer"]),
        amount,
        paidAt: new Date(now - r.int(0, 40) * DAY - r.int(1, 8) * 3_600_000).toISOString(),
      })
  }

// Appointments: last 3 weeks + next 2 weeks ---------------------------------------------------
if (resume) {
  for (let d = -21; d <= 14; d += 7) {
    const list = await api.get(
      `/appointments?from=${at(d - 1, 0).toISOString()}&to=${at(d + 6, 23).toISOString()}`,
    )
    for (const a of list) await api.delete(`/appointments/${a.id}`)
  }
}
// One doctor per room, so nobody is double-booked.
const doctorFor = (unit, i) => doctors[i % doctors.length]
const TITLES = [
  "Muayene",
  "Aşı",
  "Kontrol",
  "Kan tahlili",
  "Kısırlaştırma",
  "Parazit uygulaması",
  "Pansuman",
  "Ultrason",
]
for (let d = -21; d <= 14; d++) {
  const dow = new Date(now + d * DAY).getUTCDay()
  if (dow === 0) continue
  for (const [ui, unit] of units.entries()) {
    const doctor = doctorFor(unit, ui)
    const fill = d < 0 ? 0.55 : d <= 7 ? 0.45 : 0.2
    let h = dow === 6 ? 10 : 9
    let m = 0
    const close = dow === 6 ? 17 : 20
    while (h * 60 + m < close * 60 - 30) {
      const dur = r.pick([20, 30, 30, 45, 60])
      if (h === 13) {
        h = 14
        m = 0
        continue
      }
      if (r.chance(fill) && (unit.name !== "Ameliyathane" || r.chance(0.3))) {
        const a = r.pick(animals)
        const startsAt = at(d, h, m)
        const endsAt = new Date(startsAt.getTime() + dur * 60_000)
        const appt = await api.post("/appointments", {
          patientId: a.id,
          unitId: unit.id,
          doctorId: doctor.id,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          title: unit.name === "Ameliyathane" ? "Kısırlaştırma" : r.pick(TITLES),
          force: true,
        })
        const x = r.next()
        const status =
          endsAt.getTime() <= now
            ? x < 0.86
              ? "completed"
              : x < 0.93
                ? "no_show"
                : "cancelled"
            : x < 0.95
              ? null
              : "cancelled"
        if (status) await api.patch(`/appointments/${appt.id}`, { status, version: appt.version })
      }
      m += dur
      h += Math.floor(m / 60)
      m %= 60
    }
  }
}

// Expenses and stock ----------------------------------------------------------------------
const EXPENSES = [
  ["rent", "Kira", 4_500_000],
  ["salary", "Personel maaşları", 12_000_000],
  ["supplies", "Aşı ve ilaç alımı", 2_850_000],
  ["utilities", "Elektrik + su", 420_000],
  ["lab", "Dış laboratuvar – patoloji", 380_000],
  ["marketing", "Instagram reklamı", 250_000],
  ["supplies", "Mama ve sarf malzeme", 640_000],
  ["other", "Cihaz bakımı (ultrason)", 900_000],
]
for (const [i, [category, description, amount]] of EXPENSES.entries())
  await api.post("/expenses", {
    category,
    description,
    amount,
    method: category === "supplies" ? "card" : "transfer",
    spentOn: isoDay(now - (i * 4 + 1) * DAY),
  })
const STOCK = [
  ["Karma aşı (köpek)", "medicine", "doz", 10, 42_000, 24],
  ["Karma aşı (kedi)", "medicine", "doz", 10, 38_000, 7],
  ["Kuduz aşısı", "medicine", "doz", 15, 18_000, 31],
  ["İç parazit tableti", "medicine", "kutu", 5, 26_000, 12],
  ["Dış parazit damlası", "medicine", "adet", 10, 31_000, 6],
  ["Steril eldiven", "consumable", "kutu", 4, 14_000, 9],
  ["Enjektör 5 ml", "consumable", "adet", 100, 300, 260],
  ["Sütür (3-0)", "consumable", "adet", 20, 4_500, 14],
]
for (const [name, category, unit, minStock, unitCost, qty] of STOCK) {
  const item = await api.post("/inventory/items", { name, category, unit, minStock, unitCost })
  await api.post("/inventory/movements", {
    itemId: item.id,
    kind: "in",
    quantity: qty + 10,
    unitCost,
  })
  await api.post("/inventory/movements", {
    itemId: item.id,
    kind: "out",
    quantity: 10,
    note: "Aylık kullanım",
  })
}

console.log(`Vet vitrin verisi yüklendi: ${animals.length} hayvan, ${OWNERS.length} sahip.`)
