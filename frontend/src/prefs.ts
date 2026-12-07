import { useEffect, useState } from 'react'
import { setNumberStyle } from './format'

export type Mode = 'system' | 'light' | 'dark'
export type Accent = 'ocean' | 'lagoon' | 'coral' | 'slate'
export interface Prefs {
  mode: Mode; accent: Accent; density: 'comfortable' | 'compact'; numbers: 'compact' | 'full'
  startPage: string; period: 'day' | 'week' | 'month' | 'quarter' | 'year'; motion: boolean
}
export const DEFAULT_PREFS: Prefs = {
  mode: 'system', accent: 'ocean', density: 'comfortable', numbers: 'compact', startPage: 'Port operations', period: 'month', motion: true,
}
export const ACCENTS: { id: Accent; name: string; light: string; dark: string }[] = [
  { id: 'ocean', name: 'Ocean blue', light: '#1757ac', dark: '#519ced' },
  { id: 'lagoon', name: 'Lagoon teal', light: '#00756a', dark: '#2bb3a3' },
  { id: 'coral', name: 'Coral', light: '#b9421f', dark: '#f0875f' },
  { id: 'slate', name: 'Harbour slate', light: '#3d4f6b', dark: '#9fb1cc' },
]

const KEY = 'insight:prefs'
export function loadPrefs(): Prefs {
  try {
    const old = localStorage.getItem('insight:theme')  // from before preferences existed
    return { ...DEFAULT_PREFS, ...(old ? { mode: old as Mode } : {}), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }
  } catch { return DEFAULT_PREFS }
}

const dark = () => matchMedia('(prefers-color-scheme: dark)').matches
export function resolvedMode(p: Prefs): 'light' | 'dark' { return p.mode === 'system' ? (dark() ? 'dark' : 'light') : p.mode }

/** Apply preferences to the page (theme attributes, number style). */
export function applyPrefs(p: Prefs) {
  const el = document.documentElement
  el.dataset.theme = resolvedMode(p)
  el.dataset.accent = p.accent
  el.dataset.density = p.density
  el.dataset.motion = p.motion ? 'on' : 'off'
  setNumberStyle(p.numbers)
  const a = ACCENTS.find((x) => x.id === p.accent) ?? ACCENTS[0]
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolvedMode(p) === 'dark' ? '#1b1b1b' : a.light)
}

export function usePrefs() {
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs)
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(prefs))
    localStorage.removeItem('insight:theme')
    applyPrefs(prefs)
    if (prefs.mode !== 'system') return
    const mq = matchMedia('(prefers-color-scheme: dark)')
    const on = () => applyPrefs(prefs)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [prefs])
  return [prefs, (patch: Partial<Prefs>) => setPrefs((p) => ({ ...p, ...patch }))] as const
}

/** Small app-wide notifications. */
export type ToastKind = 'good' | 'bad' | 'info'
export function toast(text: string, kind: ToastKind = 'good') {
  window.dispatchEvent(new CustomEvent('insight:toast', { detail: { text, kind } }))
}

export function ago(seconds: number): string {
  const s = Date.now() / 1000 - seconds
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} days ago`
  return new Date(seconds * 1000).toLocaleDateString()
}
