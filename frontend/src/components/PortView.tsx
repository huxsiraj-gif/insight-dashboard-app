import { useEffect, useState } from 'react'
import { Area, Bar, BarChart, ComposedChart, ReferenceLine, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, cachedPort, type Config, type PortKpi, type PortCalls, type PortResult, type PortSizes, type PortStructure } from '../api'
import { C, SERIES, fmt, pct, share } from '../format'
import { ACTIVE_DOT, anim, axis, endDot, Fade, grad, lastIdx, Legend, LINE_CURSOR, Sparkline, Tip, yAxis } from './Charts'
import { DataChecks, Turnaround, UnloadLoad } from './PortHandling'
import { Throughput } from './Throughput'

type Roles = Record<string, string | string[] | null>

const VOLUME = new Set(['calls', 'teu', 'boxes', 'tonnes', 'revenue'])
const hours = (v: number) => (v < 72 ? `${Math.round(v)} h` : `${(v / 24).toFixed(1)} days`)

/** Format a port metric by its unit. */
export function fmtUnit(v: number | null | undefined, unit: string) {
  if (v == null) return '–'
  if (unit === '%') return share(v)
  if (unit === 'h') return hours(v)
  if (unit === 'days') return `${v.toFixed(1)} days`
  if (unit === 'moves/h') return `${fmt(v)} /h`
  return fmt(v)
}

const COLS: [string, string, string][] = [
  ['calls', 'Calls', ''], ['cont_calls', 'Container calls', ''], ['noncont_calls', 'Non-container calls', ''],
  ['teu', 'TEU', ''], ['tonnes', 'Tonnes', ''], ['turn_cont_h', 'Container port time (median)', 'h'],
  ['turn_noncont_h', 'Non-container port time (median)', 'h'], ['turn_h', 'Avg turnaround', 'h'],
  ['wait_h', 'Avg waiting', 'h'], ['berth_h', 'Avg at berth', 'h'], ['occupancy', 'Occupancy', '%'],
  ['productivity', 'Moves / crane h', 'moves/h'], ['dwell', 'Avg dwell', 'days'], ['revenue', 'Revenue', ''],
  ['share', 'Share', '%'],
]

function Tile({ k, on, pick }: { k: PortKpi; on?: boolean; pick?: () => void }) {
  const good = k.change == null || k.up_good == null || k.change === 0 ? undefined : (k.change > 0) === k.up_good ? 'good' : 'bad'
  return (
    <div className={`kpi po-kpi ${good ?? ''} ${on ? 'on' : ''}`} onClick={pick} role={pick ? 'button' : undefined} tabIndex={pick ? 0 : undefined}
      onKeyDown={(e) => { if (pick && e.key === 'Enter') pick() }} title={pick ? 'Show this measure in the chart' : undefined}>
      <div className="l">{k.label}{k.unit && !['h', '%', 'days', 'moves/h'].includes(k.unit) && !k.label.includes(k.unit) ? ` (${k.unit})` : ''}</div>
      <div className="v">{fmtUnit(k.value, k.unit)}</div>
      {k.last_label && <div className="po-kpi-sub">
        <span>{k.last_label} <b>{fmtUnit(k.last, k.unit)}</b></span>
        {k.change != null && <span className={`po-chg ${good ?? ''}`}>{k.change > 0 ? '▲' : k.change < 0 ? '▼' : '●'} {pct(k.change)}</span>}
        {k.yoy != null && <span className="po-yoy">YoY {pct(k.yoy)}</span>}</div>}
      {k.spark.length > 2 && <Sparkline data={k.spark} />}
    </div>
  )
}

function Signals({ list }: { list: { kind: string; text: string }[] }) {
  return (
    <div className="tt-feed">{list.map((i, n) => (
      <div key={n} className={`tt-sig ${i.kind}`}>
        <span className="tt-sig-k">{i.kind === 'good' ? 'up' : i.kind === 'bad' ? 'down' : i.kind === 'warn' ? 'watch' : 'note'}</span>
        <p>{i.text}</p></div>))}</div>)
}

export interface PortSettings { roles: Roles; berths: number | null }
export const portKey = (id: string) => `insight:port:${id}`
export const loadPort = (id: string): PortSettings => ({ roles: {}, berths: null, ...JSON.parse(localStorage.getItem(portKey(id)) ?? '{}') })

function usePort(id: string, cfg: Config, ps: PortSettings) {
  const [r, setR] = useState<PortResult | null>(null)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => {
    const body = { filters: cfg.filters, period: cfg.period, roles: ps.roles, berths: ps.berths, cleaning: cfg.cleaning }
    const seen = cachedPort(id, body)   // last figures for this view: show them at once, then refresh
    if (seen) setR(seen)
    let live = true
    const t = setTimeout(() => {
      api.port(id, body).then((x) => { if (live) { setR(x); setErr(null) } }).catch((e: Error) => { if (live && !seen) setErr(e.message) })
    }, seen ? 0 : 120)
    return () => { live = false; clearTimeout(t) }
  }, [id, cfg.filters, cfg.period, cfg.cleaning, ps.roles, ps.berths])
  return { r, err }
}

export function Skeleton({ tiles = 6, chart = true }: { tiles?: number; chart?: boolean }) {
  return (
    <>
      <div className="kpis">{Array.from({ length: tiles }, (_, i) => <div key={i} className="kpi skel" />)}</div>
      {chart && <div className="card skel" style={{ height: 300 }} />}
    </>
  )
}

export function PortView({ id, cfg, ps, openSettings }: { id: string; cfg: Config; ps: PortSettings; openSettings: () => void }) {
  const { r, err } = usePort(id, cfg, ps)
  const [metric, setMetric] = useState<string | null>(null)
  const [dim, setDim] = useState<string | null>(null)
  const [tab, setTabState] = useState(() => localStorage.getItem('insight:port-tab') ?? 'overview')
  const setTab = (t: string) => { setTabState(t); localStorage.setItem('insight:port-tab', t) }
  useEffect(() => {   // the search window can open a tab while this page is showing
    const on = (e: Event) => setTabState((e as CustomEvent).detail as string)
    window.addEventListener('insight:port-tab', on)
    return () => window.removeEventListener('insight:port-tab', on)
  }, [])

  if (err) return <div className="error">{err}</div>
  if (!r) return <Skeleton />

  const kpis = r.kpis
  const m = metric && r.series[metric] ? metric : (kpis.find((k) => ['teu', 'tonnes', 'calls'].includes(k.key))?.key ?? kpis[0]?.key)
  const mk = kpis.find((k) => k.key === m)
  const data = r.labels.map((l, i) => ({ label: l, value: m ? r.series[m]?.[i] ?? null : null }))
  const vals = data.map((d) => d.value).filter((v): v is number => v != null)
  const avg = vals.length > 2 ? vals.reduce((a, b) => a + b, 0) / vals.length : null
  const b = r.breakdowns.find((x) => x.by === dim) ?? r.breakdowns.find((x) => x.by === 'agent') ?? r.breakdowns.find((x) => x.rows.length > 1) ?? r.breakdowns[0]
  const cols = b ? COLS.filter(([c]) => b.rows.some((row) => row[c] != null)) : []
  const barKey = b?.sort ?? 'calls'
  const h = r.handling
  const tabs: [string, string][] = [
    ['overview', 'Overview'],
    ...(h && (h.teu.length || h.tonnes.length) ? [['unload', 'Throughput'] as [string, string]] : []),
    ...(h?.turn ? [['turn', 'Turnaround'] as [string, string]] : []),
    ...(r.sizes ? [['sizes', 'Container sizes'] as [string, string]] : []),
    ...(r.calls ? [['calls', 'Call patterns'] as [string, string]] : []),
    ...(b || r.split.length ? [['breakdowns', 'By agent, port & more'] as [string, string]] : []),
    ['checks', 'Data checks'],
  ]
  const cur = tabs.some(([k]) => k === tab) ? tab : 'overview'
  const tabInsights = (re: RegExp) => r.insights.filter((i) => re.test(i.text))
  const TAB_RE: Record<string, RegExp> = {
    unload: /unloaded|loading|freight tonnes/i, turn: /port time|turnaround|TEU an hour|stay|departure/i,
    sizes: /40ft|20ft|by size/i, calls: /returns every|seasonal|arrivals|default time/i, breakdowns: /agent|largest|import/i,
  }
  const Key = ({ k }: { k: string }) => {
    const list = TAB_RE[k] ? tabInsights(TAB_RE[k]) : []
    return list.length ? (
      <div className="card"><header><h2>Key points</h2><span className="muted small">{list.length} signal{list.length === 1 ? '' : 's'}</span></header>
        <Signals list={list} /></div>) : null
  }

  const nFilters = Object.values(cfg.filters).filter((v) => v.length).length
  const lastLabel = r.labels[r.labels.length - 1]
  const dirOf = (k: PortKpi) => k.change == null || k.up_good == null || k.change === 0 ? 0 : (k.change > 0) === k.up_good ? 1 : -1
  const ups = kpis.filter((k) => dirOf(k) > 0).length, downs = kpis.filter((k) => dirOf(k) < 0).length

  return (
    <div className="po">
      <section className="po-hero">
        <div className="po-top">
          <div className="po-id">
            <div className="po-kicker">Port operations · ops room</div>
            <h2>{tabs.find(([k]) => k === cur)?.[1] ?? 'Overview'}</h2>
            <p>{r.rows.toLocaleString()} records · by {cfg.period}{lastLabel ? ` · latest ${lastLabel}` : ''}{nFilters ? ` · ${nFilters} filter${nFilters > 1 ? 's' : ''} on` : ''}</p>
          </div>
          <div className="po-reads">
            <div><b>{kpis.length}</b><span>measures</span></div>
            <div className="good"><b>{ups}</b><span>improving</span></div>
            <div className={downs ? 'bad' : ''}><b>{downs}</b><span>worsening</span></div>
          </div>
        </div>
        <div className="tabs po-tabs" role="tablist" aria-label="Port insights">
          {tabs.map(([k, l], i) => <button key={k} role="tab" aria-selected={cur === k} className={cur === k ? 'on' : ''} onClick={() => setTab(k)}>
            <span>{String(i + 1).padStart(2, '0')}</span>{l}</button>)}
        </div>
      </section>

      {kpis.length === 0 && (
        <div className="card"><p>No port measures found in this table. In <button className="linkish" onClick={openSettings}>Settings → Column roles</button>,
          tell the app which columns hold arrival/berthing/departure times, TEU, tonnes, calls or revenue.</p></div>)}

      {cur === 'overview' && (<>
      <div className="kpis po-kpis">{kpis.map((k) => <Tile key={k.key} k={k} on={k.key === m} pick={r.series[k.key] ? () => setMetric(k.key) : undefined} />)}</div>

      {mk && data.length > 1 && (
        <div className="card">
          <header>
            <h2>{mk.label} by {cfg.period}</h2>
            <select style={{ width: 220 }} value={m ?? ''} onChange={(e) => setMetric(e.target.value)}>
              {kpis.filter((k) => r.series[k.key]).map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
            </select>
          </header>
          <ResponsiveContainer width="100%" height={300}>
            {VOLUME.has(mk.key) ? (
              <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="label" {...axis} minTickGap={16} />
                <YAxis {...yAxis} />
                <Tooltip content={<Tip format={(v) => fmtUnit(v, mk.unit)} />} cursor={{ fill: 'var(--panel-2)', radius: 6 } as object} />
                <Bar maxBarSize={56} dataKey="value" name={mk.label} fill={grad(C.actual)} radius={[6, 6, 0, 0]} {...anim()} />
                {avg != null && <ReferenceLine y={avg} stroke="var(--c-target)" strokeDasharray="5 5" ifOverflow="extendDomain"
                  label={{ value: `avg ${fmtUnit(avg, mk.unit)}`, position: 'insideTopRight', fontSize: 11, fill: 'var(--muted)' }} />}
              </BarChart>
            ) : (
              <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <Fade id="kpiFade" color={C.actual} />
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="label" {...axis} minTickGap={16} />
                <YAxis {...yAxis} tickFormatter={(v: number) => (mk.unit === '%' ? share(v) : fmt(v))} />
                <Tooltip content={<Tip format={(v) => fmtUnit(v, mk.unit)} />} cursor={LINE_CURSOR} />
                {avg != null && <ReferenceLine y={avg} stroke="var(--c-target)" strokeDasharray="5 5"
                  label={{ value: `avg ${fmtUnit(avg, mk.unit)}`, position: 'insideTopRight', fontSize: 11, fill: 'var(--muted)' }} />}
                <Area dataKey="value" name={mk.label} type="monotone" stroke={C.actual} strokeWidth={2.5} fill="url(#kpiFade)" dot={endDot(lastIdx(data, (p) => p.value), C.actual)} activeDot={ACTIVE_DOT} connectNulls {...anim()} />
              </ComposedChart>
            )}
          </ResponsiveContainer>
        </div>
      )}

      {r.structure && <Structure s={r.structure} />}

      <div className="card">
        <header><h2>Port insights</h2><span className="muted small">{r.rows.toLocaleString()} records · current filters</span></header>
        {r.insights.length ? <Signals list={r.insights} /> : <p className="muted">Not enough port measures for insights yet.</p>}
        {r.notes.length > 0 && <ul className="po-notes">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
      </div>
      </>)}

      {cur === 'unload' && h && (<><Throughput h={h} /><Key k="unload" /><UnloadLoad h={h} period={cfg.period} /></>)}
      {cur === 'turn' && h && (<><Key k="turn" /><Turnaround h={h} period={cfg.period} /></>)}
      {cur === 'sizes' && r.sizes && (<><Key k="sizes" /><Sizes z={r.sizes} labels={r.labels} period={cfg.period} /></>)}
      {cur === 'calls' && r.calls && (<><Key k="calls" /><CallPatterns z={r.calls} labels={r.labels} period={cfg.period} /></>)}
      {cur === 'checks' && <DataChecks h={h} notes={r.notes} />}

      {cur === 'breakdowns' && (<>

      {b && (
        <div className="cols">
          <div className="card">
            <header>
              <h2>By {b.label.toLowerCase()}</h2>
              <select style={{ width: 200 }} value={b.by} onChange={(e) => setDim(e.target.value)}>
                {r.breakdowns.map((x) => <option key={x.by} value={x.by}>{x.label}</option>)}
              </select>
            </header>
            <ResponsiveContainer width="100%" height={Math.max(160, Math.min(b.rows.length, 12) * 30 + 20)}>
              <BarChart data={b.rows.slice(0, 12)} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 0 }}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="name" {...axis} width={140} />
                <Tooltip content={<Tip />} cursor={{ fill: 'var(--panel-2)', radius: 6 } as object} />
                <Bar maxBarSize={56} dataKey={barKey} name={COLS.find(([c]) => c === barKey)?.[1] ?? barKey} fill={C.actual} radius={[0, 4, 4, 0]}
                  {...anim()} label={{ position: 'right', formatter: (v: unknown) => fmt(Number(v)), fontSize: 11, fill: 'var(--muted)' }} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <div className="card">
            <header><h2>{b.label} table</h2><span className="muted small">{b.count} values</span></header>
            <div className="scroll"><table>
              <thead><tr><th>{b.label}</th>{cols.map(([c, l]) => <th key={c}>{l}</th>)}</tr></thead>
              <tbody>{b.rows.map((row) => (
                <tr key={row.name}><td>{row.name}</td>{cols.map(([c, , u]) => <td key={c}>{fmtUnit(row[c] ?? null, u)}</td>)}</tr>
              ))}</tbody>
            </table></div>
          </div>
        </div>
      )}

      {r.split.length > 0 && (
        <div className="card">
          <header><h2>Import / export</h2></header>
          <table><thead><tr><th>Measure</th><th>Import / discharge</th><th>Export / load</th><th>Import share</th></tr></thead>
            <tbody>{r.split.map((s) => (
              <tr key={s.measure}><td>{s.measure}</td><td>{fmt(s.import, false)}</td><td>{fmt(s.export, false)}</td>
                <td>{share((s.import ?? 0) / (((s.import ?? 0) + (s.export ?? 0)) || 1))}</td></tr>))}</tbody></table>
        </div>
      )}

      </>)}

      <p className="small muted po-foot">Columns are matched to port measures automatically.{' '}
        <button className="linkish" onClick={openSettings}>Check or change column roles in Settings</button>.</p>
    </div>
  )
}

const UNIT: Record<string, string> = { teu: 'TEU', tonnes: 'tonnes', calls: 'calls', revenue: 'MVR' }

const ORDER = ['Main port', 'Terminal', 'Regional port', 'Local harbour', 'Port under development', 'Other']
const GROUP: Record<string, [string, string, string]> = {   // kind -> label, css, default names
  'Main port': ['Main port · gateway', 'gateway', 'Malé Commercial Harbour'],
  Terminal: ['Hulhumalé Terminal', 'feeder', 'next to MCH'],
  'Regional port': ['Regional ports', 'feeder', 'Kulhudhuffushi Port, Hithadhoo Port'],
  'Local harbour': ['Local harbours (not ports)', 'harbour', 'North Harbour, T-Jetty Harbour'],
  'Port under development': ['Under development', 'dev', 'Thilafushi'],
  Other: ['Not matched', 'other', ''],
}

/** MPL's structure: MCH is the gateway; Hulhumalé Terminal and the regional ports mostly get transit cargo relayed from it. */
function Structure({ s }: { s: PortStructure }) {
  const u = UNIT[s.measure] ?? s.measure
  return (
    <div className="card">
      <header><h2>MPL structure</h2><span className="muted small">{u}</span></header>
      <div className="structure">
        {[...s.groups].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).map((g) => {
          const [label, cls, dflt] = GROUP[g.kind] ?? [g.kind, 'other', '']
          const feeder = cls === 'feeder'
          return (
            <div key={g.kind} className={`st ${cls}`}>
              <div className="l">{label}</div>
              <div className="v">{fmt(g.value ?? 0)}</div>
              <div className="small muted">{g.kind === 'Terminal' ? 'next to MCH' : g.ports.join(', ') || dflt}</div>
              {feeder && (g.transit != null && g.value ? (
                <div className="st-split">
                  <div className="bar"><span style={{ width: share(g.transit / g.value) }} /></div>
                  <div className="small">{g.kind === 'Terminal' ? 'Transferred from MCH, cleared here' : 'Transit from MCH'} {fmt(g.transit)} · Direct {fmt(g.direct ?? 0)}
                    {g.direct_calls ? ` (${g.direct_calls} call${g.direct_calls === 1 ? '' : 's'})` : ''}</div>
                </div>
              ) : <div className="small">{g.kind === 'Terminal' ? 'Mostly containers transferred from MCH and cleared here' : 'Mostly transit relayed from MCH'}, with a few direct calls.</div>)}
            </div>
          )
        })}
      </div>
      <p className="small muted" style={{ margin: 0 }}>Imports arrive through Malé Commercial Harbour. MCH has limited space, so containers are transferred from
        MCH to Hulhumalé Terminal to be cleared there; the regional ports mostly get transit cargo relayed from MCH. Both also take a few direct calls.{' '}
        {s.transit_known ? 'Cargo moved on from MCH is not new cargo for the country.' : 'Add a “Cargo flow” column (Transfer from MCH / Transit from MCH / Direct call) to split them exactly.'}</p>
    </div>
  )
}

export function RolesEditor({ id, cfg, ps, set }: { id: string; cfg: Config; ps: PortSettings; set: (p: PortSettings) => void }) {
  const { r, err } = usePort(id, cfg, ps)
  const { roles, berths } = ps
  const setRoles = (x: Roles) => set({ ...ps, roles: x })
  const setBerths = (b: number | null) => set({ ...ps, berths: b })
  if (err) return <div className="error">{err}</div>
  if (!r) return <div className="muted small">Loading…</div>
  return (
      <div className="card">
        <header>
          <h2>Column roles</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            {Object.keys(roles).length > 0 && <button className="ghost" onClick={() => set({ roles: {}, berths: null })}>Reset to detected</button>}
            
          </div>
        </header>
        <p className="small muted" style={{ marginTop: 0 }}>Which columns hold which port measure. Detected from the column names; change any that are wrong.</p>
        {(
          <div className="grid2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            {Object.entries(r.role_options).filter(([, o]) => o.columns.length).map(([role, o]) => {
              const cur = r.roles[role]
              return (
                <label key={role}>{o.label}{o.multi ? ' (one or more)' : ''}
                  {o.multi ? (
                    <select multiple size={Math.min(4, o.columns.length)} value={Array.isArray(cur) ? cur : cur ? [cur] : []}
                      onChange={(e) => setRoles({ ...roles, [role]: Array.from(e.target.selectedOptions, (x) => x.value) })}>
                      {o.columns.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  ) : (
                    <select value={typeof cur === 'string' ? cur : ''} onChange={(e) => setRoles({ ...roles, [role]: e.target.value || '' })}>
                      <option value="">None</option>{o.columns.map((c) => <option key={c}>{c}</option>)}
                    </select>
                  )}
                </label>
              )
            })}
            <label>Number of berths (for occupancy)
              <input type="number" min={1} placeholder={r.berths ? String(r.berths) : 'from data'} value={berths ?? ''}
                onChange={(e) => setBerths(e.target.value === '' ? null : Math.max(1, Number(e.target.value)))} /></label>
          </div>
        )}
      </div>
  )
}

const DIR_LABEL: Record<string, string> = { unload: 'Unloaded', load: 'Loaded', total: 'Boxes' }

/** Containers by size (20ft / 40ft / 45ft): counts unloaded and loaded, and the mix over time. */
function Sizes({ z, labels, period }: { z: PortSizes; labels: string[]; period: string }) {
  const sizes = z.rows.map((r) => r.size)
  const agents = Object.keys(z.agent_series ?? {})
  const [agent, setAgent] = useState('')
  const src = (agent && z.agent_series?.[agent]) || z.series
  const data = labels.map((label, i) => ({ label, ...Object.fromEntries(sizes.map((s) => [s, src[s]?.[i] ?? null])) }))
  const dirs = z.dirs.filter((d) => d !== 'total' || z.dirs.length === 1)
  return (
    <div className="card">
      <header><h2>Containers by size</h2><span className="muted small">{fmt(z.total, false)} boxes{z.container_only ? ' · container vessels' : ''}</span></header>
      {data.length > 1 && (<>
        <div className="row-between">
          <Legend items={sizes.map((s, i) => [s, SERIES[i % SERIES.length]])} />
          {agents.length > 0 && (
            <select style={{ width: 240 }} aria-label="Vessel agent" value={agent} onChange={(e) => setAgent(e.target.value)}>
              <option value="">All agents</option>
              {agents.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>)}
        </div>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={C.grid} />
            <XAxis dataKey="label" {...axis} minTickGap={16} />
            <YAxis {...yAxis} />
            <Tooltip content={<Tip format={(v) => `${fmt(v, false)} boxes`} />} cursor={{ fill: 'var(--panel-2)', radius: 6 } as object} />
            {sizes.map((s, i) => <Bar maxBarSize={56} key={s} dataKey={s} name={s} stackId="size" fill={grad(SERIES[i % SERIES.length])} {...anim()} />)}
          </BarChart>
        </ResponsiveContainer>
        <p className="small muted">Boxes of each size by {period}{agent ? ` for ${agent}` : ''}, unloaded and loaded together{z.container_only ? ', on container vessels (10 TEU or more)' : ''}.
          {agents.length > 0 && ' Pick an agent to see its own size mix (the 10 largest agents).'}</p>
      </>)}
      <table>
        <thead><tr><th>Size</th>{dirs.map((d) => <th key={d}>{DIR_LABEL[d]}</th>)}{dirs.length > 1 && <th>Total</th>}<th>Share of boxes</th></tr></thead>
        <tbody>{z.rows.map((r) => (
          <tr key={r.size}><td>{r.size}</td>{dirs.map((d) => <td key={d}>{fmt(r[d] ?? null, false)}</td>)}
            {dirs.length > 1 && <td>{fmt(r.boxes, false)}</td>}<td>{r.share == null ? '–' : r.share > 0 && r.share < 0.01 ? '<1%' : share(r.share)}</td></tr>))}</tbody>
      </table>
      {z.by_agent && z.by_agent.length > 0 && <SizesByAgent z={z} sizes={sizes} />}
    </div>
  )
}

const pctCell = (v: number | null | undefined) => (v == null ? '–' : v > 0 && v < 0.01 ? '<1%' : share(v))

function SizesByAgent({ z, sizes }: { z: PortSizes; sizes: string[] }) {
  const rows = z.by_agent ?? []
  const top = rows.slice(0, 10)
  return (
    <>
      <h3 style={{ marginTop: 24 }}>By vessel agent</h3>
      <p className="small muted">Boxes of each size handled for each agent{z.container_only ? ' on container vessels' : ''}
        {z.agents && z.agents > rows.length ? ` · largest ${rows.length} of ${z.agents} agents` : ''}.</p>
      <Legend items={sizes.map((s, i) => [s, SERIES[i % SERIES.length]])} />
      <ResponsiveContainer width="100%" height={top.length * 30 + 20}>
        <BarChart data={top} layout="vertical" margin={{ top: 0, right: 56, bottom: 0, left: 0 }}>
          <XAxis type="number" hide />
          <YAxis type="category" dataKey="agent" {...axis} width={170} />
          <Tooltip content={<Tip format={(v) => `${fmt(v, false)} boxes`} />} cursor={{ fill: 'var(--panel-2)', radius: 6 } as object} />
          {sizes.map((s, i) => (
            <Bar maxBarSize={56} key={s} dataKey={s} name={s} stackId="agent" fill={grad(SERIES[i % SERIES.length])} {...anim()}>
              {i === sizes.length - 1 && <LabelList dataKey="boxes" position="right" fontSize={11} fill="var(--muted)"
                formatter={(v: unknown) => fmt(Number(v))} />}
            </Bar>))}
        </BarChart>
      </ResponsiveContainer>
      <div className="scroll"><table>
        <thead><tr><th>Agent</th>{sizes.map((s) => <th key={s}>{s}</th>)}<th>Total boxes</th><th>Share of boxes</th>
          {sizes.includes('40ft') && <th>40ft share of its boxes</th>}</tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.agent}><td>{r.agent}</td>{sizes.map((s) => <td key={s}>{fmt(r[s] as number | null, false)}</td>)}
            <td>{fmt(r.boxes, false)}</td><td>{pctCell(r.share)}</td>{sizes.includes('40ft') && <td>{pctCell(r.share40)}</td>}</tr>))}</tbody>
      </table></div>
    </>
  )
}

const days = (v: number | null | undefined) => (v == null ? '–' : `${fmt(v)} days`)

function CallBars({ data, classes, unit, height = 220 }: { data: Record<string, unknown>[]; classes: string[]; unit: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke={C.grid} />
        <XAxis dataKey="name" {...axis} minTickGap={8} />
        <YAxis {...yAxis} />
        <Tooltip content={<Tip format={(v) => `${fmt(v, false)} ${unit}`} />} cursor={{ fill: 'var(--panel-2)', radius: 6 } as object} />
        {classes.map((c, i) => <Bar maxBarSize={56} key={c} dataKey={c} name={c} fill={grad(SERIES[i % SERIES.length])} {...anim()} />)}
      </BarChart>
    </ResponsiveContainer>
  )
}

function CallPatterns({ z, labels, period }: { z: PortCalls; labels: string[]; period: string }) {
  const legend = <Legend items={z.classes.map((c, i) => [c, SERIES[i % SERIES.length]])} />
  const inPort = labels.map((label, i) => ({ label, ...Object.fromEntries(z.classes.map((c) => [c, z.in_port[c]?.[i] ?? null])) }))
  const split = z.classes.includes('Conventional')
  return (
    <div className="card">
      <header><h2>Vessel call patterns</h2>
        <span className="muted small">{split ? 'container and conventional (non-container) vessels' : 'all vessels'}</span></header>
      <table>
        <thead><tr><th>Vessels</th><th>Calls</th><th>Distinct vessels</th><th>Same vessel returns every (median)</th>
          <th>Median gap between arrivals</th><th>Arrivals within 24 h of the previous</th></tr></thead>
        <tbody>{z.summary.map((s) => (
          <tr key={s.class}><td>{s.class}</td><td>{fmt(s.calls, false)}</td><td>{fmt(s.vessels, false)}</td>
            <td>{days(s.median_days_between_calls)}</td>
            <td>{s.median_hours_between_arrivals == null ? '–' : hours(s.median_hours_between_arrivals)}</td>
            <td>{fmt(s.within_24h, false)} of {fmt(s.arrivals, false)}</td></tr>))}</tbody>
      </table>
      {z.default_time && <p className="small warn">{share(z.default_time.share)} of arrivals are recorded at exactly {z.default_time.time}.
        That looks like a default time entered when the real time isn't known, so arrival hours and turnaround times are approximate.</p>}
      <div className="calls-grid">
        <div><h3>Calls by month of the year</h3><p className="small muted">Average calls in each calendar month.</p>{legend}
          <CallBars data={z.season} classes={z.classes} unit="calls a month" /></div>
        <div><h3>Arrivals by day of the week</h3><p className="small muted">Arrivals on each weekday.</p>{legend}
          <CallBars data={z.weekday} classes={z.classes} unit="arrivals" /></div>
        <div><h3>Arrivals by hour of the day</h3><p className="small muted">Hour of the recorded arrival time.</p>{legend}
          <CallBars data={z.hour} classes={z.classes} unit="arrivals" /></div>
        {z.gaps.length > 0 && <div><h3>How often the same vessel returns</h3><p className="small muted">Time since the same vessel's previous call.</p>{legend}
          <CallBars data={z.gaps} classes={z.classes} unit="calls" /></div>}
      </div>
      {inPort.length > 1 && Object.keys(z.in_port).length > 0 && (<>
        <h3 style={{ marginTop: 24 }}>Vessels in port at once</h3>
        <p className="small muted">Average vessels in port on a day (counted at noon), by {period}. Stays over 30 days are left out.</p>
        {legend}
        <ResponsiveContainer width="100%" height={240}>
          <LineChart data={inPort} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={C.grid} />
            <XAxis dataKey="label" {...axis} minTickGap={16} />
            <YAxis {...yAxis} />
            <Tooltip content={<Tip format={(v) => `${fmt(v)} a day`} />} cursor={LINE_CURSOR} />
            {z.classes.map((c, i) => <Line activeDot={ACTIVE_DOT} type="monotone" key={c} dataKey={c} name={c} stroke={SERIES[i % SERIES.length]} strokeWidth={2.5} dot={false} connectNulls {...anim()} />)}
          </LineChart>
        </ResponsiveContainer>
      </>)}
      {z.top_vessels.length > 0 && (<>
        <h3 style={{ marginTop: 24 }}>Most frequent vessels</h3>
        <div className="scroll"><table>
          <thead><tr><th>Vessel</th><th>Type</th><th>Agent</th><th>Calls</th><th>Returns every (median)</th></tr></thead>
          <tbody>{z.top_vessels.map((v) => (
            <tr key={`${v.vessel}|${v.class}`}><td>{v.vessel}</td><td>{v.class}</td><td>{v.agent ?? '–'}</td>
              <td>{fmt(v.calls, false)}</td><td>{days(v.median_days_between_calls)}</td></tr>))}</tbody>
        </table></div>
      </>)}
    </div>
  )
}
