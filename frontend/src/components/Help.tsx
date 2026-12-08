import { useEffect, useState } from 'react'
import { TABS_FOR_KEYS } from '../pages'
import { Icon } from './Icon'

const KPIS: [string, string, string][] = [
  ['Vessel calls', 'count of calls', 'Number of vessel visits: one per row in a vessel-call sheet, or the sum of a "calls" / "no. of vessels" column in a summary sheet.'],
  ['TEU handled', 'TEU discharged + TEU loaded', 'Twenty-foot equivalent units discharged plus loaded. Columns such as "TEU discharged" and "TEU loaded" are added together.'],
  ['Cargo tonnes', 'Σ tonnes', 'Total cargo weight handled (tonnes / MT / freight tons). Vessel size columns (GRT, GT, DWT) are never counted as cargo.'],
  ['Avg turnaround', 'ATD − ATA', 'Average time from arrival (ATA) to departure (ATD). Shown in hours, or days when over 72 hours.'],
  ['Avg waiting at anchorage', 'ATB − ATA', 'Average time from arrival (ATA) to berthing (ATB). A large share of turnaround spent waiting points to berth capacity or scheduling limits.'],
  ['Avg time at berth', 'ATD − ATB', 'Average time from berthing (ATB) to departure (ATD): the service time alongside.'],
  ['Berth occupancy', 'berth hours ÷ (berths × period hours)', 'Hours vessels spent at berth ÷ (number of berths × hours in the period). Above about 70%, waiting times usually climb sharply.'],
  ['Crane productivity', 'crane moves ÷ crane hours', 'Crane moves ÷ crane (or gang) hours: moves per crane hour.'],
  ['Avg dwell', 'average of dwell days', 'Average days cargo or containers stay in the yard or storage.'],
  ['Revenue per TEU / tonne', 'revenue ÷ TEU', 'Revenue ÷ TEU handled (or ÷ tonnes when there is no TEU column).'],
  ['TEU / tonnes per call', 'TEU ÷ calls', 'Average volume handled per vessel call.'],
  ['YoY', '(this year − last year) ÷ last year', 'Change against the same period last year (e.g. this November vs last November).'],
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

const PERMS: [string, boolean[]][] = [
  ['See every page', [true, true, true]],
  ['Export reports', [true, true, true]],
  ['Ask Claude', [true, true, true]],
  ['Upload and import port data', [true, true, false]],
  ['Delete tables', [true, true, false]],
  ['Save snapshots and alerts', [true, true, false]],
  ['Manage users and passwords', [true, false, false]],
]

const JUMP: { id: string; label: string; icon: string }[] = [
  { id: 'help-start', label: 'Getting started', icon: 'arrow' },
  { id: 'help-kpis', label: 'KPI glossary', icon: 'stats' },
  { id: 'help-cols', label: 'Column names', icon: 'table' },
  { id: 'help-roles', label: 'Users and roles', icon: 'user' },
  { id: 'help-keys', label: 'Shortcuts', icon: 'enter' },
]

const has = (q: string, ...xs: string[]) => !q || xs.some((x) => x.toLowerCase().includes(q))

function hi(text: string, q: string) {
  if (!q) return text
  const i = text.toLowerCase().indexOf(q)
  if (i < 0) return text
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>
}

export function HelpView() {
  const [q0, setQ] = useState('')
  const [act, setAct] = useState('help-start')
  const q = q0.trim().toLowerCase()
  const kpis = KPIS.filter(([k, f, v]) => has(q, k, f, v))
  const cols = COLUMNS.filter(([g, xs]) => has(q, g, ...xs))
  const roles = ROLES.filter((r) => has(q, r.name, r.text))
  const keys: [string[], string][] = [
    [['Ctrl', 'K'], 'Search pages, tabs and settings'], [['/'], 'Search (also)'], [['Ctrl', 'B'], 'Collapse the sidebar'],
    ...TABS_FOR_KEYS.map((t, i) => [[String(i + 1)], t] as [string[], string]),
    [[','], 'Settings'], [['?'], 'Help'], [['D'], 'Switch light / dark mode'],
  ]
  const shownKeys = keys.filter(([k, v]) => has(q, v, ...k))
  const go = (id: string) => { setQ(''); setAct(id); setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30) }
  const nothing = q && !kpis.length && !cols.length && !roles.length && !shownKeys.length
  const colNames = COLUMNS.reduce((n, [, xs]) => n + xs.length, 0)
  const counts: Record<string, number> = { 'help-start': q ? 0 : STEPS.length, 'help-kpis': kpis.length, 'help-cols': cols.length, 'help-roles': roles.length, 'help-keys': shownKeys.length }
  const num = (id: string) => String(JUMP.findIndex((j) => j.id === id) + 1).padStart(2, '0')
  const head = (id: string, title: string, note?: React.ReactNode) => (
    <header className="hp-head"><span className="hp-num">{num(id)}</span><h2>{title}</h2>{note && <span className="small muted">{note}</span>}</header>)

  useEffect(() => {
    const els = JUMP.map((j) => document.getElementById(j.id)).filter(Boolean) as HTMLElement[]
    if (!els.length || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((es) => {
      const vis = es.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
      if (vis[0]) setAct(vis[0].target.id)
    }, { rootMargin: '-120px 0px -55% 0px' })
    els.forEach((e) => io.observe(e))
    return () => io.disconnect()
  }, [q])

  return (
    <div className="help v2 hp3">
      <section className="hp-hero">
        <div className="hp-top">
          <span className="hp-kicker">Help centre · operator manual</span>
          <span className="hp-stamp">{q ? `${kpis.length + cols.length + roles.length + shownKeys.length} matches` : 'all sections'}</span>
        </div>
        <h2>How can we help?</h2>
        <p className="hp-sub">Definitions, column names, roles and keys for MPL Port Insights, in one place.</p>
        <label className="hp-search">
          <Icon name="search" size={18} />
          <input value={q0} onChange={(e) => setQ(e.target.value)} placeholder="Search KPIs, formulas, column names, roles, shortcuts…" aria-label="Search help" />
          {q0 && <button className="ghost" onClick={() => setQ('')} aria-label="Clear">×</button>}
        </label>
        <div className="hp-reads">
          <div><b>{KPIS.length}</b><span>KPIs defined</span></div>
          <div><b>{colNames}</b><span>column names</span></div>
          <div><b>{ROLES.length}</b><span>user roles</span></div>
          <div><b>{keys.length}</b><span>shortcuts</span></div>
        </div>
      </section>

      <div className="hp-body">
        <nav className="hp-toc" aria-label="Help sections">
          <span className="hp-toc-t">Contents</span>
          {JUMP.map((j) => (
            <button key={j.id} className={act === j.id && !q ? 'on' : ''} disabled={!counts[j.id]} onClick={() => go(j.id)}>
              <span className="hp-num">{num(j.id)}</span><Icon name={j.icon} size={15} /><span className="hp-toc-l">{j.label}</span><i>{counts[j.id]}</i>
            </button>))}
        </nav>

        <div className="hp-main">
          {nothing && <div className="card hp-none"><Icon name="search" size={22} /><b>Nothing matches “{q0}”</b><span>Try a KPI (turnaround), a column (ATA), a role (viewer) or a key (Ctrl).</span></div>}

          {!q && (
            <div className="card" id="help-start">
              {head('help-start', 'Getting started', 'five steps')}
              <ol className="hp-steps">{STEPS.map((s, i) => <li key={i}><span className="hp-step">{i + 1}</span><p>{s}</p></li>)}</ol>
            </div>)}

          {kpis.length > 0 && (
            <div className="card" id="help-kpis">
              {head('help-kpis', 'Port KPI definitions', `${kpis.length} of ${KPIS.length}`)}
              <div className="hp-kpis">{kpis.map(([k, f, v]) => (
                <div key={k} className="hp-kpi"><b>{hi(k, q)}</b><code className="hp-f">{hi(f, q)}</code><p>{hi(v, q)}</p></div>))}
              </div>
            </div>)}

          {cols.length > 0 && (
            <div className="card" id="help-cols">
              {head('help-cols', 'Recognised column names', 'other names can be mapped in Settings → Column roles')}
              <div className="hp-cols">{cols.map(([g, xs]) => (
                <div key={g}><span>{hi(g, q)}</span><div>{xs.map((x) => <code key={x} className={q && x.toLowerCase().includes(q) ? 'hit' : ''}>{x}</code>)}</div></div>))}
              </div>
            </div>)}

          {roles.length > 0 && (
            <div className="card" id="help-roles">
              {head('help-roles', 'Users and roles')}
              <div className="hp-roles">{roles.map((r) => (
                <div key={r.name} className="hp-role" style={{ ['--hue' as string]: r.hue }}>
                  <span className="hm-icon"><Icon name={r.icon} size={20} /></span><b>{hi(r.name, q)}</b><p>{hi(r.text, q)}</p>
                </div>))}
              </div>
              <div className="hp-perm-wrap">
                <table className="hp-perm">
                  <thead><tr><th>What they can do</th>{ROLES.map((r) => <th key={r.name} style={{ ['--hue' as string]: r.hue }}>{r.name}</th>)}</tr></thead>
                  <tbody>{PERMS.map(([what, ok]) => (
                    <tr key={what}><td>{what}</td>{ok.map((y, i) => <td key={i} className={y ? 'y' : 'n'} aria-label={y ? 'yes' : 'no'}>{y ? '✓' : '–'}</td>)}</tr>))}
                  </tbody>
                </table>
              </div>
              <p className="small muted" style={{ margin: 0 }}>Change your own password in Settings → My account. Resetting someone’s password or
                disabling them signs them out on every device.</p>
            </div>)}

          {shownKeys.length > 0 && (
            <div className="card" id="help-keys">
              {head('help-keys', 'Keyboard shortcuts', 'not while typing in a box')}
              <div className="hp-keys">{shownKeys.map(([k, v]) => (
                <div key={v}><span>{k.map((x) => <kbd key={x}>{x}</kbd>)}</span>{hi(v, q)}</div>))}
              </div>
            </div>)}
        </div>
      </div>
    </div>
  )
}
