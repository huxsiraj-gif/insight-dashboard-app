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
  const needTable = <div className="card"><p className="muted" style={{ margin: 0 }}>Choose or upload a port data table first (Settings → Port data).</p></div>
  return (
    <div className="settings">
      <div className="segmented" role="tablist">
        {shown.map((x) => <button key={x} role="tab" aria-selected={x === sec} className={x === sec ? 'on' : ''} onClick={() => setSec(x)}>{x}</button>)}
      </div>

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
          {p.detail && <p className="small muted" style={{ margin: 0 }}>Database table <code>{p.detail.table_name}</code> ·{' '}
            {p.detail.rows.toLocaleString()} records · {p.detail.columns} columns · updated {ago(p.detail.updated)}</p>}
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
          <label>Mode
            <div className="segmented">
              {(['system', 'light', 'dark'] as const).map((m) => (
                <button key={m} className={p.prefs.mode === m ? 'on' : ''} onClick={() => p.setPrefs({ mode: m })}>
                  {m === 'system' ? 'Match device' : m === 'light' ? 'Light' : 'Dark'}</button>))}
            </div>
          </label>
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
          <label className="row"><input type="checkbox" checked={p.prefs.motion} onChange={(e) => p.setPrefs({ motion: e.target.checked })} />Animations</label>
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
          <div className="settings-row">
            <button onClick={() => {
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
        <dl className="about">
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
        <header><h2>What's new</h2></header>
        {CHANGELOG.map((c) => (
          <div key={c.version}>
            <b>{c.version}</b> <span className="small muted">{c.date}</span>
            <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>{c.items.map((i) => <li key={i}>{i}</li>)}</ul>
          </div>
        ))}
      </div>
    </>
  )
}
