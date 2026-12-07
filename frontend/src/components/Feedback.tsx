import { Component, useEffect, useState, type ReactNode } from 'react'
import type { ToastKind } from '../prefs'

/** Toast notifications raised with toast() from prefs.ts. */
export function Toaster() {
  const [items, setItems] = useState<{ id: number; text: string; kind: ToastKind }[]>([])
  useEffect(() => {
    const on = (e: Event) => {
      const { text, kind } = (e as CustomEvent).detail
      const id = Date.now() + Math.random()
      setItems((x) => [...x.slice(-3), { id, text, kind }])
      setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), kind === 'bad' ? 8000 : 4000)
    }
    window.addEventListener('insight:toast', on)
    return () => window.removeEventListener('insight:toast', on)
  }, [])
  return (
    <div className="toasts" role="status" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className="toast"><span className={`dot ${t.kind}`} />{t.text}
          <button className="ghost" aria-label="Dismiss" onClick={() => setItems((x) => x.filter((y) => y.id !== t.id))}>✕</button></div>
      ))}
    </div>
  )
}

/** Offline, slow-server and new-version notices. */
export function StatusBanners() {
  const [online, setOnline] = useState(navigator.onLine)
  const [slow, setSlow] = useState(false)
  const [newer, setNewer] = useState<string | null>(null)
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false)
    const s = () => setSlow(true), f = () => setSlow(false)
    window.addEventListener('online', on); window.addEventListener('offline', off)
    window.addEventListener('insight:slow', s); window.addEventListener('insight:fast', f)
    // look for a newer deployed version now and then
    const check = () => fetch('/version.json', { cache: 'no-store' }).then((r) => r.json()).then((h) => {
      if (h.build && h.build !== __BUILD_ID__ && !import.meta.env.DEV) setNewer(h.version)
    }).catch(() => {})
    const t = setInterval(check, 5 * 60 * 1000)
    const vis = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', vis)
    check()
    return () => {
      window.removeEventListener('online', on); window.removeEventListener('offline', off)
      window.removeEventListener('insight:slow', s); window.removeEventListener('insight:fast', f)
      document.removeEventListener('visibilitychange', vis); clearInterval(t)
    }
  }, [])
  return (
    <>
      {!online && <div className="banner warn">You are offline. Figures shown may be out of date; changes will not be saved until you reconnect.</div>}
      {online && slow && <div className="banner"><span className="spinner" />The server is waking up or busy. This can take up to a minute after a quiet period…</div>}
      {newer && <div className="banner">A new version of MPL Port Insights ({newer}) is available.<span className="spacer" />
        <button className="primary" onClick={() => location.reload()}>Reload</button></div>}
    </>
  )
}

/** Shows a friendly screen instead of a blank page if something breaks. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }
  static getDerivedStateFromError(error: Error) { return { error } }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="login"><div className="login-card">
        <img src="/favicon.svg" alt="" width={44} height={44} />
        <h1>Something went wrong</h1>
        <p className="muted small">The page hit an unexpected error. Your data is safe in the database.</p>
        <code style={{ whiteSpace: 'pre-wrap' }}>{this.state.error.message}</code>
        <button className="primary" onClick={() => location.reload()}>Reload the app</button>
      </div></div>
    )
  }
}
