import { Area, Bar, BarChart, CartesianGrid, ComposedChart, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { PortHandling, TurnStat } from '../api'
import { C, SERIES, fmt, share } from '../format'
import { Legend, Tip, axis, yAxis } from './Charts'

const hrs = (v: number | null | undefined) => (v == null ? '–' : v < 72 ? `${Math.round(v)} h` : `${(v / 24).toFixed(1)} days`)
const d1 = (v: number | null | undefined) => (v == null ? '–' : v.toFixed(1))
const n = (v: number | null | undefined) => fmt(v ?? null, false)

/** Unloaded and loaded TEU on container vessels, and freight tonnes on non-container vessels, by period. */
export function UnloadLoad({ h, period }: { h: PortHandling; period: string }) {
  const t = h.teu
  const last = t[t.length - 1]
  return (
    <>
      {t.length > 0 && (
        <div className="card">
          <header><h2>Unloading and loading on container vessels</h2><span className="muted small">TEU by {period}</span></header>
          {last && <div className="kpis" style={{ marginBottom: 12 }}>
            <Stat label={`Unloaded, ${last.period}`} value={`${n(last.unload)} TEU`} sub={`${n(last.unload_per_call)} a call`} />
            <Stat label={`Loaded, ${last.period}`} value={`${n(last.load)} TEU`} sub={`${n(last.load_per_call)} a call`} />
            <Stat label="Loaded as share of unloaded" value={last.load_pct == null ? '–' : share(last.load_pct)} sub={`${n(last.calls)} container calls`} />
          </div>}
          {t.length > 1 && (<>
            <Legend items={[['Unloaded', SERIES[0]], ['Loaded', SERIES[1]]]} />
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={t} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="period" {...axis} minTickGap={16} />
                <YAxis {...yAxis} />
                <Tooltip content={<Tip format={(v) => `${fmt(v, false)} TEU`} />} cursor={{ fill: 'var(--panel-2)' }} />
                <Bar dataKey="unload" name="Unloaded" fill={SERIES[0]} isAnimationActive={false} />
                <Bar dataKey="load" name="Loaded" fill={SERIES[1]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </>)}
          <div className="scroll" style={{ maxHeight: 360 }}><table>
            <thead><tr><th>{cap(period)}</th><th>Calls</th><th>Unloaded TEU</th><th>Loaded TEU</th><th>Loaded / unloaded</th>
              <th>Unloaded a call</th><th>Loaded a call</th><th>Biggest unload</th><th>Biggest load</th></tr></thead>
            <tbody>{[...t].reverse().map((r) => (
              <tr key={r.period}><td>{r.period}</td><td>{n(r.calls)}</td><td>{n(r.unload)}</td><td>{n(r.load)}</td>
                <td>{r.load_pct == null ? '–' : share(r.load_pct)}</td><td>{n(r.unload_per_call)}</td><td>{n(r.load_per_call)}</td>
                <td>{n(r.unload_max)}</td><td>{n(r.load_max)}</td></tr>))}</tbody>
          </table></div>
          <p className="small muted">Container vessels carry 10 TEU or more. Newest {period} first.</p>
        </div>)}
      {h.tonnes.length > 0 && (
        <div className="card">
          <header><h2>Unloading on non-container vessels</h2><span className="muted small">freight tonnes by {period}</span></header>
          {h.tonnes.length > 1 && (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={h.tonnes} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="period" {...axis} minTickGap={16} />
                <YAxis {...yAxis} />
                <Tooltip content={<Tip format={(v) => `${fmt(v, false)} t`} />} cursor={{ fill: 'var(--panel-2)' }} />
                <Bar dataKey="tonnes" name="Freight tonnes" fill={SERIES[1]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>)}
          <div className="scroll" style={{ maxHeight: 320 }}><table>
            <thead><tr><th>{cap(period)}</th><th>Calls</th><th>Freight tonnes</th><th>Tonnes a call</th><th>Median call</th><th>Biggest call</th></tr></thead>
            <tbody>{[...h.tonnes].reverse().map((r) => (
              <tr key={r.period}><td>{r.period}</td><td>{n(r.calls)}</td><td>{n(r.tonnes)}</td><td>{n(r.per_call)}</td><td>{n(r.median)}</td><td>{n(r.max)}</td></tr>))}</tbody>
          </table></div>
          <p className="small muted">The median call is a truer guide than the average: a few cargoes are very large.</p>
        </div>)}
    </>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="kpi"><div className="l">{label}</div><div className="v">{value}</div>{sub && <div className="small muted">{sub}</div>}</div>
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** Time in port from arrival to departure. */
export function Turnaround({ h, period }: { h: PortHandling; period: string }) {
  const cls = h.classes
  const turn = (h.turn ?? []).map((r) => {
    const o: Record<string, unknown> = { period: r.period }
    cls.forEach((c) => { const s = r[c] as TurnStat | undefined; o[c] = s?.median ?? null; o[`${c} range`] = s && s.p25 != null && s.p75 != null ? [s.p25, s.p75] : null })
    return o
  })
  const rate = h.teu_per_hour ?? []
  return (
    <>
      {turn.length > 0 && (
        <div className="card">
          <header><h2>Time in port, arrival to departure</h2><span className="muted small">median by {period}</span></header>
          <Legend items={cls.map((c, i) => [c, SERIES[i % SERIES.length], 'line'])} />
          <ResponsiveContainer width="100%" height={280}>
            <ComposedChart data={turn} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={C.grid} />
              <XAxis dataKey="period" {...axis} minTickGap={16} />
              <YAxis {...yAxis} tickFormatter={(v: number) => `${fmt(v)} h`} />
              <Tooltip content={<Tip format={(v) => hrs(v)} />} />
              {cls.map((c, i) => <Area key={`${c}r`} dataKey={`${c} range`} name={`${c}, middle half`} stroke="none" fill={SERIES[i % SERIES.length]} fillOpacity={0.12} isAnimationActive={false} connectNulls />)}
              {cls.map((c, i) => <Line key={c} dataKey={c} name={`${c}, median`} stroke={SERIES[i % SERIES.length]} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />)}
            </ComposedChart>
          </ResponsiveContainer>
          <p className="small muted">The shaded band is the middle half of calls (25th to 75th percentile). Stays over 30 days are left out.
            There is no berthing time in the data, so waiting at anchorage can't be told apart from time alongside.</p>
          <div className="scroll" style={{ maxHeight: 320 }}><table>
            <thead><tr><th>{cap(period)}</th>{cls.map((c) => <th key={c}>{c}: median</th>)}{cls.map((c) => <th key={c + '9'}>{c}: slowest 10% over</th>)}</tr></thead>
            <tbody>{[...(h.turn ?? [])].reverse().map((r) => (
              <tr key={r.period as string}><td>{r.period as string}</td>{cls.map((c) => <td key={c}>{hrs((r[c] as TurnStat)?.median)}</td>)}
                {cls.map((c) => <td key={c + '9'}>{hrs((r[c] as TurnStat)?.p90)}</td>)}</tr>))}</tbody>
          </table></div>
        </div>)}
      <div className="cols">
        {rate.some((x) => x.value != null) && (
          <div className="card">
            <header><h2>Container handling rate</h2><span className="muted small">TEU an hour in port, median call</span></header>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={rate} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="period" {...axis} minTickGap={16} />
                <YAxis {...yAxis} />
                <Tooltip content={<Tip format={(v) => `${v.toFixed(1)} TEU an hour`} />} />
                <Line dataKey="value" name="TEU an hour" stroke={C.actual} strokeWidth={2} dot={false} connectNulls isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
            <p className="small muted">TEU handled in a call divided by its hours in port. A falling rate means vessels sit longer for the same cargo.</p>
          </div>)}
        {h.call_size && h.call_size.length > 0 && (
          <div className="card">
            <header><h2>Bigger calls stay longer</h2><span className="muted small">container calls by TEU handled</span></header>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={h.call_size} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke={C.grid} />
                <XAxis dataKey="name" {...axis} />
                <YAxis {...yAxis} tickFormatter={(v: number) => `${fmt(v)} h`} />
                <Tooltip content={<Tip format={(v) => hrs(v)} />} cursor={{ fill: 'var(--panel-2)' }} />
                <Bar dataKey="median" name="Median time in port" fill={C.actual} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
            <div className="scroll"><table>
              <thead><tr><th>Call size (TEU)</th><th>Calls</th><th>Median time in port</th><th>Slowest 10% over</th><th>TEU/h</th></tr></thead>
              <tbody>{h.call_size.map((r) => (
                <tr key={r.name}><td>{r.name}</td><td>{n(r.calls)}</td><td>{hrs(r.median)}</td><td>{hrs(r.p90)}</td><td>{d1(r.teu_per_hour)}</td></tr>))}</tbody>
            </table></div>
          </div>)}
      </div>
      {h.stay_bands && (
        <div className="card">
          <header><h2>How long vessels stay</h2><span className="muted small">calls by time in port</span></header>
          <Legend items={cls.map((c, i) => [c, SERIES[i % SERIES.length]])} />
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={h.stay_bands} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={C.grid} />
              <XAxis dataKey="name" {...axis} />
              <YAxis {...yAxis} />
              <Tooltip content={<Tip format={(v) => `${fmt(v, false)} calls`} />} cursor={{ fill: 'var(--panel-2)' }} />
              {cls.map((c, i) => <Bar key={c} dataKey={c} name={c} fill={SERIES[i % SERIES.length]} isAnimationActive={false} />)}
            </BarChart>
          </ResponsiveContainer>
        </div>)}
      <div className="cols">
        {h.agents && h.agents.length > 0 && (
          <div className="card">
            <header><h2>Time in port by vessel agent</h2><span className="muted small">agents with 5 calls or more</span></header>
            <div className="scroll"><table>
              <thead><tr><th>Agent</th><th>Type</th><th>Calls</th><th>Median</th><th>Slowest 10% over</th></tr></thead>
              <tbody>{h.agents.map((r) => (
                <tr key={`${r.agent}|${r.class}`}><td>{r.agent}</td><td>{r.class}</td><td>{n(r.calls)}</td><td>{hrs(r.median)}</td><td>{hrs(r.p90)}</td></tr>))}</tbody>
            </table></div>
          </div>)}
        {h.longest && h.longest.length > 0 && (
          <div className="card">
            <header><h2>Longest stays</h2><span className="muted small">arrival to departure</span></header>
            <div className="scroll"><table>
              <thead><tr><th>Vessel</th><th>Agent</th><th>Arrived</th><th>Departed</th><th>Days</th></tr></thead>
              <tbody>{h.longest.map((r, i) => (
                <tr key={i}><td>{r.vessel ?? '–'}</td><td>{r.agent ?? '–'}</td><td className="nowrap">{r.arrived}</td><td className="nowrap">{r.departed}</td><td>{d1(r.days)}</td></tr>))}</tbody>
            </table></div>
          </div>)}
      </div>
    </>
  )
}

/** Records worth checking: missing departures, departures before arrival, very long stays. */
export function DataChecks({ h, notes }: { h: PortHandling | null | undefined; notes: string[] }) {
  const items: [string, number | undefined, string][] = h ? [
    ['No departure time', h.open_count, 'Left out of time-in-port figures. Recent arrivals may still be in port.'],
    ['Departs before it arrives', h.backwards, 'The dates are probably swapped or mistyped.'],
    ['Stays over 30 days', h.over_max, 'Left out of medians: lay-ups, repairs or a wrong departure date.'],
  ] : []
  const shown = items.filter(([, v]) => v)
  return (
    <>
      <div className="card">
        <header><h2>Data to check</h2></header>
        {shown.length === 0 && notes.length === 0 && <p className="muted">Nothing to check in the current selection.</p>}
        {shown.length > 0 && <table>
          <thead><tr><th>Issue</th><th>Calls</th><th className="txt">What it means</th></tr></thead>
          <tbody>{shown.map(([k, v, d]) => <tr key={k}><td>{k}</td><td>{n(v)}</td><td className="txt">{d}</td></tr>)}</tbody>
        </table>}
        {notes.length > 0 && <ul className="small muted">{notes.map((x) => <li key={x}>{x}</li>)}</ul>}
      </div>
      {h?.open && h.open.length > 0 && (
        <div className="card">
          <header><h2>No departure recorded</h2><span className="muted small">{n(h.open_count)} calls, oldest first</span></header>
          <div className="scroll"><table>
            <thead><tr><th>Vessel</th><th>Type</th><th>Agent</th><th>Arrived</th></tr></thead>
            <tbody>{h.open.map((r, i) => <tr key={i}><td>{r.vessel ?? '–'}</td><td>{r.class}</td><td>{r.agent ?? '–'}</td><td className="nowrap">{r.arrived}</td></tr>)}</tbody>
          </table></div>
        </div>)}
    </>
  )
}
