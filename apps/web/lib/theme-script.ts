// Server-safe (no "use client"): imported by the root layout.
export const STORAGE_KEY = "theme"
export const CHANGE_EVENT = "theme-change"

/**
 * Runs in <head> before first paint (see app/[vertical]/layout.tsx), so the page never
 * flashes the wrong theme. Must stay in sync with applyTheme() in theme.ts.
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${STORAGE_KEY}")||"system";var d=t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);var e=document.documentElement;e.classList.toggle("dark",d);e.style.colorScheme=d?"dark":"light"}catch(_){}})()`
