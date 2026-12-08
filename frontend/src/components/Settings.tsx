import { Icon } from './Icon'
import { useEffect, useRef, useState } from 'react'
import { api, type About, type Config, type Dataset, type DatasetDetail, type User } from '../api'
import { MyAccount, UsersAdmin } from './Users'
import { CHANGELOG } from '../changelog'
import { TABS } from '../pages'
import { ACCENTS, ago, type Prefs } from '../prefs'
import { ConfigPanel } from './ConfigPanel'
import { RolesEditor, type PortSettings } from './PortView'

interface Props {
  datasets: Dataset[]; id: string | null; setId: (id: string | null) => void
  detail: DatasetDetail | null; cfg: Config | null; setCfg: (c: Config) => void
  ps: PortSettings | null; setPs: (p: PortSettings) => void
  db: { dialect: string; database: string; host: string | null } | null
  onFiles: (f: FileList | null) => void; onSample: () => void; onDelete: () => void; busy: boolean
  prefs: Prefs; setPrefs: (p: Partial<Prefs>) => void; canLogout: boolean; onLogout: () => void
  me: User | null; onSignedOut: () => void
}

const SECTIONS = ['Port data', 'Column roles', 'Analysis', 'Appearance', 'Preferences', 'My account', 'Users', 'About'] as const
type Section = typeof SECTIONS[number]
const META: Record<Section, { icon: string; hint: string; about: string }> = {
  'Port data': { icon: 'table', hint: 'Upload, choose tables', about: 'Choose which port data table the app analyses, upload new workbooks and get the template.' },
  'Column roles': { icon: 'sliders', hint: 'Which column is which', about: 'Tell the app which column holds each port measure, date and location.' },
  'Analysis': { icon: 'stats', hint: 'KPIs, filters, cleaning', about: 'The measure, period, forecast, target, filters and data cleaning used across every page.' },
  'Appearance': { icon: 'sun', hint: 'Mode, colours, numbers', about: 'Light or dark mode, colour theme, density, number format and animations.' },
  'Preferences': { icon: 'gear', hint: 'Start page, period', about: 'Where the app opens and the default period, saved on this device.' },
  'My account': { icon: 'user', hint: 'Name and password', about: 'Who you are signed in as, your access and your password.' },
  'Users': { icon: 'user', hint: 'People and access', about: 'Add people, set their role and locations, reset passwords and disable accounts.' },
  'About': { icon: 'help', hint: 'Version and what’s new', about: 'Version, server and database status, and the release notes.' },
}

export function UploadDrop({ onFiles, busy }: { onFiles: (f: FileList | null) => void; busy: boolean }) {
  const ref = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  return (
    <div className={`drop ${over ? 'over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(e.dataTransfer.files) }}>
      <input ref={ref} type="file" hidden accept=".xlsx,.xls,.xlsm,.csv,.txt" onChange={(e) => { onFiles(e.target.files); e.target.value = '' }} />
      <b>Upload port statistics</b>
      <span className="small muted">Drop an Excel or CSV file here, or</span>
      <button className="primary" onClick={() => ref.current?.click()} disabled={busy}>{busy ? 'Reading file…' : 'Choose file'}</button>
      <span className="small muted">Each sheet becomes a table, with columns from its first row. After choosing the file,
        review the sheets and click <b>Import to database</b> to save them. Uploading the same sheet again later writes
        only the new and changed rows.</span>
    </div>
  )
}

export function SettingsView(p: Props) {
  const [sec, setSec] = useState<Section>(() => (sessionStorage.getItem('insight:settings') as Section) ?? 'Port data')
  useEffect(() => { sessionStorage.setItem('insight:settings', sec) }, [sec])
  const rail = useRef<HTMLElement>(null)
  useEffect(() => { rail.current?.querySelector('button.on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }) }, [sec])
  const dbLabel = p.db ? (p.db.dialect === 'postgresql' ? `PostgreSQL${p.db.host?.includes('supabase') ? ' (Supabase)' : ''}` : 'a local SQLite file') : '…'
  const isAdmin = p.me?.role === 'admin'
  const canEdit = p.me?.role !== 'viewer'
  const shown = SECTIONS.filter((x) => (x === 'Users' ? isAdmin && p.canLogout : x === 'My account' ? p.canLogout && !!p.me : true))
  useEffect(() => { if (!shown.includes(sec)) setSec('Port data') }, [shown, sec])
  useEffect(() => {   // "My account" link in the corner while Settings is already open
    const on = (e: Event) => setSec((e as CustomEvent).detail as Section)
    window.addEventListener('insight:settings', on)
    return () => window.removeEventListener('insight:settings', on)
  }, [])
  const idx = Math.max(0, shown.indexOf(sec))
  const cur = p.datasets.find((d) => d.id === p.id) ?? null
  const accent = ACCENTS.find((a) => a.id === p.prefs.accent) ?? ACCENTS[0]
  const needTable = <div className="card"><p className="muted" style={{ margin: 0 }}>Choose or upload a port data table first (Settings → Port data).</p></div>
  return (
    <div className="settings v2">
      <nav ref={rail} className="set-rail" role="tablist" aria-label="Settings sections">
        <span className="set-rail-label">Control panel</span>
        {shown.map((x, i) => (
          <button key={x} role="tab" aria-selected={x === sec} className={x === sec ? 'on' : ''} onClick={() => setSec(x)}>
            <span className="set-ic"><Icon name={META[x].icon} size={17} /></span>
            <span className="set-rail-t"><b>{x}</b><small>{META[x].hint}</small></span>
            <span className="st-n">{String(i + 1).padStart(2, '0')}</span>
          </button>))}
      </nav>
      <div className="set-body">
      <section className="st-hero">
        <div className="st-top">
          <span className="st-kicker">Settings · control panel</span>
          <span className="st-stamp">{String(idx + 1).padStart(2, '0')} / {String(shown.length).padStart(2, '0')}</span>
        </div>
        <div className="st-title">
          <span className="st-ic"><Icon name={META[sec].icon} size={22} /></span>
          <div><h2>{sec}</h2><p>{META[sec].about}</p></div>
        </div>
        <div className="st-reads">
          <div><span>Table in use</span><b title={cur?.name}>{cur?.name ?? 'none'}</b></div>
          <div><span>Records</span><b>{cur ? cur.rows.toLocaleString() : '–'}</b></div>
          <div><span>Storage</span><b>{p.db ? (p.db.dialect === 'postgresql' ? (p.db.host?.includes('supabase') ? 'Supabase' : 'PostgreSQL') : 'SQLite') : '…'}</b></div>
          <div><span>Look</span><b>{p.prefs.mode === 'system' ? 'auto' : p.prefs.mode} · {accent.name.split(' ')[0].toLowerCase()}</b></div>
          <div><span>Signed in</span><b>{p.me ? (p.me.role_label || p.me.role) : 'shared'}</b></div>
        </div>
      </section>

      {sec === 'Port data' && (
        <div className="card">
          <header><h2>Port data</h2><span className="small muted">stored in {dbLabel}</span></header>
          <div className="settings-row">
            <label>Port data table in use
              <select value={p.id ?? ''} onChange={(e) => p.setId(e.target.value || null)}>
                <option value="">Choose a port data table…</option>
                {p.datasets.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.rows.toLocaleString()} records)</option>)}
              </select>
            </label>
            {p.id && canEdit && <button className="ghost danger" onClick={p.onDelete}>Delete this table</button>}
          </div>
          {p.detail && <div className="st-specs">
            <div><span>Database table</span><code>{p.detail.table_name}</code></div>
            <div><span>Records</span><b>{p.detail.rows.toLocaleString()}</b></div>
            <div><span>Columns</span><b>{p.detail.columns}</b></div>
            <div><span>Updated</span><b>{ago(p.detail.updated)}</b></div>
          </div>}
          {canEdit ? <>
            <UploadDrop onFiles={p.onFiles} busy={p.busy} />
            <p className="small muted" style={{ margin: 0 }}>Not sure how to lay out the sheet?{' '}
              <a href="/templates/mpl-port-data-template.xlsx" download>Download the MPL port data template (Excel)</a>: vessel calls,
              monthly summary and equipment &amp; yard sheets with the column names the app recognises.</p>
            <button className="ghost" style={{ alignSelf: 'flex-start' }} onClick={p.onSample} disabled={p.busy}>Add sample port data (made-up figures)</button>
          </> : <div className="note">You have <b>Viewer</b> access: you can look at every page and export reports. Uploading,
            importing and deleting port data need Editor access; ask an administrator.</div>}
        </div>
      )}

      {sec === 'Column roles' && (p.id && p.cfg && p.ps ? <RolesEditor id={p.id} cfg={p.cfg} ps={p.ps} set={p.setPs} /> : needTable)}

      {sec === 'Analysis' && (p.detail && p.cfg
        ? <div className="settings-grid"><ConfigPanel detail={p.detail} cfg={p.cfg} set={p.setCfg} /></div> : needTable)}

      {sec === 'Appearance' && (
        <div className="card">
          <header><h2>Appearance</h2></header>
          <div className="set-field"><span>Mode</span>
            <div className="mode-tiles">
              {(['system', 'light', 'dark'] as const).map((m) => (
                <button key={m} className={`mode-tile ${m} ${p.prefs.mode === m ? 'on' : ''}`} onClick={() => p.setPrefs({ mode: m })} aria-pressed={p.prefs.mode === m}>
                  <span className="mode-mock" aria-hidden="true"><i /><em><u /><u /><u /></em></span>
                  <b><Icon name={m === 'system' ? 'auto' : m === 'light' ? 'sun' : 'moon'} size={15} />{m === 'system' ? 'Match device' : m === 'light' ? 'Light' : 'Dark'}</b>
                </button>))}
            </div>
          </div>
          <label>Colour theme
            <div className="swatches">
              {ACCENTS.map((a) => (
                <button key={a.id} className={`swatch-btn ${p.prefs.accent === a.id ? 'on' : ''}`} onClick={() => p.setPrefs({ accent: a.id })}>
                  <i style={{ background: document.documentElement.dataset.theme === 'dark' ? a.dark : a.light }} />{a.name}</button>))}
            </div>
          </label>
          <label>Layout density
            <div className="segmented">
              <button className={p.prefs.density === 'comfortable' ? 'on' : ''} onClick={() => p.setPrefs({ density: 'comfortable' })}>Comfortable</button>
              <button className={p.prefs.density === 'compact' ? 'on' : ''} onClick={() => p.setPrefs({ density: 'compact' })}>Compact</button>
            </div>
          </label>
          <label>Large numbers
            <div className="segmented">
              <button className={p.prefs.numbers === 'compact' ? 'on' : ''} onClick={() => p.setPrefs({ numbers: 'compact' })}>Short (465K)</button>
              <button className={p.prefs.numbers === 'full' ? 'on' : ''} onClick={() => p.setPrefs({ numbers: 'full' })}>Full (464,950)</button>
            </div>
          </label>
          <label className="row set-switch"><input type="checkbox" checked={p.prefs.motion} onChange={(e) => p.setPrefs({ motion: e.target.checked })} />
            <span><b>Animations</b><small>Chart draw-in, pulsing markers and screen transitions</small></span></label>
        </div>
      )}

      {sec === 'Preferences' && (
        <div className="card">
          <header><h2>Preferences</h2><span className="small muted">saved on this device</span></header>
          <div className="settings-row">
            <label>Start page
              <select value={p.prefs.startPage} onChange={(e) => p.setPrefs({ startPage: e.target.value })}>
                <option value="last">Last page I used</option>
                {TABS.filter((t) => t !== 'Settings' && t !== 'Help').map((t) => <option key={t}>{t}</option>)}
              </select>
            </label>
            <label>Default period for new tables
              <select value={p.prefs.period} onChange={(e) => p.setPrefs({ period: e.target.value as Prefs['period'] })}>
                {['day', 'week', 'month', 'quarter', 'year'].map((x) => <option key={x}>{x}</option>)}
              </select>
            </label>
          </div>
          <div className="st-danger">
            <div><b>Reset this device</b><span>Clears KPI choices, filters, column roles and appearance saved in this browser. Your port data is not affected.</span></div>
            <button className="ghost danger" onClick={() => {
              if (!confirm('Reset saved settings on this device (KPI choices, filters, column roles, appearance)? Your data is not affected.')) return
              Object.keys(localStorage).filter((k) => k.startsWith('insight:')).forEach((k) => localStorage.removeItem(k)); location.reload()
            }}>Reset settings on this device</button>
          </div>
        </div>
      )}

      {sec === 'My account' && p.me && <MyAccount me={p.me} onLogout={p.onLogout} />}
      {sec === 'Users' && p.me && isAdmin && <UsersAdmin me={p.me} onSignedOut={p.onSignedOut} />}
      {sec === 'About' && <AboutCard />}
      </div>
    </div>
  )
}

function AboutCard() {
  const [a, setA] = useState<About | null>(null)
  useEffect(() => { api.about().then(setA).catch(() => {}) }, [])
  const db = a?.database
  return (
    <>
      <div className="card">
        <header><h2>About MPL Port Insights</h2><span className="badge">version {__APP_VERSION__}</span></header>
        <p className="muted small" style={{ margin: 0 }}>Port operations statistics, forecasts and decision support for Maldives Ports Limited.</p>
        <dl className="about set-status">
          <dt>App version</dt><dd>{__APP_VERSION__}</dd>
          <dt>This build</dt><dd>{new Date(__BUILD_ID__).toLocaleString()}</dd>
          <dt>Server</dt><dd>{a ? `version ${a.version}${a.commit ? ` · commit ${a.commit.slice(0, 7)}` : ''} · running since ${new Date(a.started * 1000).toLocaleString()}` : '…'}</dd>
          <dt>Database</dt><dd>{db ? `${db.dialect === 'postgresql' ? 'PostgreSQL' : 'SQLite'}${db.host?.includes('supabase') ? ' (Supabase)' : ''}${db.schema ? ` · schema ${db.schema}` : ''} · ${a?.tables} ${a?.tables === 1 ? 'table' : 'tables'}` : '…'}</dd>
          <dt>Password protection</dt><dd>{a ? (a.password_protection ? 'On' : 'Off') : '…'}</dd>
          <dt>Ask Claude</dt><dd>{a ? (a.ask_claude ? 'Set up' : 'Not set up (needs ANTHROPIC_API_KEY on the server)') : '…'}</dd>
          <dt>Source</dt><dd><a href="https://github.com/huxsiraj-gif/insight-dashboard-app" target="_blank" rel="noreferrer">github.com/huxsiraj-gif/insight-dashboard-app</a> · MIT licence</dd>
        </dl>
      </div>
      <div className="card">
        <header><h2>What's new</h2><span className="small muted">{CHANGELOG.length} releases</span></header>
        <ol className="set-timeline">
          {CHANGELOG.slice(0, 8).map((c, i) => (
            <li key={c.version} className={i === 0 ? 'latest' : ''}>
              <div className="set-ver"><b>v{c.version}</b><span>{c.date}</span>{i === 0 && <em>latest</em>}</div>
              <ul>{c.items.map((x) => <li key={x}>{x}</li>)}</ul>
            </li>))}
        </ol>
        {CHANGELOG.length > 8 && (
          <details className="set-older"><summary>Earlier releases ({CHANGELOG.length - 8})</summary>
            <ol className="set-timeline">
              {CHANGELOG.slice(8).map((c) => (
                <li key={c.version}><div className="set-ver"><b>v{c.version}</b><span>{c.date}</span></div>
                  <ul>{c.items.map((x) => <li key={x}>{x}</li>)}</ul></li>))}
            </ol>
          </details>)}
      </div>
    </>
  )
}
