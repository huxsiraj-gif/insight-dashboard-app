import { useId } from 'react'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, LineChart, ReferenceLine,
  ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from 'recharts'
import type { Analysis, Row, TrendPoint } from '../api'
import { C, SERIES, fmt, pct, share } from '../format'

/** A bar's gradient fill back to its plain colour, for swatches. */
const solid = (c?: string) => (c?.startsWith('url(#g-') ? `var(--${c.slice(7, -1)})` : c)

type TipItem = { name?: string | number; value?: unknown; color?: string; dataKey?: unknown; payload?: Record<string, unknown> }
type TipProps = { active?: boolean; payload?: readonly TipItem[]; label?: unknown }

export function Tip({ active, payload, label, format = fmt }: TipProps & { format?: (v: number) => string }) {
  if (!active || !payload?.length) return null
  const seen = new Set<string>()
  return (
    <div className="tooltip">
      <b>{String(label ?? '')}</b>
      {payload.map((p) => {
        const name = String(p.name ?? '')
        if (seen.has(name) || p.value == null) return null
        seen.add(name)
        const v = Array.isArray(p.value) ? `${format(p.value[0])} – ${format(p.value[1])}` : format(Number(p.value))
        return <div key={name}><span><i className="swatch" style={{ background: solid(p.color), color: solid(p.color) }} />{name}</span><span>{v}</span></div>
      })}
    </div>
  )
}

export const axis = { tickLine: false, axisLine: false, tick: { fontSize: 11 }, tickMargin: 8 } as const

/** Chart animation: a short draw-in, off when the user turns motion off (Settings → Appearance) or prints. */
export const anim = () => {
  const on = typeof document !== 'undefined' && document.documentElement.dataset.motion !== 'off'
    && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches && !window.matchMedia?.('print').matches
  return { isAnimationActive: on, animationDuration: 650, animationEasing: 'ease-out' as const }
}
const GRAD_KEYS = ['s1', 's2', 's3', 's4', 's5', 's6', 'c-actual', 'c-forecast', 'c-scenario', 'c-below', 'c-target', 'c-good', 'c-bad']
/** Gradient fill for a bar colour: bright at the top, deeper at the base. Defined once in <ChartDefs />. */
export const grad = (color: string) => {
  const m = /^var\(--([\w-]+)\)$/.exec(color)
  return m && GRAD_KEYS.includes(m[1]) ? `url(#g-${m[1]})` : color
}
/** Shared SVG gradients and the line glow, rendered once for the whole app. */
export function ChartDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        {GRAD_KEYS.map((k) => (
          <linearGradient key={k} id={`g-${k}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" style={{ stopColor: `var(--${k})`, stopOpacity: 1 }} />
            <stop offset="100%" style={{ stopColor: `var(--${k})`, stopOpacity: 0.55 }} />
          </linearGradient>))}
        <filter id="glow" x="-10%" y="-40%" width="120%" height="180%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="3.5" result="b" />
          <feColorMatrix in="b" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 .55 0" result="g" />
          <feMerge><feMergeNode in="g" /><feMergeNode in="SourceGraphic" /></feMerge>
        </filter>
      </defs>
    </svg>
  )
}
/** A pulsing marker on the last point of a line (pass the index of the last value). */
export const endDot = (last: number, color: string) =>
  (props: { cx?: number; cy?: number; index?: number }) => props.index === last && props.cx != null && props.cy != null
    ? <g key={props.index} className="end-dot"><circle cx={props.cx} cy={props.cy} r={9} fill={color} className="pulse" />
        <circle cx={props.cx} cy={props.cy} r={4.5} fill={color} stroke="var(--panel)" strokeWidth={2} /></g>
    : <g key={props.index} />
const lastIdx = <T,>(rows: T[], f: (r: T) => unknown) => { for (let i = rows.length - 1; i >= 0; i--) if (f(rows[i]) != null) return i; return -1 }
export { lastIdx }

/** Highlighted point on hover for line charts. */
export const ACTIVE_DOT = { r: 5, strokeWidth: 2, stroke: 'var(--panel)' }
/** Dashed vertical hover guide for line charts. */
export const LINE_CURSOR = { stroke: 'var(--muted)', strokeWidth: 1, strokeDasharray: '4 4' }
/** Soft fade under a line: put inside a chart, then fill={`url(#id)`}. */
export function Fade({ id, color, top = 0.28 }: { id: string; color: string; top?: number }) {
  return (
    <defs>
      <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={color} stopOpacity={top} />
        <stop offset="100%" stopColor={color} stopOpacity={0} />
      </linearGradient>
    </defs>
  )
}
export const yAxis = { ...axis, width: 56, tickFormatter: (v: number) => fmt(v) }

export function Legend({ items }: { items: [string, string, ('line' | 'dash' | 'box')?][] }) {
  return (
    <div className="legend">
      {items.map(([name, color, kind = 'box']) => (
        <span key={name}>
          <i className="swatch" style={kind === 'box' ? { background: color }
            : { background: 'none', borderTop: `2px ${kind === 'dash' ? 'dashed' : 'solid'} ${color}`, height: 0, width: 14 }} />
          {name}
        </span>
      ))}
    </div>
  )
}

export function Sparkline({ data }: { data: (number | null)[] }) {
  const d = data.map((v, i) => ({ i, v }))
  const id = `spark${useId().replace(/:/g, '')}`
  return (
    <ResponsiveContainer width="100%" height={36}>
      <AreaChart data={d} margin={{ top: 4, bottom: 2, left: 0, right: 0 }}>
        <Fade id={id} color={C.actual} top={0.25} />
        <Area dataKey="v" type="monotone" stroke={C.actual} strokeWidth={1.75} fill={`url(#${id})`} dot={false} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export function TrendChart({ data, height = 320, showBand = true, showTarget = true, showFit = false }:
  { data: TrendPoint[]; height?: number; showBand?: boolean; showTarget?: boolean; showFit?: boolean }) {
  const d = data.map((p) => ({ ...p, band: p.lower != null && p.upper != null ? [p.lower, p.upper] : null }))
  const firstFc = data.find((p) => p.forecast != null && p.actual == null)
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={d} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <Fade id="trendFade" color={C.actual} top={0.18} />
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="period" {...axis} minTickGap={24} />
        <YAxis {...yAxis} />
        <Tooltip content={<Tip />} cursor={LINE_CURSOR} />
        <Area dataKey="actual" stroke="none" fill="url(#trendFade)" tooltipType="none" legendType="none" {...anim()} />
        {showBand && <Area dataKey="band" name="95% range" stroke="none" fill={C.forecast} fillOpacity={0.12} {...anim()} />}
        {firstFc && <ReferenceLine x={firstFc.period} stroke={C.muted} strokeDasharray="2 4" />}
        {showFit && <Line type="monotone" dataKey="fitted" name="Model fit" stroke={C.muted} strokeWidth={1} dot={false} strokeDasharray="2 3" {...anim()} />}
        {showTarget && <Line type="monotone" dataKey="target" name="Target" stroke={C.target} strokeWidth={1.5} strokeDasharray="6 4" dot={false} {...anim()} connectNulls />}
        <Line activeDot={ACTIVE_DOT} type="monotone" dataKey="actual" name="Actual" stroke={C.actual} strokeWidth={2.5} {...anim()}
          dot={(props: { cx?: number; cy?: number; payload?: TrendPoint; index?: number }) =>
            props.payload?.anomaly
              ? <circle key={props.index} cx={props.cx} cy={props.cy} r={5} fill="var(--panel)" stroke={C.forecast} strokeWidth={2} />
              : endDot(lastIdx(d, (p) => p.actual), C.actual)(props)} />
        <Line type="monotone" dataKey="forecast" name="Forecast" stroke={C.forecast} strokeWidth={2.5} strokeDasharray="5 4" dot={false} {...anim()} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export function BreakdownChart({ b }: { b: NonNullable<Analysis['breakdown']> }) {
  const rows = b.rows.slice(0, 12)
  return (
    <ResponsiveContainer width="100%" height={Math.max(160, rows.length * 30 + 20)}>
      <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 48, bottom: 0, left: 0 }}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey="name" {...axis} width={110} />
        <Tooltip content={<Tip />} cursor={{ fill: 'var(--panel-2)', radius: 6 } as object} />
        <Bar maxBarSize={56} dataKey="value" name="Value" fill={grad(C.actual)} radius={[0, 6, 6, 0]} {...anim()}
          label={{ position: 'right', formatter: (v: unknown) => fmt(Number(v)), fontSize: 11, fill: 'var(--muted)' }} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export function Pareto({ b }: { b: NonNullable<Analysis['breakdown']> }) {
  const rows = b.rows.slice(0, 15).map((r) => ({ name: r.name, share: r.share, cumulative: r.cumulative }))
  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="name" {...axis} interval={0} angle={rows.length > 6 ? -30 : 0} textAnchor={rows.length > 6 ? 'end' : 'middle'} height={rows.length > 6 ? 50 : 24} />
        <YAxis {...axis} width={44} domain={[0, 1]} tickFormatter={(v: number) => share(v)} />
        <Tooltip content={<Tip format={(v) => share(v)} />} cursor={{ fill: 'var(--panel-2)', radius: 6 } as object} />
        <ReferenceLine y={0.8} stroke={C.muted} strokeDasharray="3 3" label={{ value: '80%', position: 'insideTopRight', fontSize: 11, fill: 'var(--muted)' }} />
        <Bar maxBarSize={56} dataKey="share" name="Share" fill={grad(C.actual)} radius={[6, 6, 0, 0]} {...anim()} />
        <Line activeDot={ACTIVE_DOT} type="monotone" dataKey="cumulative" name="Cumulative" stroke={C.forecast} strokeWidth={2.5} dot={{ r: 3 }} {...anim()} />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export function SegmentTrend({ rows, keys }: { rows: Row[]; keys: string[] }) {
  return (
    <>
      <Legend items={keys.map((k, i) => [k, SERIES[i % SERIES.length], 'line'])} />
      <ResponsiveContainer width="100%" height={260}>
        <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke={C.grid} vertical={false} />
          <XAxis dataKey="period" {...axis} minTickGap={24} />
          <YAxis {...yAxis} />
          <Tooltip content={<Tip />} cursor={LINE_CURSOR} />
          {keys.map((k, i) => <Line activeDot={ACTIVE_DOT} type="monotone" key={k} dataKey={k} name={k} stroke={SERIES[i % SERIES.length]} strokeWidth={2.5} dot={false} {...anim()} />)}
        </LineChart>
      </ResponsiveContainer>
    </>
  )
}

export function TargetChart({ t }: { t: NonNullable<Analysis['targets']> }) {
  const rows = t.rows.map((r) => ({ ...r, value: r.future ? r.forecast : r.actual }))
  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="period" {...axis} minTickGap={24} />
        <YAxis {...yAxis} />
        <Tooltip content={<Tip />} cursor={{ fill: 'var(--panel-2)', radius: 6 } as object} />
        <Bar maxBarSize={56} dataKey="value" name="Actual / forecast" radius={[6, 6, 0, 0]} {...anim()}>
          {rows.map((r, i) => (
            <Cell key={i} fill={grad(r.target != null && (r.value ?? 0) < r.target ? C.below : r.future ? C.forecast : C.actual)}
              fillOpacity={r.future ? 0.55 : 1} />
          ))}
        </Bar>
        <Line type="monotone" dataKey="target" name="Target" stroke={C.target} strokeWidth={2.5} strokeDasharray="6 4" dot={false} {...anim()} connectNulls />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export function VarianceChart({ t }: { t: NonNullable<Analysis['targets']> }) {
  const rows = t.rows.filter((r) => r.variance != null)
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="period" {...axis} minTickGap={24} />
        <YAxis {...yAxis} />
        <ReferenceLine y={0} stroke={C.muted} />
        <Tooltip content={<Tip />} cursor={{ fill: 'var(--panel-2)', radius: 6 } as object} />
        <Bar dataKey="variance" name="Variance" radius={[4, 4, 4, 4]} maxBarSize={40} {...anim()}>
          {rows.map((r, i) => <Cell key={i} fill={(r.variance ?? 0) >= 0 ? C.good : C.bad} fillOpacity={r.future ? 0.5 : 1} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

export function Histogram({ bins }: { bins: { x0: number; x1: number; count: number }[] }) {
  const d = bins.map((b) => ({ ...b, label: `${fmt(b.x0)}–${fmt(b.x1)}` }))
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={d} barCategoryGap={1} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="x0" {...axis} tickFormatter={(v: number) => fmt(v)} minTickGap={20} />
        <YAxis {...axis} width={40} allowDecimals={false} />
        <Tooltip content={({ active, payload }) => active && payload?.length
          ? <div className="tooltip"><b>{(payload[0].payload as { label: string }).label}</b>{String(payload[0].value)} rows</div> : null} />
        <Bar maxBarSize={56} dataKey="count" fill={grad(C.actual)} radius={[6, 6, 0, 0]} {...anim()} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export function Heatmap({ c }: { c: Analysis['correlations'] }) {
  const bg = (v: number | null) => v == null ? 'transparent'
    : `rgba(var(${v >= 0 ? '--heat-pos' : '--heat-neg'}), ${Math.abs(v) * 0.85})`
  return (
    <div className="scroll">
      <table className="heat">
        <thead><tr><th />{c.columns.map((h) => <th key={h} title={h}>{h.length > 10 ? h.slice(0, 9) + '…' : h}</th>)}</tr></thead>
        <tbody>
          {c.matrix.map((row, i) => (
            <tr key={i}><th>{c.columns[i]}</th>
              {row.map((v, j) => (
                <td key={j} style={{ background: bg(v), color: v != null && Math.abs(v) > 0.55 ? '#fff' : undefined }}>
                  {v == null ? '' : v.toFixed(2)}
                </td>))}
            </tr>))}
        </tbody>
      </table>
    </div>
  )
}

export function ScatterPlot({ points, x, y, color, slope, intercept }:
  { points: Row[]; x: string; y: string; color?: string | null; slope: number | null; intercept: number | null }) {
  const groups = new Map<string, Row[]>()
  for (const p of points) {
    const k = color ? String(p[color] ?? '–') : 'All'
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k)!.push(p)
  }
  const keys = [...groups.keys()].sort().slice(0, 6)
  const xs = points.map((p) => Number(p[x]))
  const [lo, hi] = [Math.min(...xs), Math.max(...xs)]
  return (
    <>
      {color && <Legend items={keys.map((k, i) => [k, SERIES[i]])} />}
      <ResponsiveContainer width="100%" height={320}>
        <ScatterChart margin={{ top: 8, right: 12, bottom: 8, left: 0 }}>
          <CartesianGrid stroke={C.grid} />
          <XAxis type="number" dataKey={x} name={x} {...axis} tickFormatter={(v: number) => fmt(v)} domain={['auto', 'auto']} />
          <YAxis type="number" dataKey={y} name={y} {...yAxis} domain={['auto', 'auto']} />
          <ZAxis range={[24, 24]} />
          <Tooltip content={({ active, payload }) => active && payload?.length ? (
            <div className="tooltip">{Object.entries(payload[0].payload as Row).map(([k, v]) =>
              <div key={k}><span>{k}</span><span>{typeof v === 'number' ? fmt(v) : String(v)}</span></div>)}</div>) : null} />
          {keys.map((k, i) => <Scatter key={k} name={k} data={groups.get(k)} fill={SERIES[i]} fillOpacity={0.7} {...anim()} />)}
          {slope != null && intercept != null && Number.isFinite(lo) && (
            <ReferenceLine segment={[{ x: lo, y: intercept + slope * lo }, { x: hi, y: intercept + slope * hi }]}
              stroke={C.forecast} strokeDasharray="5 4" ifOverflow="extendDomain" />
          )}
        </ScatterChart>
      </ResponsiveContainer>
    </>
  )
}

export function ScenarioChart({ w, visible }: { w: import('../api').WhatIf; visible: boolean[] }) {
  const hist = w.history.map((h) => ({ period: h.period, actual: h.value } as Record<string, unknown>))
  const fut = w.periods.map((p, i) => {
    const r: Record<string, unknown> = { period: p, baseline: w.baseline[i], target: w.targets[i] }
    w.scenarios.forEach((s, j) => { r[`s${j}`] = s.values[i] })
    return r
  })
  if (hist.length) {
    const last = hist[hist.length - 1]
    last.baseline = last.actual
    w.scenarios.forEach((_, j) => { last[`s${j}`] = last.actual })
  }
  const data = [...hist, ...fut]
  return (
    <ResponsiveContainer width="100%" height={320}>
      <ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
        <CartesianGrid stroke={C.grid} vertical={false} />
        <XAxis dataKey="period" {...axis} minTickGap={24} />
        <YAxis {...yAxis} />
        <Tooltip content={<Tip />} cursor={LINE_CURSOR} />
        <Line activeDot={ACTIVE_DOT} type="monotone" dataKey="actual" name="Actual" stroke={C.actual} strokeWidth={2.5} dot={false} {...anim()} />
        <Line type="monotone" dataKey="baseline" name="Baseline forecast" stroke={C.forecast} strokeWidth={2.5} strokeDasharray="5 4" dot={false} {...anim()} />
        <Line type="monotone" dataKey="target" name="Target" stroke={C.target} strokeWidth={1.5} strokeDasharray="6 4" dot={false} {...anim()} connectNulls />
        {w.scenarios.map((s, j) => visible[j] !== false && (
          <Line activeDot={ACTIVE_DOT} type="monotone" key={j} dataKey={`s${j}`} name={s.name} stroke={j === 0 ? C.scenario : SERIES[(j + 2) % SERIES.length]}
            strokeWidth={2.5} dot={false} {...anim()} />
        ))}
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export { pct }
