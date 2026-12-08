import { useEffect, useState } from 'react'
import type { Tab } from '../pages'
import { Icon } from './Icon'

const CARDS: { tab: Tab; icon: string; text: string; hue: string }[] = [
  { tab: 'Port operations', icon: 'ship', text: 'Calls, TEU, turnaround, unloading and loading, call patterns', hue: '#2f80ed' },
  { tab: 'Our ports', icon: 'anchor', text: 'Our port network from north to south: the main port, terminal, regional ports and harbours', hue: '#0ea5a4' },
  { tab: 'Traffic & throughput', icon: 'bars', text: 'Throughput by period, segment and port', hue: '#6366f1' },
  { tab: 'Traffic forecast', icon: 'trend', text: 'The next months forecast, with a range', hue: '#8b5cf6' },
  { tab: 'Performance targets', icon: 'target', text: 'Actuals against targets and last year', hue: '#ec4899' },
  { tab: 'Capacity scenarios', icon: 'sliders', text: 'What-if: growth, berths and productivity', hue: '#f59e0b' },
  { tab: 'Operational statistics', icon: 'stats', text: 'Trends, seasonality, outliers and drivers', hue: '#10b981' },
  { tab: 'Port data', icon: 'table', text: 'Tables, imports and cleaning', hue: '#64748b' },
  { tab: 'Ask Claude', icon: 'chat', text: 'Ask questions about the data in plain words', hue: '#d97706' },
  { tab: 'Snapshots & alerts', icon: 'bell', text: 'Saved figures and alerts when they move', hue: '#ef4444' },
]

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export function Home({ name, role, go, onLogout }: { name: string | null; role: string | null; go: (t: Tab) => void; onLogout: (() => void) | null }) {
  const first = name?.split(/\s+/)[0]
  return (
    <div className="home">
      <div className="home-glow" aria-hidden="true" />
      <header className="home-head">
        <div className="auth-logo"><img src="/favicon.svg" alt="" width={46} height={46} /></div>
        <h1>MPL Port Insights</h1>
        <p className="home-org">Maldives Ports Limited</p>
        <p className="home-hello">{greeting()}{first ? <>, <b>{first}</b></> : ''}</p>
      </header>
      <nav className="home-grid" aria-label="Sections">
        {CARDS.map((c, i) => (
          <button key={c.tab} className="home-card" style={{ ['--hue' as string]: c.hue, animationDelay: `${i * 40}ms` }} onClick={() => go(c.tab)}>
            <span className="home-icon"><Icon name={c.icon} size={30} /></span>
            <b>{c.tab}</b>
            <span className="home-text">{c.text}</span>
            <span className="home-go"><Icon name="arrow" size={16} /></span>
          </button>))}
      </nav>
      <p className="home-hint">Choose a section to start · press 1–9 to jump</p>
      <footer className="home-bar">
        <span className="home-user"><span className="home-avatar">{(first ?? role ?? 'G')[0].toUpperCase()}</span>
          <span><b>{name ?? role ?? 'Guest'}</b>{name && role && <small>{role}</small>}</span></span>
        <span className="spacer" />
        <button onClick={() => go('Help')} aria-label="Help"><Icon name="help" /><span>Help</span></button>
        <button onClick={() => go('Settings')} aria-label="Settings"><Icon name="gear" /><span>Settings</span></button>
        {onLogout && <button onClick={onLogout} aria-label="Sign out"><Icon name="logout" /><span>Sign out</span></button>}
      </footer>
    </div>
  )
}

const FEATURES = [
  { icon: 'ship', hue: '#2f80ed', title: 'Port operations', text: 'Calls, TEU, time in port, unloading and loading, and vessel call patterns, container and conventional vessels apart.' },
  { icon: 'anchor', hue: '#10b981', title: 'Our ports', text: 'The main port, Hulhumalé Terminal, regional ports and harbours, and how cargo moves between them.' },
  { icon: 'bars', hue: '#f59e0b', title: 'Container traffic', text: 'TEU by size (20ft, 40ft, 45ft), by vessel agent and by month, with trends.' },
  { icon: 'trend', hue: '#8b5cf6', title: 'Forecasts and targets', text: 'Forecasts with a range, performance against targets and capacity what-ifs.' },
]

export type WelcomeChip = { icon: string; text: string; hue: string }

/** Shown once a session when a section is first opened; "Don't show again" keeps it closed. */
export function Welcome({ chips, onClose }: { chips: WelcomeChip[]; onClose: (forever: boolean) => void }) {
  const [never, setNever] = useState(false)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(never) }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [never, onClose])
  return (
    <div className="modal-bg welcome-bg" onClick={(e) => e.target === e.currentTarget && onClose(never)}>
      <div className="welcome" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
        <button className="ghost welcome-x" aria-label="Close" onClick={() => onClose(never)}>×</button>
        <h2 id="welcome-title">Welcome to MPL Port Insights</h2>
        <p className="welcome-lead">Port operations statistics for Maldives Ports Limited, from the voyage records in one place.</p>
        <div className="welcome-grid">
          {FEATURES.map((f) => (
            <div key={f.title} className="welcome-card" style={{ ['--hue' as string]: f.hue }}>
              <span className="welcome-icon"><Icon name={f.icon} size={22} /></span>
              <div><b>{f.title}</b><p>{f.text}</p></div>
            </div>))}
        </div>
        {chips.length > 0 && <>
          <h3>Latest figures</h3>
          <div className="welcome-chips">{chips.map((c) => (
            <span key={c.text} style={{ ['--hue' as string]: c.hue }}><Icon name={c.icon} size={15} />{c.text}</span>))}</div>
        </>}
        <div className="welcome-quick">
          <b><Icon name="help" size={18} />Quick start</b>
          <p>Use the menu on the left. Port operations has tabs for unloading and loading, turnaround, container sizes and call patterns.
            Filters and the period (month, quarter, year) apply to every chart. Press <kbd>?</kbd> for keyboard shortcuts.</p>
        </div>
        <footer className="welcome-foot">
          <label className="small"><input type="checkbox" checked={never} onChange={(e) => setNever(e.target.checked)} /> Don't show this again</label>
          <button className="primary" onClick={() => onClose(never)}>Get started</button>
        </footer>
      </div>
    </div>
  )
}
