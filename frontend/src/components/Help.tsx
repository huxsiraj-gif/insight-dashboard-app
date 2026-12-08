import { useState } from 'react'
import { TABS_FOR_KEYS } from '../pages'
import { Icon } from './Icon'

const KPIS: [string, string][] = [
  ['Vessel calls', 'Number of vessel visits: one per row in a vessel-call sheet, or the sum of a "calls" / "no. of vessels" column in a summary sheet.'],
  ['TEU handled', 'Twenty-foot equivalent units discharged plus loaded. Columns such as "TEU discharged" and "TEU loaded" are added together.'],
  ['Cargo tonnes', 'Total cargo weight handled (tonnes / MT / freight tons). Vessel size columns (GRT, GT, DWT) are never counted as cargo.'],
  ['Avg turnaround', 'Average time from arrival (ATA) to departure (ATD). Shown in hours, or days when over 72 hours.'],
  ['Avg waiting at anchorage', 'Average time from arrival (ATA) to berthing (ATB). A large share of turnaround spent waiting points to berth capacity or scheduling limits.'],
  ['Avg time at berth', 'Average time from berthing (ATB) to departure (ATD): the service time alongside.'],
  ['Berth occupancy', 'Hours vessels spent at berth ÷ (number of berths × hours in the period). Above about 70%, waiting times usually climb sharply.'],
  ['Crane productivity', 'Crane moves ÷ crane (or gang) hours: moves per crane hour.'],
  ['Avg dwell', 'Average days cargo or containers stay in the yard or storage.'],
  ['Revenue per TEU / tonne', 'Revenue ÷ TEU handled (or ÷ tonnes when there is no TEU column).'],
  ['TEU / tonnes per call', 'Average volume handled per vessel call.'],
  ['YoY', 'Change against the same period last year (e.g. this November vs last November).'],
]

const COLUMNS: [string, string[]][] = [
  ['Arrival', ['ATA', 'Arrival', 'Anchored']],
  ['Berthing', ['ATB', 'Berthed', 'All fast']],
  ['Departure', ['ATD', 'Departure', 'Sailed']],
  ['Location', ['Port', 'Harbour', 'Terminal', 'Berth', 'Wharf', 'Jetty']],
  ['Vessel', ['Vessel name', 'Vessel type']],
  ['Cargo', ['Commodity', 'Cargo type', 'Import / Export']],
  ['Containers', ['TEU', 'Containers', 'Boxes']],
  ['Weight', ['Tonnes', 'MT', 'Weight']],
  ['Cranes', ['Crane moves', 'Lifts', 'Crane hours', 'Gang hours']],
  ['Yard', ['Dwell days']],
  ['Money', ['Revenue', 'Charges', 'Tariff', 'MVR']],
  ['Summary sheets', ['No. of vessels', 'Calls']],
]

const ROLES: { name: string; icon: string; hue: string; text: string }[] = [
  { name: 'Administrator', icon: 'gear', hue: '#8b5cf6', text: 'Everything, plus Settings → Users: add people, change roles, reset passwords, disable or delete accounts.' },
  { name: 'Editor', icon: 'table', hue: '#0ea5e9', text: 'Uploads and imports port data, deletes tables, saves snapshots and alerts.' },
  { name: 'Viewer', icon: 'user', hue: '#10b981', text: 'Sees every page, exports reports and asks questions, but changes nothing. An administrator can limit a viewer to some locations (for example only Kulhudhuffushi Port): every page, export and answer then uses only those rows.' },
]

const STEPS: React.ReactNode[] = [
  <>Download the <a href="/templates/mpl-port-data-template.xlsx" download>port data template</a>, fill in your figures, then open <b>Settings → Port data</b> and upload it (Excel or CSV).</>,
  <>Review each sheet in the import window and click <b>Import to database</b>. Each sheet becomes a table, with columns from its first row.</>,
  <>Open <b>Port operations</b>. If a KPI is missing, check <b>Settings → Column roles</b> and tell the app which column holds it.</>,
  <>Next month, upload the updated workbook again: only new and changed rows are written, and the history stays.</>,
  <>Use <b>Ask Claude</b> for questions in plain language, and <b>Excel report</b> to share figures.</>,
]

const JUMP: { id: string; label: string; icon: string }[] = [
  { id: 'help-start', label: 'Getting started', icon: 'arrow' },
  { id: 'help-kpis', label: 'KPI glossary', icon: 'stats' },
  { id: 'help-cols', label: 'Column names', icon: 'table' },
  { id: 'help-roles', label: 'Users and roles', icon: 'user' },
  { id: 'help-keys', label: 'Shortcuts', icon: 'enter' },
]

const has = (q: string, ...xs: string[]) => !q || xs.some((x) => x.toLowerCase().includes(q))

export function HelpView() {
  const [q0, setQ] = useState('')
  const q = q0.trim().toLowerCase()
  const kpis = KPIS.filter(([k, v]) => has(q, k, v))
  const cols = COLUMNS.filter(([g, xs]) => has(q, g, ...xs))
  const roles = ROLES.filter((r) => has(q, r.name, r.text))
  const keys: [string[], string][] = [
    [['Ctrl', 'K'], 'Search pages, tabs and settings'], [['/'], 'Search (also)'], [['Ctrl', 'B'], 'Collapse the sidebar'],
    ...TABS_FOR_KEYS.map((t, i) => [[String(i + 1)], t] as [string[], string]),
    [[','], 'Settings'], [['?'], 'Help'], [['D'], 'Switch light / dark mode'],
  ]
  const shownKeys = keys.filter(([k, v]) => has(q, v, ...k))
  const go = (id: string) => { setQ(''); setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30) }
  const nothing = q && !kpis.length && !cols.length && !roles.length && !shownKeys.length

  return (
    <div className="help v2">
      <section className="hp-hero">
        <span className="hp-kicker">Help centre</span>
        <h2>How can we help?</h2>
        <label className="hp-search">
          <Icon name="search" size={18} />
          <input value={q0} onChange={(e) => setQ(e.target.value)} placeholder="Search KPIs, column names, roles, shortcuts…" aria-label="Search help" />
          {q0 && <button className="ghost" onClick={() => setQ('')} aria-label="Clear">×</button>}
        </label>
        <div className="hp-jump">
          {JUMP.map((j) => <button key={j.id} onClick={() => go(j.id)}><Icon name={j.icon} size={15} />{j.label}</button>)}
        </div>
      </section>

      {nothing && <div className="card"><p className="muted" style={{ margin: 0 }}>Nothing matches “{q0}”. Try a KPI (turnaround), a column (ATA) or a key (Ctrl).</p></div>}

      {!q && (
        <div className="card" id="help-start">
          <header><h2>Getting started</h2><span className="small muted">five steps</span></header>
          <ol className="hp-steps">{STEPS.map((s, i) => <li key={i}><span className="hp-step">{i + 1}</span><p>{s}</p></li>)}</ol>
        </div>)}

      {kpis.length > 0 && (
        <div className="card" id="help-kpis">
          <header><h2>Port KPI definitions</h2><span className="small muted">{kpis.length} of {KPIS.length}</span></header>
          <div className="hp-kpis">{kpis.map(([k, v]) => <div key={k} className="hp-kpi"><b>{k}</b><p>{v}</p></div>)}</div>
        </div>)}

      {cols.length > 0 && (
        <div className="card" id="help-cols">
          <header><h2>Recognised column names</h2><span className="small muted">other names can be mapped in Settings → Column roles</span></header>
          <div className="hp-cols">{cols.map(([g, xs]) => (
            <div key={g}><span>{g}</span><div>{xs.map((x) => <code key={x} className={q && x.toLowerCase().includes(q) ? 'hit' : ''}>{x}</code>)}</div></div>))}
          </div>
        </div>)}

      {roles.length > 0 && (
        <div className="card" id="help-roles">
          <header><h2>Users and roles</h2></header>
          <div className="hp-roles">{roles.map((r) => (
            <div key={r.name} className="hp-role" style={{ ['--hue' as string]: r.hue }}>
              <span className="hm-icon"><Icon name={r.icon} size={20} /></span><b>{r.name}</b><p>{r.text}</p>
            </div>))}
          </div>
          <p className="small muted" style={{ margin: 0 }}>Change your own password in Settings → My account. Resetting someone’s password or
            disabling them signs them out on every device.</p>
        </div>)}

      {shownKeys.length > 0 && (
        <div className="card" id="help-keys">
          <header><h2>Keyboard shortcuts</h2><span className="small muted">not while typing in a box</span></header>
          <div className="hp-keys">{shownKeys.map(([k, v]) => (
            <div key={v}><span>{k.map((x) => <kbd key={x}>{x}</kbd>)}</span>{v}</div>))}
          </div>
        </div>)}
    </div>
  )
}
