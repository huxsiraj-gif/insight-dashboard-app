import { useEffect, useRef, useState } from 'react'
import { api, type Alert, type Analysis, type Config, type Dataset, type DatasetDetail, type Row, type SavedItem } from '../api'
import { fmt, pct, share } from '../format'
import { Heatmap, Histogram, ScatterPlot } from './Charts'

// ------------------------------------------------------------------ statistics
export function StatsView({ id, a, cfg, detail }: { id: string; a: Analysis; cfg: Config; detail: DatasetDetail }) {
  const nums = a.stats.map((s) => s.column)
  const cats = detail.columns_info.filter((c) => (a.types[c.name]) === 'category').map((c) => c.name)
  const [hist, setHist] = useState(cfg.measure)
  const [x, setX] = useState(nums.find((n) => n !== cfg.measure) ?? nums[0])
  const [y, setY] = useState(cfg.measure)
  const [color, setColor] = useState<string | null>(cfg.segment_col)
  const [sc, setSc] = useState<Awaited<ReturnType<typeof api.scatter>> | null>(null)
  useEffect(() => {
    if (!x || !y) return
    api.scatter(id, cfg, x, y, color).then(setSc).catch(() => setSc(null))
  }, [id, cfg, x, y, color])

  return (
    <>
      <div className="card">
        <header><h2>Operational statistics</h2><span className="muted small">{a.kpis.rows.toLocaleString()} rows in view</span></header>
        <div className="scroll"><table>
          <thead><tr>{['Column', 'Count', 'Missing', 'Mean', 'Std dev', 'Min', 'Q1', 'Median', 'Q3', 'Max', 'Skew', 'Outliers'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{a.stats.map((s) => (
            <tr key={s.column}><td>{s.column}</td><td>{s.count}</td><td>{s.missing}</td><td>{fmt(s.mean)}</td><td>{fmt(s.std)}</td>
              <td>{fmt(s.min)}</td><td>{fmt(s.q1)}</td><td>{fmt(s.median)}</td><td>{fmt(s.q3)}</td><td>{fmt(s.max)}</td>
              <td>{s.skew == null ? '–' : s.skew.toFixed(2)}</td><td className={s.outliers ? 'warn' : undefined}>{s.outliers}</td></tr>))}</tbody>
        </table></div>
      </div>
      <div className="cols">
        <div className="card">
          <header><h2>Distribution</h2>
            <select style={{ width: 180 }} value={hist} onChange={(e) => setHist(e.target.value)}>{nums.map((n) => <option key={n}>{n}</option>)}</select></header>
          {a.histograms[hist] ? <Histogram bins={a.histograms[hist]} /> : <p className="muted">Not enough distinct values.</p>}
        </div>
        <div className="card">
          <header><h2>Correlation</h2><span className="muted small">Pearson r; blue positive, red negative</span></header>
          {a.correlations.matrix.length ? <Heatmap c={a.correlations} /> : <p className="muted">Needs two or more number columns.</p>}
        </div>
      </div>
      <div className="card">
        <header><h2>Relationship</h2>
          <span className="small muted">{sc?.r != null && <>r = {sc.r.toFixed(2)} · slope {fmt(sc.slope)} · {sc.points.length} points</>}</span></header>
        <div className="grid2" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: 12 }}>
          <label>X<select value={x} onChange={(e) => setX(e.target.value)}>{nums.map((n) => <option key={n}>{n}</option>)}</select></label>
          <label>Y<select value={y} onChange={(e) => setY(e.target.value)}>{nums.map((n) => <option key={n}>{n}</option>)}</select></label>
          <label>Colour by<select value={color ?? ''} onChange={(e) => setColor(e.target.value || null)}>
            <option value="">None</option>{cats.map((n) => <option key={n}>{n}</option>)}</select></label>
        </div>
        {sc && <ScatterPlot points={sc.points} x={x} y={y} color={color} slope={sc.slope} intercept={sc.intercept} />}
      </div>
    </>
  )
}

// ------------------------------------------------------------------ data
export function DataView({ id, cfg, a, datasets, onCreated, detail, tick }:
  { id: string; cfg: Config; a: Analysis; datasets: Dataset[]; onCreated: (d: Dataset) => void; detail: DatasetDetail; tick: number }) {
  const [hist, setHist] = useState<Awaited<ReturnType<typeof api.uploads>>>([])
  useEffect(() => { api.uploads(id).then(setHist).catch(() => setHist([])) }, [id, tick])
  const [page, setPage] = useState(0)
  const [sort, setSort] = useState<{ col?: string; desc: boolean }>({ desc: true })
  const [search, setSearch] = useState('')
  const [data, setData] = useState<{ total: number; rows: Row[] } | null>(null)
  const size = 50
  useEffect(() => {
    const t = setTimeout(() => api.rows(id, cfg, { offset: page * size, limit: size, sort: sort.col, desc: sort.desc, search })
      .then(setData).catch(() => setData(null)), 200)
    return () => clearTimeout(t)
  }, [id, cfg, page, sort, search])
  const cols = data?.rows[0] ? Object.keys(data.rows[0]) : Object.keys(a.types)
  const c = a.cleaning

  return (
    <>
      <div className="card">
        <header><h2>Rows</h2>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input placeholder="Search…" style={{ width: 200 }} value={search} onChange={(e) => { setSearch(e.target.value); setPage(0) }} />
            <span className="small muted">{data ? `${(page * size + 1).toLocaleString()}–${Math.min(data.total, (page + 1) * size).toLocaleString()} of ${data.total.toLocaleString()}` : ''}</span>
            <button disabled={page === 0} onClick={() => setPage(page - 1)}>‹</button>
            <button disabled={!data || (page + 1) * size >= data.total} onClick={() => setPage(page + 1)}>›</button>
          </div>
        </header>
        <p className="small muted" style={{ marginTop: 0 }}>
          {c.rows_in.toLocaleString()} rows loaded · {c.duplicates_removed} duplicates removed · {c.missing_filled} blanks filled ·
          {' '}{c.rows_dropped} rows dropped · {c.outliers_excluded} outliers excluded. Click a header to sort.</p>
        <div className="scroll"><table>
          <thead><tr>{cols.map((k) => (
            <th key={k} className="sort" onClick={() => setSort({ col: k, desc: sort.col === k ? !sort.desc : true })}>
              {k}{sort.col === k ? (sort.desc ? ' ↓' : ' ↑') : ''}</th>))}</tr></thead>
          <tbody>{data?.rows.map((r, i) => (
            <tr key={i}>{cols.map((k) => {
              const v = r[k]
              return <td key={k}>{v == null ? <span className="muted">–</span> : a.types[k] === 'date' ? String(v).slice(0, 10)
                : typeof v === 'number' ? fmt(v, false) : String(v)}</td>
            })}</tr>))}</tbody>
        </table></div>
      </div>
      <div className="card">
        <header><h2>Upload history</h2>
          <span className="small muted">table <code>{detail.table_name}</code>{detail.key_columns.length ? <> · key {detail.key_columns.map((k) => <code key={k}>{k} </code>)}</> : ' · no key (whole rows compared)'}</span></header>
        <div className="scroll"><table>
          <thead><tr><th>When</th><th>File</th><th>Sheet</th><th>Added</th><th>Updated</th><th>Unchanged</th><th>Deleted</th><th>New columns</th></tr></thead>
          <tbody>{hist.map((h) => (
            <tr key={h.id}><td>{new Date(h.created * 1000).toLocaleString()}</td><td>{h.file}</td><td>{h.sheet}</td>
              <td className="good">+{h.report.inserted}</td><td>{h.report.updated}</td><td className="muted">{h.report.unchanged}</td>
              <td className={h.report.deleted ? 'bad' : 'muted'}>{h.report.deleted}</td><td>{h.report.added_columns.join(', ') || '–'}</td></tr>))}
          </tbody>
        </table></div>
      </div>
      <Combine id={id} datasets={datasets} onCreated={onCreated} />
    </>
  )
}

function Combine({ id, datasets, onCreated }: { id: string; datasets: Dataset[]; onCreated: (d: Dataset) => void }) {
  const others = datasets.filter((d) => d.id !== id)
  const [other, setOther] = useState(others[0]?.id ?? '')
  const [mode, setMode] = useState<'append' | 'join'>('append')
  const [key, setKey] = useState('')
  const [how, setHow] = useState('left')
  const [err, setErr] = useState<string | null>(null)
  const me = datasets.find((d) => d.id === id)
  if (!others.length) return null
  const keys = Object.keys(me?.types ?? {})
  return (
    <div className="card">
      <header><h2>Combine with another port data table</h2></header>
      <div className="grid2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', alignItems: 'end' }}>
        <label>Port data table<select value={other} onChange={(e) => setOther(e.target.value)}>{others.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label>How<select value={mode} onChange={(e) => setMode(e.target.value as 'append' | 'join')}>
          <option value="append">Append rows</option><option value="join">Join on a key column</option></select></label>
        {mode === 'join' && <>
          <label>Key column<select value={key} onChange={(e) => setKey(e.target.value)}><option value="">Choose…</option>{keys.map((k) => <option key={k}>{k}</option>)}</select></label>
          <label>Keep<select value={how} onChange={(e) => setHow(e.target.value)}>
            <option value="left">All records of this table</option><option value="inner">Only matches</option><option value="outer">Everything</option></select></label>
        </>}
        <button className="primary" onClick={() => api.combine({ left: id, right: other, mode, key: key || undefined, how })
          .then((d) => { setErr(null); onCreated(d) }).catch((e: Error) => setErr(e.message))}>Create combined port table</button>
      </div>
      {err && <div className="error" style={{ marginTop: 8 }}>{err}</div>}
    </div>
  )
}

// ------------------------------------------------------------------ ask Claude
type Msg = { role: 'user' | 'assistant'; content: string; trace?: string }
const SUGGEST = (m: string, seg: string | null) => [
  `Which ${seg ?? 'port'} grew fastest in ${m} over the last 3 months?`,
  `What was total ${m} by quarter, by port?`,
  `Which berths or vessel types had the longest turnaround?`,
  `Is anything unusual in port operations in the latest month?`,
]

function renderMd(text: string) {
  // small renderer: tables, bullets and bold; everything else as text
  const lines = text.split('\n')
  const out: React.ReactNode[] = []
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    if (l.trim().startsWith('|') && lines[i + 1]?.match(/^\s*\|?\s*:?-{2,}/)) {
      const head = l.split('|').slice(1, -1).map((s) => s.trim())
      const body: string[][] = []
      i += 2
      while (i < lines.length && lines[i].trim().startsWith('|')) { body.push(lines[i].split('|').slice(1, -1).map((s) => s.trim())); i++ }
      i--
      out.push(<table key={i}><thead><tr>{head.map((h, j) => <th key={j}>{inline(h)}</th>)}</tr></thead>
        <tbody>{body.map((r, j) => <tr key={j}>{r.map((c, k) => <td key={k}>{inline(c)}</td>)}</tr>)}</tbody></table>)
    } else {
      out.push(<div key={i}>{l.match(/^\s*[-*] /) ? <>• {inline(l.replace(/^\s*[-*] /, ''))}</> : inline(l.replace(/^#+\s*/, '')) || ' '}</div>)
    }
  }
  return out
}
const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/).map((p, i) => p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p)

export function AskView({ id, cfg }: { id: string; cfg: Config }) {
  const [msgs, setMsgs] = useState<Msg[]>([])
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { setMsgs([]) }, [id])
  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs, busy])
  const send = async (question: string) => {
    if (!question.trim() || busy) return
    const history = msgs.map(({ role, content }) => ({ role, content }))
    setMsgs([...msgs, { role: 'user', content: question }]); setQ(''); setBusy(true)
    try {
      const r = await api.ask(id, question, cfg, history)
      const trace = r.trace.length ? `${r.trace.length} data quer${r.trace.length > 1 ? 'ies' : 'y'}: ${r.trace.map((t) => t.tool).join(', ')}` : undefined
      setMsgs((m) => [...m, { role: 'assistant', content: r.answer, trace }])
    } catch (e) {
      setMsgs((m) => [...m, { role: 'assistant', content: `⚠ ${(e as Error).message}` }])
    } finally { setBusy(false) }
  }
  return (
    <div className="card">
      <header><h2>Ask Claude about port operations</h2><span className="muted small">answers use exact figures computed on the server</span></header>
      <div className="chat">
        {!msgs.length && <div className="chips">{SUGGEST(cfg.measure, cfg.segment_col).map((s) =>
          <button key={s} className="chip" onClick={() => send(s)}>{s}</button>)}</div>}
        {msgs.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            {m.role === 'assistant' ? renderMd(m.content) : m.content}
            {m.trace && <div className="small muted" style={{ marginTop: 6 }}>{m.trace}</div>}
          </div>))}
        {busy && <div className="msg assistant muted">Analysing…</div>}
        <div ref={end} />
        <form style={{ display: 'flex', gap: 8 }} onSubmit={(e) => { e.preventDefault(); send(q) }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`e.g. Which month had the highest ${cfg.measure}, and at which port?`} />
          <button className="primary" disabled={busy || !q.trim()}>Ask</button>
        </form>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ history: snapshots, views, alerts
type Snap = { config: Config; kpis: Analysis['kpis']; insights: Analysis['insights'] }
const METRICS: Record<string, string> = { last_value: 'Latest value', change: 'Change vs previous', yoy: 'Change vs last year',
  attainment: 'Target attainment', forecast_change: 'Forecast change next period' }
const isPct = (m: string) => m !== 'last_value'

export function HistoryView({ id, a, cfg, applyView, refresh }:
  { id: string; a: Analysis; cfg: Config; applyView: (c: Config) => void; refresh: () => void }) {
  const [snaps, setSnaps] = useState<SavedItem<Snap>[]>([])
  const [views, setViews] = useState<SavedItem<Config>[]>([])
  const [cmp, setCmp] = useState<string>('')
  const [rule, setRule] = useState({ name: '', metric: 'change', op: '<', threshold: -10 })
  const load = () => {
    api.items<Snap>(id, 'snapshots').then(setSnaps).catch(() => {})
    api.items<Config>(id, 'views').then(setViews).catch(() => {})
  }
  useEffect(load, [id])
  const snap = snaps.find((s) => s.id === cmp)
  const rowsCmp: [string, number | null | undefined, number | null | undefined, boolean][] = snap ? [
    ['Total', snap.payload.kpis.total, a.kpis.total, false], ['Latest value', snap.payload.kpis.last, a.kpis.last, false],
    ['Change vs previous', snap.payload.kpis.change, a.kpis.change, true], ['vs last year', snap.payload.kpis.yoy, a.kpis.yoy, true],
    ['Forecast total', snap.payload.kpis.forecast_total, a.kpis.forecast_total, false], ['Attainment', snap.payload.kpis.attainment, a.kpis.attainment, true],
  ] : []
  const addRule = async () => {
    await api.addAlert(id, { ...rule, name: rule.name || `${METRICS[rule.metric]} ${rule.op} ${rule.threshold}${isPct(rule.metric) ? '%' : ''}`,
      threshold: isPct(rule.metric) ? rule.threshold / 100 : rule.threshold })
    refresh()
  }
  return (
    <>
      <div className="cols">
        <div className="card">
          <header><h2>Snapshots</h2>
            <button onClick={async () => {
              const name = prompt('Snapshot name', `${a.kpis.last_label ?? 'Snapshot'} – ${new Date().toLocaleDateString()}`)
              if (name) { await api.addItem<Snap>(id, 'snapshots', name, { config: cfg, kpis: a.kpis, insights: a.insights }); load() }
            }}>Save snapshot</button></header>
          <p className="small muted">A snapshot records today's port figures so you can compare after new statistics are uploaded.</p>
          <ItemList items={snaps} onPick={(s) => setCmp(s.id)} picked={cmp} onDelete={(s) => api.deleteItem(s.id).then(load)} />
          {snap && (
            <table style={{ marginTop: 12 }}>
              <thead><tr><th>Metric</th><th>{snap.name}</th><th>Now</th><th>Change</th></tr></thead>
              <tbody>{rowsCmp.map(([k, then, now, isP]) => (
                <tr key={k}><td>{k}</td><td>{isP ? pct(then) : fmt(then)}</td><td>{isP ? pct(now) : fmt(now)}</td>
                  <td>{isP ? (then != null && now != null ? `${((now - then) * 100).toFixed(1)} pts` : '–') : pct(then != null && now != null && then !== 0 ? (now - then) / Math.abs(then) : null)}</td></tr>))}</tbody>
            </table>)}
        </div>
        <div className="card">
          <header><h2>Saved views</h2>
            <button onClick={async () => {
              const name = prompt('View name', `${cfg.agg} of ${cfg.measure} by ${cfg.period}`)
              if (name) { await api.addItem<Config>(id, 'views', name, cfg); load() }
            }}>Save current view</button></header>
          <p className="small muted">Saves the sidebar settings: port KPI, filters, performance target and cleaning.</p>
          <ItemList items={views} onPick={(v) => applyView(v.payload)} onDelete={(v) => api.deleteItem(v.id).then(load)} />
        </div>
      </div>
      <div className="card">
        <header><h2>Alerts</h2><span className="muted small">checked every time port data or filters change</span></header>
        <div className="grid2" style={{ gridTemplateColumns: '2fr 2fr 80px 1fr auto', alignItems: 'end' }}>
          <label>Name<input value={rule.name} placeholder="optional" onChange={(e) => setRule({ ...rule, name: e.target.value })} /></label>
          <label>When<select value={rule.metric} onChange={(e) => setRule({ ...rule, metric: e.target.value })}>
            {Object.entries(METRICS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label>is<select value={rule.op} onChange={(e) => setRule({ ...rule, op: e.target.value })}><option>{'<'}</option><option>{'>'}</option></select></label>
          <label>{isPct(rule.metric) ? 'Threshold (%)' : 'Threshold'}<input type="number" value={rule.threshold} onChange={(e) => setRule({ ...rule, threshold: Number(e.target.value) })} /></label>
          <button className="primary" onClick={addRule}>Add alert</button>
        </div>
        <table style={{ marginTop: 12 }}>
          <thead><tr><th>Alert</th><th>Current value</th><th>Status</th><th /></tr></thead>
          <tbody>{a.alerts.map((r: Alert) => (
            <tr key={r.id}><td>{r.name}</td><td>{isPct(r.metric) ? pct(r.value) : fmt(r.value)}</td>
              <td><span className={`badge ${r.fired ? 'fired' : ''}`}>{r.fired ? 'Triggered' : r.value == null ? 'No data' : 'OK'}</span></td>
              <td><button className="ghost" onClick={() => api.deleteItem(r.id).then(refresh)}>✕</button></td></tr>))}
            {!a.alerts.length && <tr><td colSpan={4} className="muted">No alerts yet.</td></tr>}</tbody>
        </table>
      </div>
    </>
  )
}

function ItemList<T>({ items, onPick, onDelete, picked }: { items: SavedItem<T>[]; onPick: (i: SavedItem<T>) => void; onDelete: (i: SavedItem<T>) => void; picked?: string }) {
  if (!items.length) return <p className="muted small">None saved yet.</p>
  return (
    <table><tbody>{items.map((it) => (
      <tr key={it.id} style={picked === it.id ? { fontWeight: 600 } : undefined}>
        <td><button className="ghost" style={{ padding: 0 }} onClick={() => onPick(it)}>{it.name}</button></td>
        <td className="muted small">{new Date(it.created * 1000).toLocaleString()}</td>
        <td><button className="ghost" onClick={() => onDelete(it)}>✕</button></td>
      </tr>))}</tbody></table>
  )
}

export { share }
