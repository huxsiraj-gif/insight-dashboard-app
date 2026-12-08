import { useEffect, useRef, useState } from 'react'
import { api, type Alert, type Analysis, type Config, type Dataset, type DatasetDetail, type Row, type SavedItem, type Stat } from '../api'
import { fmt, pct, share } from '../format'
import { Heatmap, Histogram, ScatterPlot } from './Charts'
import { Icon } from './Icon'
import { ago } from '../prefs'

// ------------------------------------------------------------------ statistics
const skewWord = (k: number | null) => k == null ? '–' : Math.abs(k) < 0.5 ? 'balanced' : k > 0 ? (k > 1 ? 'long right tail' : 'right lean') : (k < -1 ? 'long left tail' : 'left lean')
const rWord = (r: number) => { const m = Math.abs(r); return `${m >= 0.7 ? 'strong' : m >= 0.4 ? 'moderate' : m >= 0.2 ? 'weak' : 'no clear'} ${m >= 0.2 ? (r > 0 ? 'positive' : 'negative') : ''}`.trim() }

function BoxPlot({ s, lo, hi }: { s: Stat; lo: number; hi: number }) {
  if (s.min == null || s.max == null || s.q1 == null || s.q3 == null || s.median == null || hi <= lo) return <span className="muted">–</span>
  const X = (v: number) => 2 + ((v - lo) / (hi - lo)) * 116
  return (
    <svg className="os-box" width="120" height="22" viewBox="0 0 120 22" role="img"
      aria-label={`min ${fmt(s.min)}, Q1 ${fmt(s.q1)}, median ${fmt(s.median)}, Q3 ${fmt(s.q3)}, max ${fmt(s.max)}`}>
      <line x1={X(s.min)} x2={X(s.max)} y1="11" y2="11" className="w" />
      <line x1={X(s.min)} x2={X(s.min)} y1="6" y2="16" className="w" />
      <line x1={X(s.max)} x2={X(s.max)} y1="6" y2="16" className="w" />
      <rect x={X(s.q1)} width={Math.max(2, X(s.q3) - X(s.q1))} y="4" height="14" rx="3" className="b" />
      <line x1={X(s.median)} x2={X(s.median)} y1="3" y2="19" className="m" />
    </svg>)
}

export function StatsView({ id, a, cfg, detail }: { id: string; a: Analysis; cfg: Config; detail: DatasetDetail }) {
  const nums = a.stats.map((s) => s.column)
  const cats = detail.columns_info.filter((c) => (a.types[c.name]) === 'category').map((c) => c.name)
  const [hist, setHist] = useState(cfg.measure)
  const [x, setX] = useState(nums.find((n) => n !== cfg.measure) ?? nums[0])
  const [y, setY] = useState(cfg.measure)
  const [color, setColor] = useState<string | null>(cfg.segment_col)
  const [sc, setSc] = useState<Awaited<ReturnType<typeof api.scatter>> | null>(null)
  const distRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!x || !y) return
    api.scatter(id, cfg, x, y, color).then(setSc).catch(() => setSc(null))
  }, [id, cfg, x, y, color])

  const withOut = a.stats.filter((s) => s.outliers > 0).length
  const { columns: cc, matrix } = a.correlations
  const pairs: { a: string; b: string; r: number }[] = []
  matrix.forEach((row, i) => row.forEach((v, j) => { if (j > i && v != null) pairs.push({ a: cc[i], b: cc[j], r: v }) }))
  pairs.sort((p, q) => Math.abs(q.r) - Math.abs(p.r))
  const top = pairs[0]
  const hs = a.stats.find((s) => s.column === hist)
  const pickHist = (c: string) => { setHist(c); distRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  const showPair = (p: { a: string; b: string }) => { setX(p.a); setY(p.b) }

  return (
    <div className="os">
      <section className="os-hero">
        <div className="os-id">
          <div className="os-kicker">Operational statistics · instrument bay</div>
          <h2>How your numbers behave</h2>
          <p>Spread, gaps, outliers and links between every number column, for the rows in your current view.</p>
        </div>
        <div className="os-reads">
          <div><b>{a.kpis.rows.toLocaleString()}</b><span>rows in view</span></div>
          <div><b>{nums.length}</b><span>number columns</span></div>
          <div className={withOut ? 'warn' : ''}><b>{withOut}</b><span>with outliers</span></div>
          <div className="wide" title={top ? `${top.a} × ${top.b}` : undefined}>
            <b>{top ? `r ${top.r >= 0 ? '+' : ''}${top.r.toFixed(2)}` : '–'}</b>
            <span>{top ? `strongest link · ${top.a} × ${top.b}` : 'strongest link'}</span></div>
        </div>
      </section>

      <section className="card">
        <header><h2>Column profiles</h2><span className="muted small">box: middle half of values, line: median · click a row to see its distribution</span></header>
        <div className="scroll os-table"><table>
          <thead><tr>{['Column', 'Count', 'Missing', 'Mean', 'Std dev', 'Min', 'Q1', 'Median', 'Q3', 'Max', 'Spread', 'Skew', 'Outliers'].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{a.stats.map((s) => {
            const n = s.count + s.missing
            const miss = n ? s.missing / n : 0
            return (
              <tr key={s.column} className={hist === s.column ? 'on' : ''} onClick={() => pickHist(s.column)} tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter') pickHist(s.column) }}>
                <td className="os-col">{s.column}</td><td>{s.count.toLocaleString()}</td>
                <td><span className="os-miss"><i style={{ width: `${Math.max(miss ? 4 : 0, miss * 100)}%` }} /></span>{s.missing ? s.missing.toLocaleString() : '0'}</td>
                <td>{fmt(s.mean)}</td><td>{fmt(s.std)}</td>
                <td>{fmt(s.min)}</td><td>{fmt(s.q1)}</td><td className="os-med">{fmt(s.median)}</td><td>{fmt(s.q3)}</td><td>{fmt(s.max)}</td>
                <td><BoxPlot s={s} lo={s.min ?? 0} hi={s.max ?? 0} /></td>
                <td><span className={`os-skew ${s.skew != null && Math.abs(s.skew) >= 1 ? 'hi' : ''}`} title={skewWord(s.skew)}>{s.skew == null ? '–' : s.skew.toFixed(2)}</span></td>
                <td>{s.outliers ? <span className="os-out">{s.outliers}</span> : <span className="muted">0</span>}</td></tr>)
          })}</tbody>
        </table></div>
      </section>

      <div className="cols">
        <section className="card" ref={distRef}>
          <header><h2>Distribution</h2>
            <select aria-label="Column" className="os-sel" value={hist} onChange={(e) => setHist(e.target.value)}>{nums.map((n) => <option key={n}>{n}</option>)}</select></header>
          {a.histograms[hist] ? <Histogram bins={a.histograms[hist]} /> : <p className="muted">Not enough distinct values.</p>}
          {hs && (
            <div className="os-mini">
              <div><span>mean</span><b>{fmt(hs.mean)}</b></div>
              <div><span>median</span><b>{fmt(hs.median)}</b></div>
              <div><span>std dev</span><b>{fmt(hs.std)}</b></div>
              <div><span>shape</span><b>{skewWord(hs.skew)}</b></div>
            </div>)}
        </section>
        <section className="card">
          <header><h2>Correlation</h2><span className="muted small">Pearson r · blue positive, red negative</span></header>
          {matrix.length ? <div className="os-heat"><Heatmap c={a.correlations} /></div> : <p className="muted">Needs two or more number columns.</p>}
          {pairs.length > 0 && (
            <div className="os-pairs">
              <div className="os-pairs-h">Strongest links · click to plot</div>
              {pairs.slice(0, 4).map((p) => (
                <button key={p.a + p.b} className="os-pair" onClick={() => showPair(p)}>
                  <span className="os-pair-n">{p.a} <i>×</i> {p.b}</span>
                  <span className="os-pair-bar"><i className={p.r >= 0 ? 'pos' : 'neg'} style={{ width: `${Math.abs(p.r) * 100}%` }} /></span>
                  <b className={p.r >= 0 ? 'pos' : 'neg'}>{p.r >= 0 ? '+' : ''}{p.r.toFixed(2)}</b>
                </button>))}
            </div>)}
        </section>
      </div>

      <section className="card">
        <header><h2>Relationship</h2>
          {sc?.r != null && <span className={`os-r ${sc.r >= 0 ? 'pos' : 'neg'}`}>{rWord(sc.r)} · r {sc.r.toFixed(2)}</span>}</header>
        <div className="os-ctl">
          <label><span>X axis</span><select value={x} onChange={(e) => setX(e.target.value)}>{nums.map((n) => <option key={n}>{n}</option>)}</select></label>
          <label><span>Y axis</span><select value={y} onChange={(e) => setY(e.target.value)}>{nums.map((n) => <option key={n}>{n}</option>)}</select></label>
          <label><span>Colour by</span><select value={color ?? ''} onChange={(e) => setColor(e.target.value || null)}>
            <option value="">None</option>{cats.map((n) => <option key={n}>{n}</option>)}</select></label>
          {sc && <div className="os-ctl-read"><span>slope <b>{fmt(sc.slope)}</b></span><span>points <b>{sc.points.length.toLocaleString()}</b></span></div>}
        </div>
        {sc && <ScatterPlot points={sc.points} x={x} y={y} color={color} slope={sc.slope} intercept={sc.intercept} />}
      </section>
    </div>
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

  const pages = data ? Math.max(1, Math.ceil(data.total / size)) : 1
  const TYPE: Record<string, string> = { number: 'num', date: 'date', category: 'text', text: 'text', boolean: 'y/n' }
  const steps: [string, number, string][] = [
    ['duplicates removed', c.duplicates_removed, 'warn'], ['blanks filled', c.missing_filled, 'info'],
    ['rows dropped', c.rows_dropped, 'bad'], ['outliers excluded', c.outliers_excluded, 'warn'],
  ]

  return (
    <>
      <section className="pd-hero">
        <div className="pd-hero-top">
          <div>
            <span className="hp-kicker">Port data · table in use</span>
            <h2>{detail.name}</h2>
            <span className="pd-sub"><code>{detail.table_name}</code>{detail.source ? <> · from {detail.source}{detail.sheet ? ` → ${detail.sheet}` : ''}</> : null}</span>
          </div>
          <div className="pd-reads">
            <div><b>{detail.rows.toLocaleString()}</b><span>records</span></div>
            <div><b>{detail.columns}</b><span>columns</span></div>
            <div><b>{ago(detail.updated)}</b><span>updated</span></div>
            <div><b>{detail.key_columns.length ? detail.key_columns.join(' + ') : 'none'}</b><span>row key</span></div>
          </div>
        </div>
        <div className="pd-flow" aria-label="Cleaning steps">
          <div className="pd-node in"><b>{c.rows_in.toLocaleString()}</b><span>rows loaded</span></div>
          {steps.map(([label, n, tone]) => (
            <div key={label} className={`pd-node ${n ? tone : 'zero'}`}><b>{n ? n.toLocaleString() : '0'}</b><span>{label}</span></div>))}
          <div className="pd-node out"><b>{c.rows_out.toLocaleString()}</b><span>rows analysed</span></div>
        </div>
      </section>

      <div className="card">
        <header className="pd-bar">
          <h2>Rows</h2>
          <label className="pd-search"><Icon name="search" size={16} />
            <input placeholder="Search every column…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0) }} aria-label="Search rows" /></label>
          <span className="pd-count">{data ? <>{(data.total ? page * size + 1 : 0).toLocaleString()}–{Math.min(data.total, (page + 1) * size).toLocaleString()} <i>of</i> {data.total.toLocaleString()}</> : '…'}</span>
          <div className="pd-pager">
            <button disabled={page === 0} onClick={() => setPage(0)} aria-label="First page">«</button>
            <button disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page">‹</button>
            <span>{page + 1} / {pages}</span>
            <button disabled={!data || (page + 1) * size >= data.total} onClick={() => setPage(page + 1)} aria-label="Next page">›</button>
            <button disabled={!data || (page + 1) * size >= data.total} onClick={() => setPage(pages - 1)} aria-label="Last page">»</button>
          </div>
        </header>
        <div className="scroll pd-table"><table>
          <thead><tr>{cols.map((k) => (
            <th key={k} className={`sort ${a.types[k] === 'number' ? 'num' : ''} ${sort.col === k ? 'on' : ''}`} onClick={() => setSort({ col: k, desc: sort.col === k ? !sort.desc : true })}>
              <span>{k}{sort.col === k ? (sort.desc ? ' ↓' : ' ↑') : ''}</span><em>{TYPE[a.types[k]] ?? a.types[k] ?? ''}</em></th>))}</tr></thead>
          <tbody>{data?.rows.map((r, i) => (
            <tr key={i}>{cols.map((k) => {
              const v = r[k]
              return <td key={k} className={typeof v === 'number' ? 'num' : a.types[k] === 'date' ? 'date' : ''}>{v == null ? <span className="muted">–</span> : a.types[k] === 'date' ? String(v).slice(0, 10)
                : typeof v === 'number' ? fmt(v, false) : String(v)}</td>
            })}</tr>))}</tbody>
        </table></div>
        <p className="small muted" style={{ margin: 0 }}>Click a column heading to sort. Blanks show as –.</p>
      </div>

      <div className="card">
        <header><h2>Upload history</h2><span className="small muted">{hist.length} {hist.length === 1 ? 'upload' : 'uploads'}</span></header>
        {hist.length === 0 ? <p className="muted small" style={{ margin: 0 }}>No uploads recorded for this table yet.</p> : (
          <ol className="pd-hist">{hist.map((h) => (
            <li key={h.id}>
              <div className="pd-hist-when"><b>{new Date(h.created * 1000).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })}</b>
                <span>{new Date(h.created * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span></div>
              <div className="pd-hist-file"><b>{h.file}</b><span>sheet {h.sheet}{h.report.added_columns.length ? ` · new columns: ${h.report.added_columns.join(', ')}` : ''}</span></div>
              <div className="pd-hist-tags">
                <span className="good">+{h.report.inserted.toLocaleString()} added</span>
                <span className={h.report.updated ? 'info' : 'zero'}>{h.report.updated.toLocaleString()} updated</span>
                <span className="zero">{h.report.unchanged.toLocaleString()} same</span>
                {h.report.deleted > 0 && <span className="bad">−{h.report.deleted.toLocaleString()} deleted</span>}
              </div>
            </li>))}
          </ol>)}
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
type Msg = { role: 'user' | 'assistant'; content: string; tools?: string[]; error?: boolean; at: Date }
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
  const [on, setOn] = useState<boolean | null>(null)
  useEffect(() => { api.about().then((a) => setOn(a.ask_claude)).catch(() => setOn(null)) }, [])
  const off = on === false
  const log = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { setMsgs([]) }, [id])
  useEffect(() => { const el = log.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }) }, [msgs, busy])
  const send = async (question: string) => {
    if (!question.trim() || busy) return
    const history = msgs.map(({ role, content }) => ({ role, content }))
    setMsgs([...msgs, { role: 'user', content: question, at: new Date() }]); setQ(''); setBusy(true)
    try {
      const r = await api.ask(id, question, cfg, history)
      setMsgs((m) => [...m, { role: 'assistant', content: r.answer, tools: r.trace.map((t) => t.tool), at: new Date() }])
    } catch (e) {
      setMsgs((m) => [...m, { role: 'assistant', content: (e as Error).message, error: true, at: new Date() }])
    } finally { setBusy(false); box.current?.focus() }
  }
  const asked = msgs.filter((m) => m.role === 'user').length
  const queries = msgs.reduce((n, m) => n + (m.tools?.length ?? 0), 0)
  const time = (d: Date) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  return (
    <div className="ak">
      <section className="ak-hero">
        <div className="ak-id">
          <span className="ak-orb" aria-hidden><Icon name="chat" size={20} /></span>
          <div>
            <div className="ak-kicker">Ask Claude · analyst console</div>
            <h2>Ask about port operations</h2>
            <p>Questions in plain English. Claude queries your data on the server, so every figure in an answer is computed exactly, never guessed.</p>
          </div>
        </div>
        <div className="ak-reads">
          <div><b>{cfg.measure}</b><span>measure</span></div>
          <div><b>{cfg.segment_col ?? 'none'}</b><span>split by</span></div>
          <div><b>{asked}</b><span>questions</span></div>
          <div><b>{queries}</b><span>data queries</span></div>
        </div>
      </section>

      <section className="card ak-chat">
        <header className="ak-bar">
          <span className={`ak-live${off ? ' off' : ''}`}><i className={busy ? 'on' : ''} />{busy ? 'Analysing' : off ? 'Not set up' : 'Ready'}</span>
          {msgs.length > 0 && <button className="ghost ak-new" onClick={() => setMsgs([])} disabled={busy}>New conversation</button>}
        </header>

        <div className="ak-log" aria-live="polite" ref={log}>
          {off && !msgs.length && (
            <div className="ak-setup">
              <span className="ak-setup-i" aria-hidden><Icon name="chat" size={18} /></span>
              <div>
                <b>Ask Claude is not switched on yet</b>
                <p>It needs an Anthropic API key on the server. An administrator adds it once in Render: open the <code>insight-dashboard-sg</code> service, go to <b>Environment</b>, add <code>ANTHROPIC_API_KEY</code> with a key from console.anthropic.com, and save. The server restarts and this page starts answering. Everything else in the app works without it.</p>
              </div>
            </div>)}
          {!off && !msgs.length && (
            <div className="ak-empty">
              <div className="ak-empty-h">Try one of these</div>
              <div className="ak-sugs">
                {SUGGEST(cfg.measure, cfg.segment_col).map((s, i) => (
                  <button key={s} className="ak-sug" onClick={() => send(s)}>
                    <span className="ak-n">{String(i + 1).padStart(2, '0')}</span>
                    <span className="ak-t">{s}</span>
                    <Icon name="arrow" size={15} />
                  </button>))}
              </div>
            </div>)}
          {msgs.map((m, i) => (
            <div key={i} className={`ak-msg ${m.role}${m.error ? ' err' : ''}`}>
              <div className="ak-who">
                <span>{m.role === 'user' ? 'You' : 'Claude'}</span>
                <time>{time(m.at)}</time>
              </div>
              <div className="ak-body">{m.role === 'assistant' && !m.error ? renderMd(m.content) : m.content}</div>
              {m.tools && m.tools.length > 0 && (
                <div className="ak-trace">
                  <span>{m.tools.length} data quer{m.tools.length > 1 ? 'ies' : 'y'}</span>
                  {m.tools.map((t, j) => <code key={j}>{t}</code>)}
                </div>)}
            </div>))}
          {busy && (
            <div className="ak-msg assistant ak-wait">
              <div className="ak-who"><span>Claude</span></div>
              <div className="ak-body"><span className="ak-dots"><i /><i /><i /></span> Querying your data…</div>
            </div>)}
        </div>

        <form className="ak-input" onSubmit={(e) => { e.preventDefault(); send(q) }}>
          <textarea ref={box} rows={1} value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(q) } }}
            aria-label="Your question" disabled={off}
            placeholder={off ? 'Ask Claude is not switched on yet' : `e.g. Which month had the highest ${cfg.measure}, and at which port?`} />
          <button className="primary ak-send" disabled={busy || off || !q.trim()} aria-label="Ask"><Icon name="arrow" size={18} /></button>
        </form>
        <div className="ak-hint"><kbd>Enter</kbd> to ask · <kbd>Shift</kbd> + <kbd>Enter</kbd> for a new line</div>
      </section>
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
  const snapDefault = () => `${a.kpis.last_label ?? 'Snapshot'} – ${new Date().toLocaleDateString()}`
  const viewDefault = () => `${cfg.agg} of ${cfg.measure} by ${cfg.period}`
  const [snapName, setSnapName] = useState('')
  const [viewName, setViewName] = useState('')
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
    setRule({ ...rule, name: '' })
    refresh()
  }
  const saveSnap = async () => {
    await api.addItem<Snap>(id, 'snapshots', snapName.trim() || snapDefault(), { config: cfg, kpis: a.kpis, insights: a.insights })
    setSnapName(''); load()
  }
  const saveView = async () => {
    await api.addItem<Config>(id, 'views', viewName.trim() || viewDefault(), cfg)
    setViewName(''); load()
  }
  const fired = a.alerts.filter((r) => r.fired).length
  const nodata = a.alerts.filter((r) => !r.fired && r.value == null).length
  const ok = a.alerts.length - fired - nodata
  const when = (t: number) => new Date(t * 1000)
  const ruleText = (r: Alert) => `${METRICS[r.metric] ?? r.metric} ${r.op === '<' ? 'below' : 'above'} ${isPct(r.metric) ? pct(r.threshold) : fmt(r.threshold)}`
  const delta = (then: number | null | undefined, now: number | null | undefined, isP: boolean) => {
    if (then == null || now == null) return { text: '–', dir: '' }
    const d = isP ? (now - then) * 100 : then !== 0 ? (now - then) / Math.abs(then) : null
    if (d == null) return { text: '–', dir: '' }
    const dir = Math.abs(d) < 1e-9 ? 'flat' : d > 0 ? 'up' : 'down'
    return { text: isP ? `${d > 0 ? '+' : ''}${d.toFixed(1)} pts` : `${d > 0 ? '+' : ''}${pct(d)}`, dir }
  }
  return (
    <div className="sa">
      <section className="sa-hero">
        <div className="sa-id">
          <div className="sa-kicker">Snapshots &amp; alerts · watch station</div>
          <h2>Keep watch on your port figures</h2>
          <p>Alerts are checked every time port data or filters change. Snapshots freeze today’s figures so you can compare after new statistics arrive.</p>
        </div>
        <div className="sa-reads">
          <div className={fired ? 'bad' : ''}><b>{fired}</b><span>triggered</span></div>
          <div className={ok ? 'good' : ''}><b>{ok}</b><span>alerts OK</span></div>
          <div><b>{snaps.length}</b><span>snapshots</span></div>
          <div><b>{views.length}</b><span>saved views</span></div>
        </div>
      </section>

      <section className="card sa-alerts">
        <header><h2><Icon name="bell" size={18} /> Alerts</h2><span className="muted small">{a.alerts.length ? `${a.alerts.length} rule${a.alerts.length > 1 ? 's' : ''}` : 'no rules yet'}</span></header>
        <div className="sa-board">
          {a.alerts.map((r: Alert) => {
            const st = r.fired ? 'fired' : r.value == null ? 'none' : 'ok'
            return (
              <div key={r.id} className={`sa-alert ${st}`}>
                <span className="sa-light" aria-hidden />
                <div className="sa-alert-main">
                  <b>{r.name}</b>
                  <span>{ruleText(r)}</span>
                </div>
                <div className="sa-val">
                  <b>{r.value == null ? '–' : isPct(r.metric) ? pct(r.value) : fmt(r.value)}</b>
                  <span className="sa-st">{st === 'fired' ? 'Triggered' : st === 'none' ? 'No data' : 'OK'}</span>
                </div>
                <button className="ghost sa-x" aria-label={`Delete alert ${r.name}`} onClick={() => api.deleteItem(r.id).then(refresh)}>✕</button>
              </div>)
          })}
          {!a.alerts.length && <div className="sa-empty">No alerts yet. Build one below, for example “Change vs previous below −10%”.</div>}
        </div>
        <div className="sa-build">
          <div className="sa-build-h">New alert</div>
          <div className="sa-sentence">
            <span>Alert me when</span>
            <select aria-label="Metric" value={rule.metric} onChange={(e) => setRule({ ...rule, metric: e.target.value })}>
              {Object.entries(METRICS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <span>is</span>
            <select aria-label="Comparison" value={rule.op} onChange={(e) => setRule({ ...rule, op: e.target.value })}>
              <option value="<">below</option><option value=">">above</option></select>
            <span className="sa-num"><input aria-label={isPct(rule.metric) ? 'Threshold (%)' : 'Threshold'} type="number" value={rule.threshold}
              onChange={(e) => setRule({ ...rule, threshold: Number(e.target.value) })} />{isPct(rule.metric) && <em>%</em>}</span>
            <input aria-label="Alert name (optional)" className="sa-name" value={rule.name} placeholder="Name (optional)" onChange={(e) => setRule({ ...rule, name: e.target.value })} />
            <button className="primary" onClick={addRule}>Add alert</button>
          </div>
        </div>
      </section>

      <div className="cols sa-cols">
        <section className="card">
          <header><h2>Snapshots</h2><span className="muted small">click one to compare with now</span></header>
          <form className="sa-save" onSubmit={(e) => { e.preventDefault(); saveSnap() }}>
            <input aria-label="Snapshot name" value={snapName} placeholder={snapDefault()} onChange={(e) => setSnapName(e.target.value)} />
            <button className="primary">Save snapshot</button>
          </form>
          {!snaps.length ? <p className="sa-empty">None saved yet. A snapshot records today’s port figures.</p> : (
            <ol className="sa-tl">{snaps.map((s) => (
              <li key={s.id} className={cmp === s.id ? 'on' : ''}>
                <button className="sa-tl-main" onClick={() => setCmp(cmp === s.id ? '' : s.id)} aria-pressed={cmp === s.id}>
                  <b>{s.name}</b>
                  <span>{when(s.created).toLocaleDateString()} · {when(s.created).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {s.payload.config?.measure ?? ''}</span>
                </button>
                <button className="ghost sa-x" aria-label={`Delete snapshot ${s.name}`} onClick={() => { if (cmp === s.id) setCmp(''); api.deleteItem(s.id).then(load) }}>✕</button>
              </li>))}</ol>)}
          {snap && (
            <div className="sa-cmp">
              <div className="sa-cmp-h"><span>{snap.name}</span><Icon name="arrow" size={14} /><span>now</span></div>
              <table>
                <thead><tr><th>Metric</th><th>Then</th><th>Now</th><th>Change</th></tr></thead>
                <tbody>{rowsCmp.map(([k, then, now, isP]) => {
                  const d = delta(then, now, isP)
                  return (
                    <tr key={k}><td>{k}</td><td>{isP ? pct(then) : fmt(then)}</td><td>{isP ? pct(now) : fmt(now)}</td>
                      <td><span className={`sa-d ${d.dir}`}>{d.dir === 'up' ? '▲ ' : d.dir === 'down' ? '▼ ' : ''}{d.text}</span></td></tr>)
                })}</tbody>
              </table>
            </div>)}
        </section>

        <section className="card">
          <header><h2>Saved views</h2><span className="muted small">click to apply</span></header>
          <form className="sa-save" onSubmit={(e) => { e.preventDefault(); saveView() }}>
            <input aria-label="View name" value={viewName} placeholder={viewDefault()} onChange={(e) => setViewName(e.target.value)} />
            <button className="primary">Save current view</button>
          </form>
          {!views.length ? <p className="sa-empty">None saved yet. A view saves the sidebar settings: port KPI, filters, performance target and cleaning.</p> : (
            <div className="sa-views">{views.map((v) => (
              <div key={v.id} className="sa-view">
                <button className="sa-view-main" onClick={() => applyView(v.payload)}>
                  <b>{v.name}</b>
                  <span className="sa-tags">
                    <code>{v.payload.agg}</code><code>{v.payload.measure}</code><code>{v.payload.period}</code>
                    {v.payload.segment_col && <code>by {v.payload.segment_col}</code>}
                  </span>
                  <span className="sa-apply">Apply <Icon name="arrow" size={13} /></span>
                </button>
                <button className="ghost sa-x" aria-label={`Delete view ${v.name}`} onClick={() => api.deleteItem(v.id).then(load)}>✕</button>
              </div>))}</div>)}
        </section>
      </div>
    </div>
  )
}

export { share }
