// Minimal API client for the showcase scripts (K-047): cookie jar + CSRF echo.
// Local dev only — the accounts log in without 2FA because the API runs with DEMO_MODE.
export const API = process.env.API_URL ?? "http://localhost:4000/api/v1"

export async function login(email, password) {
  const jar = {}
  async function call(method, path, body) {
    const res = await fetch(API + path, {
      method,
      headers: {
        cookie: Object.entries(jar)
          .map(([k, v]) => `${k}=${v}`)
          .join("; "),
        "x-csrf-token": jar.csrf ?? "",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    for (const c of res.headers.getSetCookie()) {
      const [kv] = c.split(";")
      const i = kv.indexOf("=")
      jar[kv.slice(0, i)] = kv.slice(i + 1)
    }
    const text = await res.text()
    // The API throttles bursts; wait it out instead of failing the whole run.
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 1000 * (Number(res.headers.get("retry-after")) || 5)))
      return call(method, path, body)
    }
    const data = text && res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null
    if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${text.slice(0, 300)}`)
    return data
  }
  await call("POST", "/auth/login", { email, password })
  return {
    get: (p) => call("GET", p),
    post: (p, b = {}) => call("POST", p, b),
    patch: (p, b) => call("PATCH", p, b),
    delete: (p) => call("DELETE", p),
  }
}

/** Deterministic PRNG (mulberry32) so a re-seed gives the same clinic. */
export function rng(seed) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
  }
}
