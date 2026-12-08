import { useMemo, useState } from 'react'
import { Bar, CartesianGrid, ComposedChart, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, BarChart } from 'recharts'
import type { PortHandling } from '../api'
import { C, SERIES, fmt } from '../format'
import { ACTIVE_DOT, anim, axis, grad, Legend, LINE_CURSOR, Tip, yAxis } from './Charts'
import { Icon } from './Icon'

type M = NonNullable<PortHandling['monthly']>[number]
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const UNLOAD = 'var(--s1)', LOAD = 'var(--s2)', LOADED_GREEN = 'var(--s3)', TOTAL = 'var(--c-target)'
const YEAR_COLORS = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)', 'var(--c-scenario)', 'var(--c-target)']
const k = (v: unknown) => fmt(Number(v))

function Chips({ years, on, toggle }: { years: number[]; on: (y: number) => boolean; toggle: (y: number) => void }) {
  return <div className="chips">{years.map((y) => <button key={y} className={on(y) ? 'on' : ''} aria-pressed={on(y)} onClick={() => toggle(y)}>{y}</button>)}</div>
}

function Card({ title, sub, right, children }: { title: string; sub?: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="card tcard">
      <header><div><h2>{title}</h2>{sub && <p className="small muted">{sub}</p>}</div>{right}</header>
      {children}
    </section>
  )
}

const sum = (rows: M[], f: (r: M) => number | null | undefined) => rows.reduce((a, r) => a + (f(r) ?? 0), 0)

/** Year-to-date cards, yearly and quarterly comparisons, monthly volume and TEU per call by year. */
export function Throughput({ h }: { h: PortHandling }) {
  const rows = h.monthly ?? []
  const years = useMemo(() => [...new Set(rows.map((r) => r.year))].sort(), [rows])
  const last = rows[rows.length - 1]
  const [ytdPick, setYtd] = useState<boolean | null>(null)
  const [year, setYear] = useState<number | null>(null)
  const [multi, setMulti] = useState<number[] | null>(null)
  const [dir, setDir] = useState<'unload' | 'both' | 'load'>('both')
  const [qMeasure, setQMeasure] = useState<'total' | 'unload' | 'load'>('total')
  if (!rows.length || !last) return null
  const hasTeu = rows.some((r) => r.unload != null)
  const hasFt = rows.some((r) => r.ft != null)
  const upTo = last.month
  const ytd = ytdPick ?? upTo < 12   // an unfinished latest year is compared month for month
  const inYtd = (r: M) => r.month <= upTo
  const yr = (y: number, only = false) => rows.filter((r) => r.year === y && (!only || inYtd(r)))
  const prevY = last.year - 1
  const cards = [
    hasTeu && { icon: 'ship', label: 'Container', unit: 'TEU', now: sum(yr(last.year), (r) => (r.unload ?? 0) + (r.load ?? 0)),
      before: years.includes(prevY) ? sum(yr(prevY, true), (r) => (r.unload ?? 0) + (r.load ?? 0)) : null },
    hasFt && { icon: 'anchor', label: 'Conventional', unit: 'FT', now: sum(yr(last.year), (r) => r.ft), before: years.includes(prevY) ? sum(yr(prevY, true), (r) => r.ft) : null },
  ].filter(Boolean) as { icon: string; label: string; unit: string; now: number; before: number | null }[]

  const yearly = years.map((y) => {
    const rs = yr(y, ytd)
    const u = sum(rs, (r) => r.unload), l = sum(rs, (r) => r.load)
    return { year: String(y), total: u + l, unload: u, load: l }
  })
  const sel = year ?? last.year
  const monthly = MONTHS.map((name, i) => {
    const r = rows.find((x) => x.year === sel && x.month === i + 1)
    return { name, unload: r?.unload ?? null, load: r?.load ?? null, calls: r?.calls ?? null, total: r ? (r.unload ?? 0) + (r.load ?? 0) : null }
  })
  const picked = multi ?? years.slice(-3)
  const perCall = MONTHS.map((name, i) => Object.fromEntries([['name', name], ...picked.map((y) => {
    const r = rows.find((x) => x.year === y && x.month === i + 1)
    const v = r && r.calls ? (dir === 'unload' ? (r.unload ?? 0) : dir === 'load' ? (r.load ?? 0) : (r.unload ?? 0) + (r.load ?? 0)) / r.calls : null
    return [String(y), v]
  })]))
  const qYears = years.slice(-4)
  const quarterly = [1, 2, 3, 4].map((q) => Object.fromEntries([['name', `Q${q}`], ...qYears.map((y) => {
    const rs = rows.filter((r) => r.year === y && Math.ceil(r.month / 3) === q)
    const v = rs.length ? sum(rs, (r) => (qMeasure === 'unload' ? r.unload : qMeasure === 'load' ? r.load : (r.unload ?? 0) + (r.load ?? 0))) : null
    return [String(y), v]
  })]))
  const period = ytd ? `Jan–${MONTHS[upTo - 1]}` : 'full year'

  return (
    <>
      {cards.length > 0 && (
        <div className="ytd">
          {cards.map((c) => {
            const ch = c.before ? c.now / c.before - 1 : null
            return (
              <div key={c.label} className="ytd-card">
                <span className="ytd-label"><Icon name={c.icon} size={18} />{c.label}</span>
                <b>{fmt(c.now, false)}</b>
                <span className="small muted">{c.unit} year to date ({last.year})
                  {ch != null && <span className={ch >= 0 ? 'good' : 'bad'}> {ch >= 0 ? '↗' : '↘'} {Math.abs(ch * 100).toFixed(1)}%</span>}</span>
                {ch != null && <span className="tiny muted">vs Jan–{MONTHS[upTo - 1]} {prevY}</span>}
              </div>)
          })}
        </div>)}

      {hasTeu && (<>
        <Card title="Yearly container throughput, unloaded and loaded" sub={`TEU on container vessels, ${period}`}
          right={<select aria-label="Months counted" value={ytd ? 'ytd' : 'full'} onChange={(e) => setYtd(e.target.value === 'ytd')} style={{ width: 160 }}>
            <option value="full">Full year</option><option value="ytd">Year to date (Jan–{MONTHS[upTo - 1]})</option></select>}>
          <Legend items={[['Throughput', TOTAL], ['Unloaded', UNLOAD], ['Loaded', LOADED_GREEN]]} />
          <ResponsiveContainer width="100%" height={340}>
            <BarChart data={yearly} margin={{ top: 24, right: 8, bottom: 0, left: 0 }} barGap={2}>
              <CartesianGrid vertical={false} stroke={C.grid} strokeDasharray="3 3" />
              <XAxis dataKey="year" {...axis} />
              <YAxis {...yAxis} />
              <Tooltip content={<Tip format={(v) => `${fmt(v, false)} TEU`} />} cursor={{ fill: 'var(--panel-2)', radius: 6 } as object} />
              <Bar maxBarSize={56} dataKey="total" name="Throughput" fill={grad(TOTAL)} radius={[6, 6, 0, 0]} {...anim()}><LabelList dataKey="total" position="top" fontSize={11} fill="var(--text)" formatter={k} /></Bar>
              <Bar maxBarSize={56} dataKey="unload" name="Unloaded" fill={grad(UNLOAD)} radius={[6, 6, 0, 0]} {...anim()}>{yearly.length <= 6 && <LabelList dataKey="unload" position="top" fontSize={10} fill="var(--muted)" formatter={k} />}</Bar>
              <Bar maxBarSize={56} dataKey="load" name="Loaded" fill={grad(LOADED_GREEN)} radius={[6, 6, 0, 0]} {...anim()}>{yearly.length <= 6 && <LabelList dataKey="load" position="top" fontSize={10} fill="var(--muted)" formatter={k} />}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Monthly TEU volume" sub="Unloaded and loaded TEU stacked, with container vessel calls">
          <Chips years={years} on={(y) => y === sel} toggle={setYear} />
          <Legend items={[['Unloaded', UNLOAD], ['Loaded', LOAD], ['Vessel calls', TOTAL, 'line']]} />
          <ResponsiveContainer width="100%" height={340}>
            <ComposedChart data={monthly} margin={{ top: 24, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={C.grid} strokeDasharray="3 3" />
              <XAxis dataKey="name" {...axis} />
              <YAxis yAxisId="t" {...yAxis} />
              <YAxis yAxisId="c" orientation="right" {...axis} width={36} allowDecimals={false} />
              <Tooltip content={<Tip format={(v) => fmt(v, false)} />} cursor={{ fill: 'var(--panel-2)', radius: 6 } as object} />
              <Bar maxBarSize={56} yAxisId="t" dataKey="unload" name="Unloaded TEU" stackId="m" fill={grad(UNLOAD)} {...anim()} />
              <Bar maxBarSize={56} yAxisId="t" dataKey="load" name="Loaded TEU" stackId="m" fill={grad(LOAD)} radius={[6, 6, 0, 0]} {...anim()}>
                <LabelList dataKey="total" position="top" fontSize={11} fill="var(--text)" formatter={(v: unknown) => (v == null ? '' : k(v))} /></Bar>
              <Line activeDot={ACTIVE_DOT} yAxisId="c" dataKey="calls" name="Vessel calls" stroke={TOTAL} strokeWidth={2.5} type="monotone" dot={{ r: 4, fill: TOTAL }} {...anim()} />
            </ComposedChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Average TEU per call, year by year" sub="Pick years to compare TEU per container vessel call"
          right={<div className="segmented" role="group" aria-label="Direction">
            {([['unload', 'Unloaded'], ['both', 'Both'], ['load', 'Loaded']] as const).map(([d, l]) =>
              <button key={d} className={dir === d ? 'on' : ''} onClick={() => setDir(d)}>{l}</button>)}</div>}>
          <Chips years={years} on={(y) => picked.includes(y)}
            toggle={(y) => setMulti(picked.includes(y) ? picked.filter((x) => x !== y) : [...picked, y].sort())} />
          <Legend items={picked.map((y) => [String(y), YEAR_COLORS[years.indexOf(y) % YEAR_COLORS.length], 'line'])} />
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={perCall} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
              <CartesianGrid stroke={C.grid} strokeDasharray="3 3" />
              <XAxis dataKey="name" {...axis} />
              <YAxis {...yAxis} />
              <Tooltip content={<Tip format={(v) => `${fmt(v, false)} TEU a call`} />} cursor={LINE_CURSOR} />
              {picked.map((y) => <Line activeDot={ACTIVE_DOT} key={y} dataKey={String(y)} name={String(y)} stroke={YEAR_COLORS[years.indexOf(y) % YEAR_COLORS.length]}
                strokeWidth={2.5} type="monotone" dot={{ r: 4 }} connectNulls {...anim()} />)}
            </LineChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Quarterly container throughput" sub={`Each quarter, ${qYears[0]}–${qYears[qYears.length - 1]}`}
          right={<select aria-label="Measure" value={qMeasure} onChange={(e) => setQMeasure(e.target.value as typeof qMeasure)} style={{ width: 150 }}>
            <option value="total">Throughput</option><option value="unload">Unloaded</option><option value="load">Loaded</option></select>}>
          <Legend items={qYears.map((y, i) => [String(y), SERIES[i % SERIES.length]])} />
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={quarterly} margin={{ top: 20, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={C.grid} strokeDasharray="3 3" />
              <XAxis dataKey="name" {...axis} />
              <YAxis {...yAxis} />
              <Tooltip content={<Tip format={(v) => `${fmt(v, false)} TEU`} />} cursor={{ fill: 'var(--panel-2)', radius: 6 } as object} />
              {qYears.map((y, i) => <Bar maxBarSize={56} key={y} dataKey={String(y)} name={String(y)} fill={grad(SERIES[i % SERIES.length])} radius={[6, 6, 0, 0]} {...anim()} />)}
            </BarChart>
          </ResponsiveContainer>
          <p className="small muted">The latest quarter may be incomplete: the data runs to {MONTHS[upTo - 1]} {last.year}.</p>
        </Card>
      </>)}
    </>
  )
}
