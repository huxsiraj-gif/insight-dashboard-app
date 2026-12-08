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

/** A live figure on Home: the latest period of the open table. */
export type Readout = { label: string; value: string; sub: string; tone?: 'good' | 'bad' }

function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t) }, [])
  return (
    <div className="hm-clock" aria-hidden="true">
      <b>{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</b>
      <span>{now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>
    </div>
  )
}

export function Home({ name, role, go, onLogout, readouts = [] }:
  { name: string | null; role: string | null; go: (t: Tab) => void; onLogout: (() => void) | null; readouts?: Readout[] }) {
  const first = name?.split(/\s+/)[0]
  return (
    <div className="home v2">
      <div className="hm-grid-bg" aria-hidden="true" />
      <div className="home-glow" aria-hidden="true" />
      <header className="hm-top">
        <div className="hm-brand">
          <span className="hm-logo"><img src="/favicon.svg" alt="" width={30} height={30} /></span>
          <span><b>MPL Port Insights</b><small>Maldives Ports Limited</small></span>
        </div>
        <Clock />
      </header>

      <section className="hm-hero">
        <span className="hm-kicker"><i />Console online</span>
        <h1>{greeting()}{first ? <>, <em>{first}</em></> : ''}.</h1>
        <p>Pick a module below, press <kbd>1</kbd>–<kbd>9</kbd> to jump, or <kbd>Ctrl</kbd> <kbd>K</kbd> to search.</p>
        {readouts.length > 0 && (
          <div className="hm-readouts">
            {readouts.map((r) => (
              <div key={r.label} className="hm-readout">
                <span>{r.label}</span><b>{r.value}</b><small className={r.tone}>{r.sub}</small>
              </div>))}
          </div>)}
      </section>

      <nav className="hm-modules" aria-label="Sections">
        {CARDS.map((c, i) => (
          <button key={c.tab} className="hm-mod" style={{ ['--hue' as string]: c.hue, animationDelay: `${120 + i * 35}ms` }} onClick={() => go(c.tab)}>
            <span className="hm-num">{String(i + 1).padStart(2, '0')}</span>
            <span className="hm-icon"><Icon name={c.icon} size={22} /></span>
            <span className="hm-txt"><b>{c.tab}</b><small>{c.text}</small></span>
            <span className="hm-go"><Icon name="arrow" size={16} /></span>
          </button>))}
      </nav>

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
      <div className="welcome v2" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
        <div className="wl-grid" aria-hidden="true" />
        <button className="ghost welcome-x" aria-label="Close" onClick={() => onClose(never)}>×</button>
        <header className="wl-head">
          <span className="wl-logo"><img src="/favicon.svg" alt="" width={34} height={34} /></span>
          <div>
            <span className="hm-kicker"><i />Briefing</span>
            <h2 id="welcome-title">Welcome to MPL Port Insights</h2>
            <p className="welcome-lead">Port operations statistics for Maldives Ports Limited, from the voyage records in one place.</p>
          </div>
        </header>
        <div className="wl-mods">
          {FEATURES.map((f, i) => (
            <div key={f.title} className="wl-mod" style={{ ['--hue' as string]: f.hue, animationDelay: `${80 + i * 50}ms` }}>
              <span className="hm-num">{String(i + 1).padStart(2, '0')}</span>
              <span className="hm-icon"><Icon name={f.icon} size={20} /></span>
              <div><b>{f.title}</b><p>{f.text}</p></div>
            </div>))}
        </div>
        {chips.length > 0 && <>
          <h3 className="wl-label">Latest figures</h3>
          <div className="wl-chips">{chips.map((c) => (
            <span key={c.text} style={{ ['--hue' as string]: c.hue }}><Icon name={c.icon} size={15} />{c.text}</span>))}</div>
        </>}
        <h3 className="wl-label">Quick start</h3>
        <ul className="wl-keys">
          <li><span><kbd>Ctrl</kbd> <kbd>K</kbd></span>Search any page, tab or setting</li>
          <li><span><kbd>1</kbd>–<kbd>9</kbd></span>Jump to a section</li>
          <li><span><kbd>Ctrl</kbd> <kbd>B</kbd></span>Collapse the sidebar</li>
          <li><span><kbd>?</kbd></span>All keyboard shortcuts</li>
        </ul>
        <p className="wl-note">Filters and the period (month, quarter, year) apply to every chart. Port operations has tabs for throughput, turnaround, container sizes and call patterns.</p>
        <footer className="welcome-foot">
          <label className="wl-toggle"><input type="checkbox" checked={never} onChange={(e) => setNever(e.target.checked)} /><i />Don't show this again</label>
          <button className="primary wl-go" onClick={() => onClose(never)}><span>Get started</span><Icon name="arrow" size={18} /></button>
        </footer>
      </div>
    </div>
  )
}
