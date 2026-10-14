"use client"

import { useCallback, useSyncExternalStore } from "react"
import { CHANGE_EVENT, STORAGE_KEY } from "./theme-script"

export type ThemePreference = "light" | "dark" | "system"

const systemDark = () => window.matchMedia("(prefers-color-scheme: dark)").matches

function readPreference(): ThemePreference {
  try {
    const v = localStorage.getItem(STORAGE_KEY)
    return v === "light" || v === "dark" ? v : "system"
  } catch {
    return "system"
  }
}

function applyTheme(pref: ThemePreference) {
  const dark = pref === "dark" || (pref === "system" && systemDark())
  const root = document.documentElement
  root.classList.toggle("dark", dark)
  root.style.colorScheme = dark ? "dark" : "light"
}

function subscribe(onChange: () => void) {
  const media = window.matchMedia("(prefers-color-scheme: dark)")
  const onSystem = () => {
    if (readPreference() === "system") applyTheme("system")
    onChange()
  }
  window.addEventListener(CHANGE_EVENT, onChange)
  window.addEventListener("storage", onChange)
  media.addEventListener("change", onSystem)
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange)
    window.removeEventListener("storage", onChange)
    media.removeEventListener("change", onSystem)
  }
}

/** Current preference and the theme actually shown (system resolved). */
export function useTheme() {
  const preference = useSyncExternalStore(subscribe, readPreference, () => "system" as const)
  const resolved = useSyncExternalStore(
    subscribe,
    () => (document.documentElement.classList.contains("dark") ? "dark" : "light"),
    () => "light" as const,
  )
  const setTheme = useCallback((pref: ThemePreference) => {
    try {
      localStorage.setItem(STORAGE_KEY, pref)
    } catch {
      // Private mode: the choice applies to this tab only.
    }
    applyTheme(pref)
    window.dispatchEvent(new Event(CHANGE_EVENT))
  }, [])
  return { preference, resolved, setTheme }
}
