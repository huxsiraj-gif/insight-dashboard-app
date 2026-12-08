import { useCallback, useEffect, useRef, useState } from 'react'
import { api, type Analysis, type AuthStatus, type User, type Config, type Dataset, type DatasetDetail, type ImportPreview } from './api'
import { ImportDialog } from './components/ImportDialog'
import { AskView, DataView, HistoryView, StatsView } from './components/Panels'
import { ForecastView, Overview, TargetsView } from './components/Views'
import { WhatIfView } from './components/WhatIfView'
import { OurPorts } from './components/OurPorts'
import { PortView, Skeleton, loadPort, portKey, type PortSettings } from './components/PortView'
import { SettingsView } from './components/Settings'
import { SignOutDialog } from './components/SignOut'
import { Icon } from './components/Icon'
import { HelpView } from './components/Help'
import { StatusBanners, Toaster } from './components/Feedback'
import { TABS, TABS_FOR_KEYS, type Tab } from './pages'
import { ACCENTS, ago, resolvedMode, toast, usePrefs, type Prefs } from './prefs'
import { LoginArt } from './components/LoginArt'
import { Home, Welcome, type Readout, type WelcomeChip } from './components/Home'
import { Search, type SearchItem } from './components/Search'
import { fmt, pct } from './format'

const ICONS: Record<Tab, string> = {
  'Port operations': 'ship', 'Our ports': 'anchor', 'Traffic & throughput': 'bars', 'Traffic forecast': 'trend', 'Performance targets': 'target',
  'Capacity scenarios': 'sliders', 'Operational statistics': 'stats', 'Port data': 'table', 'Ask Claude': 'chat',
  'Snapshots & alerts': 'bell', Settings: 'gear', Help: 'help',
}
// pages that use the general analysis (forecast, targets, statistics); the others do not wait for it
const NEEDS_ANALYSIS = new Set<string>(['Traffic & throughput', 'Traffic forecast', 'Performance targets', 'Operational statistics', 'Port data', 'Snapshots & alerts'])

function defaults(d: DatasetDetail, period: Prefs['period']): Config {
  const s = d.suggested
  return {
    date_col: s.date_col, measure: s.measure ?? '', agg: 'sum', period, horizon: 6, model: 'auto',
    segment_col: s.segment_col, filters: {}, exclude_outliers: false,
    target: s.target_col ? { mode: 'column', growth: 0.1, value: 0, column: s.target_col }
      : { mode: s.date_col ? 'yoy' : 'none', growth: 0.1, value: 0, column: null },
    cleaning: { types: {}, drop_duplicates: false, missing: 'keep' },
  }
}
const cfgKey = (id: string) => `insight:cfg:${id}`

export default function App() {
  const [auth, setAuth] = useState<AuthStatus | null>(null)
  const [waited, setWaited] = useState(0)   // seconds spent waiting for a sleeping server
  const [failed, setFailed] = useState(false)
  const checkAuth = useCallback(async () => {
    // the server sleeps after a quiet period: keep showing our own start screen until it answers.
    // A waking server can hold a request open for a long time, so each try gives up after 10 s.
    const t0 = Date.now()
    setFailed(false); setWaited(0)
    const tick = setInterval(() => setWaited(Math.round((Date.now() - t0) / 1000)), 1000)
    try {
      while (Date.now() - t0 < 180_000) {
        const ctl = new AbortController()
        const stop = setTimeout(() => ctl.abort(), 10_000)
        try { setAuth(await api.authStatus(ctl.signal)); return } catch { /* still starting */ } finally { clearTimeout(stop) }
        await new Promise((r) => setTimeout(r, 1500))
      }
      setFailed(true)
    } finally { clearInterval(tick) }
  }, [])
  useEffect(() => {
    checkAuth()
    const onLost = () => setAuth((a) => a ? { ...a, authenticated: false } : a)
    window.addEventListener('insight:unauthorized', onLost)
    return () => window.removeEventListener('insight:unauthorized', onLost)
  }, [checkAuth])

  if (!auth) return (
    <div className="login"><div className="splash">
      <img src="/favicon.svg" alt="" width={56} height={56} />
      <b>MPL Port Insights</b>
      <span className="small muted">Maldives Ports Limited</span>
      {failed ? <>
        <span className="small">The port server did not answer. Check your connection.</span>
        <button className="primary" onClick={checkAuth}>Try again</button>
      </> : <>
        <span className="spinner" />
        {waited >= 3 && <span className="small muted" style={{ textAlign: 'center' }}>Waking the port server after a quiet period… {waited}s
          <br />This takes about a minute; it is quick again once awake.</span>}
      </>}
    </div></div>)
  if (!auth.configured) return <div className="login"><div className="login-card"><h1>MPL Port Insights</h1>
    <p className="error">This server is locked: set APP_PASSWORD in its environment settings, then restart it.</p></div></div>
  if (auth.required && !auth.authenticated) return <Login accounts={!!auth.accounts} onDone={checkAuth} />
  return <Dashboard canLogout={auth.required} me={auth.user ?? null} onSignedOut={checkAuth}
    onLogout={() => api.logout().finally(checkAuth)} />
}

function Login({ accounts, onDone }: { accounts: boolean; onDone: () => void }) {
  const [user, setUser] = useState(() => localStorage.getItem('insight:username') ?? '')
  const [pw, setPw] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [ok, setOk] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null)
    try {
      await api.login(user, pw); if (accounts) localStorage.setItem('insight:username', user.trim().toLowerCase())
      setOk(true); setTimeout(onDone, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 500 : 1600)
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  if (ok) return (
    <div className="auth-ok v2" role="status">
      <div className="okc-grid" aria-hidden="true" />
      <svg className="okc-art" viewBox="0 0 240 240" aria-hidden="true">
        <defs>
          <radialGradient id="okcSweep" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(120 120) scale(110)">
            <stop offset="0" stopColor="#38bdf8" stopOpacity=".45" /><stop offset="1" stopColor="#38bdf8" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="okcRing" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#38bdf8" /><stop offset="1" stopColor="#2dd4bf" /></linearGradient>
        </defs>
        <circle cx="120" cy="120" r="108" className="okc-ring r3" /><circle cx="120" cy="120" r="80" className="okc-ring r2" />
        <path d="M120 6v24M120 210v24M6 120h24M210 120h24" className="okc-ticks" />
        <g className="okc-sweep"><path d="M120 120 L120 10 A110 110 0 0 1 215 65 Z" fill="url(#okcSweep)" /></g>
        <circle cx="120" cy="120" r="52" className="okc-lock" stroke="url(#okcRing)" />
        <circle cx="120" cy="120" r="40" className="okc-core" />
        <path d="M102 121l12 12 26-28" className="okc-tick" />
      </svg>
      <b>Access verified</b>
      <ul className="okc-log" aria-hidden="true">
        <li><i />Credentials checked</li><li><i />Loading port data</li><li><i />Opening the dashboard</li>
      </ul>
      <div className="okc-bar" aria-hidden="true"><i /></div>
      <span className="sr-only">Opening the dashboard…</span>
    </div>
  )
  return (
    <div className="auth">
      <LoginArt />
      <div className="auth-side">
      <form className="auth-card" onSubmit={submit}>
        <div className="auth-logo"><img src="/favicon.svg" alt="" width={44} height={44} /></div>
        <div className="auth-brand"><b>MPL Port Insights</b><span>Maldives Ports Limited</span></div>
        <span className="auth-kicker"><i />Secure access</span>
        <h1>Sign in</h1>
        {accounts && <>
          <label className="small" htmlFor="user">Username</label>
          <input id="user" autoFocus={!user} autoComplete="username" autoCapitalize="none" value={user} onChange={(e) => setUser(e.target.value)} />
        </>}
        <label className="small" htmlFor="pw">{accounts ? 'Password' : 'Shared password'}</label>
        <input id="pw" type="password" autoFocus={!accounts || !!user} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        {!accounts && <p className="auth-help" style={{ margin: 0 }}>No user accounts yet. An administrator signs in with the shared
          password, then adds people in Settings → Users.</p>}
        {err && <div className="error">{err}</div>}
        <button className="auth-btn" type="submit" disabled={busy || !pw || (accounts && !user.trim())}><span>{busy ? 'Signing in…' : 'Sign in'}</span><Icon name="arrow" size={18} /></button>
        {accounts && <p className="auth-help">Forgotten your password? Ask an administrator to reset it in Settings → Users.</p>}
      </form>
      <footer className="auth-foot"><img src="/favicon.svg" alt="" width={22} height={22} />
        <span>Maldives Ports Limited · internal use only</span></footer>
      </div>
    </div>
  )
}

function Dashboard({ canLogout, onLogout, me, onSignedOut }: { canLogout: boolean; onLogout: () => void; me: User | null; onSignedOut: () => void }) {
  const [prefs, setPrefs] = usePrefs()
  const [datasets, setDatasets] = useState<Dataset[] | null>(null)
  const [id, setId] = useState<string | null>(() => localStorage.getItem('insight:ds'))
  const [detail, setDetail] = useState<DatasetDetail | null>(null)
  const [cfg, setCfg] = useState<Config | null>(null)
  const [ps, setPs] = useState<PortSettings | null>(null)
  const [a, setA] = useState<Analysis | null>(null)
  const [aKey, setAKey] = useState('')
  const [tab, setTab] = useState<Tab>(() => {
    const want = prefs.startPage === 'last' ? localStorage.getItem('insight:tab') : prefs.startPage
    return (TABS as readonly string[]).includes(want ?? '') ? want as Tab : 'Port operations'
  })
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [tick, setTick] = useState(0)
  const [navOpen, setNavOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem('insight:nav') === 'collapsed')
  useEffect(() => { localStorage.setItem('insight:nav', collapsed ? 'collapsed' : 'open') }, [collapsed])
  const [searching, setSearching] = useState(false)
  const [outAsk, setOutAsk] = useState(false)
  const [home, setHome] = useState(() => sessionStorage.getItem('insight:home') !== 'seen')
  useEffect(() => { if (!home) sessionStorage.setItem('insight:home', 'seen') }, [home])
  const [welcome, setWelcome] = useState(false)
  const [chips, setChips] = useState<WelcomeChip[]>([])
  const [readouts, setReadouts] = useState<Readout[]>([])
  const leftHome = useCallback(() => {
    if (localStorage.getItem('insight:welcome') === 'off' || sessionStorage.getItem('insight:welcome')) return
    sessionStorage.setItem('insight:welcome', 'shown'); setWelcome(true)
  }, [])

  useEffect(() => { localStorage.setItem('insight:tab', TABS.includes(tab) ? tab : 'Port operations') }, [tab])
  // with exactly one table, use it without asking
  useEffect(() => { if (!id && datasets?.length === 1) setId(datasets[0].id) }, [id, datasets])
  const reloadList = useCallback(() => api.list().then(setDatasets).catch((e: Error) => setErr(e.message)), [])
  useEffect(() => { reloadList() }, [reloadList])

  // table changes: load its details and restore its settings
  useEffect(() => {
    setDetail(null); setCfg(null); setA(null); setAKey('')
    if (!id) { setPs(null); localStorage.removeItem('insight:ds'); return }
    localStorage.setItem('insight:ds', id)
    setPs(loadPort(id))
    api.get(id).then((d) => {
      setDetail(d)
      const saved = localStorage.getItem(cfgKey(id))
      setCfg(saved ? { ...defaults(d, prefs.period), ...JSON.parse(saved) } : defaults(d, prefs.period))
    }).catch(() => setId(null))
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (id && cfg) localStorage.setItem(cfgKey(id), JSON.stringify(cfg)) }, [id, cfg])
  useEffect(() => { if (id && ps) localStorage.setItem(portKey(id), JSON.stringify(ps)) }, [id, ps])
  // live figures for the welcome window: the latest period of the open table
  useEffect(() => {
    if (!welcome || !id || !cfg || !ps) return
    api.port(id, { filters: cfg.filters, period: 'month', roles: ps.roles, berths: ps.berths, cleaning: cfg.cleaning }).then((r) => {
      const k = Object.fromEntries(r.kpis.map((x) => [x.key, x]))
      const out: WelcomeChip[] = []
      const last = k.calls?.last_label
      if (k.calls?.last != null) out.push({ icon: 'ship', hue: '#2f80ed', text: `${fmt(k.calls.last, false)} vessel calls · ${last}` })
      const ip = r.calls?.in_port?.Container
      const v = ip?.filter((x) => x != null).slice(-1)[0]
      if (v != null) out.push({ icon: 'anchor', hue: '#10b981', text: `${fmt(v)} container vessels in port a day` })
      if (k.teu?.last != null) out.push({ icon: 'bars', hue: '#f59e0b', text: `${fmt(k.teu.last, false)} TEU · ${k.teu.last_label}` })
      if (k.turn_cont_h?.last != null) out.push({ icon: 'trend', hue: '#8b5cf6', text: `${(k.turn_cont_h.last / 24).toFixed(1)} days median port time` })
      setChips(out)
    }).catch(() => {})
  }, [welcome, id, cfg, ps])

  // live readouts for Home: the latest month of the open table
  useEffect(() => {
    if (!home || !id || !cfg || !ps) return
    api.port(id, { filters: cfg.filters, period: 'month', roles: ps.roles, berths: ps.berths, cleaning: cfg.cleaning }).then((r) => {
      const out: Readout[] = []
      for (const key of ['calls', 'teu', 'tonnes', 'turn_cont_h']) {
        const k = r.kpis.find((x) => x.key === key)
        if (!k || k.last == null) continue
        const value = k.unit === 'h' ? (k.last >= 48 ? `${(k.last / 24).toFixed(1)} d` : `${fmt(k.last)} h`) : fmt(k.last)
        const tone = k.change == null || k.up_good == null ? undefined : (k.change >= 0) === k.up_good ? 'good' as const : 'bad' as const
        out.push({ label: key === 'turn_cont_h' ? 'Container port time' : k.label, value,
          sub: `${k.last_label}${k.change != null ? ` · ${pct(k.change)} on last month` : ''}`, tone })
      }
      setReadouts(out)
    }).catch(() => setReadouts([]))
  }, [home, id, cfg, ps])

  // general analysis: only when a page needs it, and only once per settings change
  const key = id && cfg ? `${id}|${tick}|${JSON.stringify(cfg)}` : ''
  useEffect(() => {
    if (!id || !cfg || !cfg.measure || !NEEDS_ANALYSIS.has(tab) || key === aKey) return
    setBusy(true)
    const t = setTimeout(() => {
      api.analyze(id, cfg).then((r) => { setA(r); setAKey(key); setErr(null) })
        .catch((e: Error) => setErr(e.message)).finally(() => setBusy(false))
    }, 150)
    return () => { clearTimeout(t); setBusy(false) }
  }, [id, cfg, tab, key, aKey])

  const go = useCallback((t: Tab) => { setTab(t); setHome((h) => { if (h) leftHome(); return false }); setNavOpen(false); window.scrollTo(0, 0) }, [leftHome])

  // phone and browser Back button: each page (and Home) is a history entry, and an open
  // menu, search, dialog or welcome window is closed by Back before leaving the page
  const view = home ? 'home' : tab
  const overlay = navOpen || searching || outAsk || welcome
  const popping = useRef(false)      // the change came from Back/Forward: do not record it again
  const skipPop = useRef(false)      // we stepped back ourselves to drop an overlay entry
  const overlayRef = useRef(overlay)
  const viewRef = useRef(view); viewRef.current = view
  useEffect(() => {
    if (popping.current) { popping.current = false; return }
    const st = window.history.state as { v?: string; o?: number } | null
    // leaving a page from an open menu or search: the new page takes the place of that overlay entry
    if (st?.v === undefined || st.o) window.history.replaceState({ v: view }, '')
    else if (st.v !== view) window.history.pushState({ v: view }, '')
  }, [view])
  useEffect(() => {
    const was = overlayRef.current; overlayRef.current = overlay
    const st = window.history.state as { v?: string; o?: number } | null
    if (overlay && !was && !st?.o) window.history.pushState({ v: view, o: 1 }, '')
    else if (!overlay && was && st?.o) { skipPop.current = true; window.history.back() }
  }, [overlay]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      if (skipPop.current) { skipPop.current = false; return }
      if (overlayRef.current) {
        overlayRef.current = false
        setNavOpen(false); setSearching(false); setOutAsk(false); setWelcome(false)
      }
      const v = (e.state as { v?: string } | null)?.v
      if (!v || v === viewRef.current) return
      popping.current = true
      if (v === 'home') setHome(true)
      else if ((TABS as readonly string[]).includes(v)) { setTab(v as Tab); setHome(false) }
      window.scrollTo(0, 0)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // keyboard shortcuts: 1–9 pages, "," settings, "?" help, "d" light/dark
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearching((v) => !v); return }
      if (e.key === '/' && !el.closest('input, textarea, select, [contenteditable="true"]')) { e.preventDefault(); setSearching(true); return }
      if ((e.ctrlKey || e.metaKey) && e.key === 'b') { e.preventDefault(); setCollapsed((v) => !v); return }
      if (e.ctrlKey || e.metaKey || e.altKey || el.closest('input, textarea, select, [contenteditable="true"]')) return
      const n = Number(e.key)
      if (n >= 1 && n <= TABS_FOR_KEYS.length) go(TABS_FOR_KEYS[n - 1])
      else if (e.key === ',') go('Settings')
      else if (e.key === '?') go('Help')
      else if (e.key === 'd' || e.key === 'D') {
        const next = resolvedMode(prefs) === 'dark' ? 'light' : 'dark'
        setPrefs({ mode: next }); toast(`${next === 'dark' ? 'Dark' : 'Light'} mode`, 'info')
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, prefs, setPrefs])

  const onCreated = (d: Dataset) => { reloadList(); setId(d.id); go('Port operations'); toast(`Added "${d.name}"`) }
  const [pending, setPending] = useState<ImportPreview | null>(null)
  const [db, setDb] = useState<{ dialect: string; database: string; host: string | null } | null>(null)
  useEffect(() => { api.database().then(setDb).catch(() => {}) }, [])
  const upload = async (files: FileList | null) => {
    if (!files?.length) return
    setBusy(true); setErr(null)
    try { setPending(await api.importPreview(files[0])) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const imported = (table: string) => {
    setPending(null); reloadList(); toast('Imported to the database')
    if (table === id) { setTick((t) => t + 1); api.get(table).then(setDetail) } else setId(table)
    go('Port operations')
  }
  const remove = async () => {
    if (!id || !confirm(`Delete the table "${detail?.table_name ?? id}" from the database, with all its records and saved items?`)) return
    try { await api.remove(id); setId(null); reloadList(); toast('Table deleted') }
    catch (e) { toast((e as Error).message, 'bad') }
  }
  const filters = cfg ? Object.entries(cfg.filters).filter(([, v]) => v.length) : []
  const dataPage = tab !== 'Settings' && tab !== 'Help' && tab !== 'Our ports'
  const loading = datasets === null

  const PORT_TABS: [string, string, string, string][] = [
    ['overview', 'Overview', 'ship', 'KPI tiles, chart by period, all insights'],
    ['unload', 'Throughput', 'bars', 'year to date, yearly, monthly TEU volume, TEU per call, quarterly, unloading and loading, freight tonnes'],
    ['turn', 'Turnaround', 'trend', 'time in port, port time, handling rate TEU an hour, call size, stay, longest stays, agents'],
    ['sizes', 'Container sizes', 'table', '20ft 40ft 45ft boxes by agent and month'],
    ['calls', 'Call patterns', 'anchor', 'seasonal, weekday, hour, how often vessels return, vessels in port, most frequent vessels'],
    ['breakdowns', 'By agent, port & more', 'stats', 'vessel agent, port type, cargo class, import export'],
    ['checks', 'Data checks', 'help', 'no departure, departs before arrival, stays over 30 days'],
  ]
  const searchItems: SearchItem[] = [
    { id: 'home', label: 'Home', group: 'Pages', icon: 'home', hint: 'all sections', run: () => setHome(true) },
    ...TABS.map((t) => ({ id: `p-${t}`, label: t, group: 'Pages', icon: ICONS[t], run: () => go(t) })),
    ...PORT_TABS.map(([k, l, ic, keys]) => ({ id: `pt-${k}`, label: l, group: 'Port operations', icon: ic, hint: `Port operations → ${l}`, keys,
      run: () => { localStorage.setItem('insight:port-tab', k); window.dispatchEvent(new CustomEvent('insight:port-tab', { detail: k })); go('Port operations') } })),
    ...['Port data', 'Column roles', 'Analysis', 'Appearance', 'Preferences', 'My account', 'Users', 'About'].map((sec) => ({
      id: `s-${sec}`, label: sec, group: 'Settings', icon: 'gear', hint: `Settings → ${sec}`,
      keys: sec === 'Port data' ? 'upload import table excel csv' : sec === 'Users' ? 'add people password reset' : sec === 'About' ? 'version what is new changelog' : sec === 'Appearance' ? 'theme colour dark light density' : '',
      run: () => { sessionStorage.setItem('insight:settings', sec); window.dispatchEvent(new CustomEvent('insight:settings', { detail: sec })); go('Settings') } })),
    { id: 'a-mode', label: resolvedMode(prefs) === 'dark' ? 'Switch to light mode' : 'Switch to dark mode', group: 'Actions', icon: resolvedMode(prefs) === 'dark' ? 'sun' : 'moon', keys: 'theme dark light',
      run: () => setPrefs({ mode: resolvedMode(prefs) === 'dark' ? 'light' : 'dark' }) },
    { id: 'a-nav', label: collapsed ? 'Expand the sidebar' : 'Collapse the sidebar', group: 'Actions', icon: 'sidebar', hint: 'Ctrl+B', keys: 'menu navigation', run: () => setCollapsed((v) => !v) },
    ...(id && cfg ? [{ id: 'a-xlsx', label: 'Download Excel report', group: 'Actions', icon: 'download', keys: 'export',
      run: () => { toast('Preparing Excel report…', 'info'); api.download(id, 'xlsx', cfg).catch((e: Error) => setErr(e.message)) } }] : []),
    ...(canLogout ? [{ id: 'a-out', label: 'Sign out', group: 'Actions', icon: 'logout', keys: 'log out', run: () => signOut() }] : []),
  ]
  const signOut = () => { setSearching(false); setOutAsk(true) }
  const outDlg = outAsk && <SignOutDialog me={me} onCancel={() => setOutAsk(false)}
    onConfirm={() => { toast('Signed out', 'info'); sessionStorage.removeItem('insight:home'); onLogout() }} />
  if (home) return (<><Toaster />{outDlg}{searching && <Search items={searchItems} onClose={() => setSearching(false)} />}<Home name={me && canLogout && !me.shared ? me.name : null} go={go} readouts={readouts} onLogout={canLogout ? signOut : null}
    role={me && canLogout ? (me.shared ? 'Shared password' : me.role_label) : null} /></>)

  return (
    <div className={`shell ${collapsed ? 'collapsed' : ''}`}>
      {searching && <Search items={searchItems} onClose={() => setSearching(false)} />}
      <Toaster />
      {outDlg}
      {welcome && <Welcome chips={chips} onClose={(forever) => { setWelcome(false); if (forever) localStorage.setItem('insight:welcome', 'off') }} />}
      {pending && <ImportDialog preview={pending} datasets={datasets ?? []} onClose={() => setPending(null)} onDone={imported} />}
      <nav className={`nav ${navOpen ? 'open' : ''}`}>
        <div className="brand">
          <span className="brand-tile"><img src="/favicon.svg" alt="" width={30} height={30} /></span>
          <div><b>MPL Port Insights</b><span>Maldives Ports Limited</span></div>
          <button className="ghost quick-mode" aria-label="Switch light or dark" title="Switch light or dark"
            onClick={() => setPrefs({ mode: resolvedMode(prefs) === 'dark' ? 'light' : 'dark' })}>
            <Icon name={resolvedMode(prefs) === 'dark' ? 'sun' : 'moon'} /></button>
          <button className="ghost menu" aria-label="Menu" onClick={() => setNavOpen(!navOpen)}><Icon name="menu" /></button>
        </div>
        <div className="nav-tools">
          <div className={`account crew r-${me && canLogout ? (me.shared ? 'shared' : me.role) : 'open'}`}>
            <span className="avatar">
              {me && canLogout && !me.shared && me.name.trim()
                ? me.name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')
                : <Icon name="user" size={16} />}
              {me && canLogout && <i className="crew-dot" aria-hidden="true" />}
            </span>
            <button className="who" title="My account" onClick={() => { sessionStorage.setItem('insight:settings', 'My account'); window.dispatchEvent(new CustomEvent('insight:settings', { detail: 'My account' })); go('Settings') }}>
              <b title={me && canLogout ? me.name : undefined}>{me && canLogout ? me.name : 'Open access'}</b>
              <span className="crew-role">{me && canLogout ? (me.shared ? 'Shared password' : me.role_label + (me.role === 'viewer' && me.locations?.length ? ` · ${me.locations.length === 1 ? me.locations[0] : `${me.locations.length} locations`}` : '')) : 'No password set'}</span></button>
            {canLogout
              ? <button className="ghost signout" title="Sign out" aria-label="Sign out" onClick={signOut}>
                  <Icon name="logout" size={16} /></button>
              : <span className="small muted" title="Set APP_PASSWORD on the server to require sign-in">—</span>}
          </div>
          <div className="appearance-quick look">
            <div className="look-row">
              <span className="look-l">Mode</span>
              <div className="segmented icons" role="group" aria-label="Mode">
                {([['system', 'auto', 'Match device'], ['light', 'sun', 'Light'], ['dark', 'moon', 'Dark']] as const).map(([m, ic, label]) => (
                  <button key={m} className={prefs.mode === m ? 'on' : ''} title={label} aria-label={label} aria-pressed={prefs.mode === m} onClick={() => setPrefs({ mode: m })}>
                    <Icon name={ic} size={15} /></button>))}
              </div>
            </div>
            <div className="look-row">
              <span className="look-l">Theme</span>
              <div className="dots" role="group" aria-label="Colour theme">
                {ACCENTS.map((a) => (
                  <button key={a.id} title={a.name} aria-label={a.name} aria-pressed={prefs.accent === a.id} className={prefs.accent === a.id ? 'on' : ''}
                    style={{ ['--dot' as string]: resolvedMode(prefs) === 'dark' ? a.dark : a.light }} onClick={() => setPrefs({ accent: a.id })} />))}
              </div>
            </div>
          </div>
        </div>
        <div className="nav-items">
          <button title="Home" onClick={() => { setHome(true); setNavOpen(false) }}><Icon name="home" /><span>Home</span></button>
          {TABS.filter((t) => t !== 'Settings' && t !== 'Help').map((t) => (
            <button key={t} className={t === tab ? 'on' : ''} title={t} onClick={() => go(t)}><Icon name={ICONS[t]} /><span>{t}</span></button>))}
          <span className="nav-spacer" />
          <button className={tab === 'Help' ? 'on' : ''} title="Help" onClick={() => go('Help')}><Icon name="help" /><span>Help</span></button>
          <button className={tab === 'Settings' ? 'on' : ''} title="Settings" onClick={() => go('Settings')}><Icon name="gear" /><span>Settings</span></button>
          <span className="nav-version small">v{__APP_VERSION__}</span>
        </div>
      </nav>

      <main className="main">
        <StatusBanners />
        <header className="appbar">
          <button className="ghost nav-toggle" title={collapsed ? 'Expand the sidebar (Ctrl+B)' : 'Collapse the sidebar (Ctrl+B)'} aria-label="Toggle the sidebar"
            aria-pressed={collapsed} onClick={() => setCollapsed((v) => !v)}><Icon name="sidebar" size={20} /></button>
          <div className="title">
            <span className="crumb">MPL Port Insights <span>/</span> <b>{tab}</b></span>
            <h1><Icon name={ICONS[tab]} size={24} />{tab}</h1>
            {dataPage && detail && <span className="small muted">{detail.name} · by {cfg?.period ?? 'month'} · updated {ago(detail.updated)}</span>}
          </div>
          <span className="spacer" />
          <button className="search-btn" onClick={() => setSearching(true)} aria-label="Search (Ctrl+K)"><Icon name="search" size={16} /><span>Search…</span><kbd>Ctrl K</kbd></button>
          {busy && <span className="spinner" title="Updating" />}
          {dataPage && id && cfg && <>
            <button onClick={() => { toast('Preparing Excel report…', 'info'); api.download(id, 'xlsx', cfg).catch((e: Error) => setErr(e.message)) }}><Icon name="download" />Excel report</button>
            <button className="hide-sm" onClick={() => window.print()}>Print</button>
          </>}
        </header>
        {dataPage && filters.length > 0 && cfg && (
          <div className="chips filterbar">
            <span className="small muted">Filtered:</span>
            {filters.map(([c, v]) => (
              <button key={c} className="chip on" title="Remove filter" onClick={() => { const f = { ...cfg.filters }; delete f[c]; setCfg({ ...cfg, filters: f }) }}>
                {c}: {v.length > 2 ? `${v.length} selected` : v.join(', ')} ✕</button>))}
            <button className="chip" onClick={() => go('Settings')}>Edit filters</button>
          </div>
        )}
        {a?.alerts.some((x) => x.fired) && dataPage && (
          <div className="error">⚑ {a.alerts.filter((x) => x.fired).map((x) => x.name).join(' · ')}</div>)}
        {err && <div className="error">{err}</div>}

        {tab === 'Settings' ? (
          <SettingsView datasets={datasets ?? []} id={id} setId={setId} detail={detail} cfg={cfg} setCfg={setCfg} ps={ps} setPs={setPs}
            db={db} onFiles={upload} onSample={() => { setBusy(true); api.sample().then(onCreated).catch((e: Error) => toast(e.message, 'bad')).finally(() => setBusy(false)) }}
            onDelete={remove} busy={busy} prefs={prefs} setPrefs={setPrefs} canLogout={canLogout} onLogout={signOut} me={me} onSignedOut={onSignedOut} />
        ) : tab === 'Help' ? <HelpView />
        : tab === 'Our ports' ? <OurPorts id={id} cfg={cfg} ps={ps} setCfg={setCfg} openPortOps={() => go('Port operations')} openSettings={() => go('Settings')} />
        : loading || (id && (!cfg || !detail || !ps)) ? <Skeleton /> : !id ? (
          <div className="empty card">
            <img src="/favicon.svg" alt="" width={56} height={56} />
            <h2>{datasets?.length ? 'Choose a port data table' : 'No port data yet'}</h2>
            <p className="muted">{datasets?.length ? 'Pick which table to analyse in Settings.'
              : 'Upload your port statistics workbook (vessel calls, cargo throughput, equipment, yard, revenue) in Settings.'}</p>
            <button className="primary" onClick={() => go('Settings')}>Open Settings</button>
          </div>
        ) : cfg && detail && ps && (
          <>
            {tab === 'Port operations' && <PortView id={id} cfg={cfg} ps={ps} openSettings={() => go('Settings')} />}
            {tab === 'Capacity scenarios' && <WhatIfView id={id} cfg={cfg} detail={detail} />}
            {tab === 'Ask Claude' && <AskView id={id} cfg={cfg} />}
            {NEEDS_ANALYSIS.has(tab) && !a && <Skeleton tiles={4} />}
            {a && (
              <>
                {tab === 'Traffic & throughput' && <Overview a={a} />}
                {tab === 'Traffic forecast' && <ForecastView a={a} />}
                {tab === 'Performance targets' && <TargetsView a={a} />}
                {tab === 'Operational statistics' && <StatsView id={id} a={a} cfg={cfg} detail={detail} />}
                {tab === 'Port data' && <DataView id={id} cfg={cfg} a={a} datasets={datasets ?? []} onCreated={onCreated} detail={detail} tick={tick} />}
                {tab === 'Snapshots & alerts' && <HistoryView id={id} a={a} cfg={cfg} applyView={setCfg} refresh={() => setTick(tick + 1)} />}
              </>
            )}
          </>
        )}
      </main>
    </div>
  )
}
