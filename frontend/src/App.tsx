import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type Analysis, type AuthStatus, type Config, type Dataset, type DatasetDetail, type ImportPreview } from './api'
import { ImportDialog } from './components/ImportDialog'
import { ConfigPanel } from './components/ConfigPanel'
import { AskView, DataView, HistoryView, StatsView } from './components/Panels'
import { ForecastView, Overview, TargetsView } from './components/Views'
import { WhatIfView } from './components/WhatIfView'
import { PortView } from './components/PortView'

const TABS = ['Port operations', 'Traffic & throughput', 'Traffic forecast', 'Performance targets', 'Capacity scenarios', 'Operational statistics', 'Port data', 'Ask Claude', 'Snapshots & alerts'] as const
type Tab = typeof TABS[number]

function defaults(d: DatasetDetail): Config {
  const s = d.suggested
  return {
    date_col: s.date_col, measure: s.measure ?? '', agg: 'sum', period: 'month', horizon: 6, model: 'auto',
    segment_col: s.segment_col, filters: {}, exclude_outliers: false,
    target: s.target_col ? { mode: 'column', growth: 0.1, value: 0, column: s.target_col }
      : { mode: s.date_col ? 'yoy' : 'none', growth: 0.1, value: 0, column: null },
    cleaning: { types: {}, drop_duplicates: false, missing: 'keep' },
  }
}
const cfgKey = (id: string) => `insight:cfg:${id}`

export default function App() {
  const [auth, setAuth] = useState<AuthStatus | null>(null)
  const checkAuth = useCallback(() => api.authStatus().then(setAuth)
    .catch(() => setAuth({ required: false, authenticated: true, configured: true })), [])
  useEffect(() => {
    document.documentElement.dataset.theme = localStorage.getItem('insight:theme')
      ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
    checkAuth()
    const onLost = () => setAuth((a) => a ? { ...a, authenticated: false } : a)
    window.addEventListener('insight:unauthorized', onLost)
    return () => window.removeEventListener('insight:unauthorized', onLost)
  }, [checkAuth])

  if (!auth) return <div className="login"><span className="muted">Loading…</span></div>
  if (!auth.configured) return <div className="login"><div className="login-card"><h1>MPL Port Insights</h1>
    <p className="error">This server is locked: set APP_PASSWORD in its environment settings, then restart it.</p></div></div>
  if (auth.required && !auth.authenticated) return <Login onDone={checkAuth} />
  return <Dashboard canLogout={auth.required} onLogout={() => api.logout().finally(checkAuth)} />
}

function Login({ onDone }: { onDone: () => void }) {
  const [pw, setPw] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null)
    try { await api.login(pw); onDone() } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="login">
      <form className="login-card" onSubmit={submit}>
        <h1>MPL Port Insights</h1>
        <p className="muted small">This dashboard is password protected.</p>
        <label className="small" htmlFor="pw">Password</label>
        <input id="pw" type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        {err && <div className="error">{err}</div>}
        <button className="primary" type="submit" disabled={busy || !pw}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
    </div>
  )
}

function Dashboard({ canLogout, onLogout }: { canLogout: boolean; onLogout: () => void }) {
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    (localStorage.getItem('insight:theme') as 'light' | 'dark') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  const [datasets, setDatasets] = useState<Dataset[]>([])
  const [id, setId] = useState<string | null>(() => localStorage.getItem('insight:ds'))
  const [detail, setDetail] = useState<DatasetDetail | null>(null)
  const [cfg, setCfg] = useState<Config | null>(null)
  const [a, setA] = useState<Analysis | null>(null)
  const [tab, setTab] = useState<Tab>('Port operations')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)

  useEffect(() => { document.documentElement.dataset.theme = theme; localStorage.setItem('insight:theme', theme) }, [theme])
  const reloadList = useCallback(() => api.list().then(setDatasets).catch((e: Error) => setErr(e.message)), [])
  useEffect(() => { reloadList() }, [reloadList])

  // dataset changes: load detail and restore its config
  useEffect(() => {
    if (!id) { setDetail(null); setCfg(null); setA(null); return }
    localStorage.setItem('insight:ds', id)
    api.get(id).then((d) => {
      setDetail(d)
      const saved = localStorage.getItem(cfgKey(id))
      setCfg(saved ? { ...defaults(d), ...JSON.parse(saved) } : defaults(d))
    }).catch(() => { setId(null); localStorage.removeItem('insight:ds') })
  }, [id])

  // config changes: re-run analysis
  useEffect(() => {
    if (!id || !cfg || !cfg.measure) return
    localStorage.setItem(cfgKey(id), JSON.stringify(cfg))
    setBusy(true)
    const t = setTimeout(() => {
      api.analyze(id, cfg).then((r) => { setA(r); setErr(null) }).catch((e: Error) => setErr(e.message)).finally(() => setBusy(false))
    }, 200)
    return () => clearTimeout(t)
  }, [id, cfg, tick])

  const onCreated = (d: Dataset) => { reloadList(); setId(d.id); setTab('Port operations') }
  const [pending, setPending] = useState<ImportPreview | null>(null)
  const [db, setDb] = useState<{ dialect: string; database: string; host: string | null } | null>(null)
  useEffect(() => { api.database().then(setDb).catch(() => {}) }, [])
  const upload = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true); setErr(null)
    try { setPending(await api.importPreview(files[0])) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const imported = (table: string) => {
    setPending(null); reloadList()
    if (table === id) { setTick((t) => t + 1); api.get(table).then(setDetail) } else { setId(table); setTab('Port operations') }
  }

  return (
    <div className="app">
      {pending && <ImportDialog preview={pending} datasets={datasets} onClose={() => setPending(null)} onDone={imported} />}
      <aside className="side">
        <div><h1>MPL Port Insights</h1><div className="small muted">Maldives Ports Limited · operations statistics</div></div>
        {canLogout && <button className="ghost small" onClick={onLogout}>Sign out</button>}
        <section>
          <h3>Port data table</h3>
          <select value={id ?? ''} onChange={(e) => setId(e.target.value || null)}>
            <option value="">Choose a port data table…</option>
            {datasets.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.rows.toLocaleString()} rows)</option>)}
          </select>
          <UploadButton onFiles={upload} />
          {db && <span className="small muted">Stored in {db.dialect === 'postgresql' ? `PostgreSQL${db.host?.includes('supabase') ? ' (Supabase)' : ''}` : 'a local SQLite database'}
            {detail ? <> · table <code>{detail.table_name}</code></> : null}</span>}
          {id && <button className="ghost small" onClick={async () => {
            if (!confirm(`Delete the table "${detail?.table_name ?? id}" from the database, with all its rows and saved items?`)) return
            await api.remove(id); setId(null); reloadList()
          }}>Delete table</button>}
        </section>
        {detail && cfg && <ConfigPanel detail={detail} cfg={cfg} set={setCfg} />}
      </aside>

      <main className="main">
        {!id ? <Welcome onFiles={upload} onSample={() => api.sample().then(onCreated)} busy={busy} /> : (
          <>
            <div className="topbar">
              <h1>{detail?.name ?? '…'}</h1>
              {busy && <span className="small muted">updating…</span>}
              <span className="spacer" />
              {cfg && <>
                <button onClick={() => api.download(id, 'xlsx', cfg).catch((e: Error) => setErr(e.message))}>Export Excel report</button>
                <button onClick={() => api.download(id, 'csv', cfg).catch((e: Error) => setErr(e.message))}>Export CSV</button>
                <button onClick={() => window.print()}>Print</button>
              </>}
              <button className="ghost" title="Toggle theme" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? '☀' : '☾'}</button>
            </div>
            {a?.alerts.some((x) => x.fired) && (
              <div className="error">⚑ {a.alerts.filter((x) => x.fired).map((x) => x.name).join(' · ')}</div>)}
            <nav className="tabs">{TABS.map((t) => <button key={t} className={t === tab ? 'on' : ''} onClick={() => setTab(t)}>{t}</button>)}</nav>
            {err && <div className="error">{err}</div>}
            {tab === 'Port operations' && cfg && detail && <PortView id={id} cfg={cfg} />}
            {a && cfg && detail && (
              <>
                {tab === 'Traffic & throughput' && <Overview a={a} />}
                {tab === 'Traffic forecast' && <ForecastView a={a} />}
                {tab === 'Performance targets' && <TargetsView a={a} />}
                {tab === 'Capacity scenarios' && <WhatIfView id={id} cfg={cfg} detail={detail} />}
                {tab === 'Operational statistics' && <StatsView id={id} a={a} cfg={cfg} detail={detail} />}
                {tab === 'Port data' && <DataView id={id} cfg={cfg} a={a} datasets={datasets} onCreated={onCreated} detail={detail} tick={tick} />}
                {tab === 'Ask Claude' && <AskView id={id} cfg={cfg} />}
                {tab === 'Snapshots & alerts' && <HistoryView id={id} a={a} cfg={cfg} applyView={setCfg} refresh={() => setTick(tick + 1)} />}
              </>
            )}
          </>
        )}
      </main>
    </div>
  )
}

function UploadButton({ onFiles }: { onFiles: (f: FileList | null) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  return (
    <>
      <input ref={ref} type="file" hidden accept=".xlsx,.xls,.xlsm,.csv,.txt" onChange={(e) => { onFiles(e.target.files); e.target.value = '' }} />
      <button className="primary" onClick={() => ref.current?.click()}>Upload port statistics (Excel / CSV)</button>
    </>
  )
}

function Welcome({ onFiles, onSample, busy }: { onFiles: (f: FileList | null) => void; onSample: () => void; busy: boolean }) {
  const [over, setOver] = useState(false)
  return (
    <div className="empty">
      <div className={`drop ${over ? 'over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); onFiles(e.dataTransfer.files) }}>
        <h2>Drop a port statistics workbook here</h2>
        <p className="muted">Vessel calls, cargo throughput, equipment, yard and revenue sheets: each sheet becomes a database table,<br />with columns from the sheet's first row. 
          Upload the same sheet again later and only the new and changed rows are written.</p>
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
          <UploadButton onFiles={onFiles} />
          <button onClick={onSample} disabled={busy}>Try sample port data</button>
        </div>
      </div>
    </div>
  )
}
