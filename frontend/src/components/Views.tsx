import type { Analysis } from '../api'
import { C, fmt, pct, share } from '../format'
import { BreakdownChart, Legend, Pareto, SegmentTrend, Sparkline, TargetChart, TrendChart, VarianceChart } from './Charts'

function Kpi({ label, value, sub, tone, spark }: { label: string; value: string; sub?: string; tone?: string; spark?: (number | null)[] }) {
  return (
    <div className="kpi">
      <div className="l">{label}</div>
      <div className="v">{value}</div>
      {sub && <div className={`small ${tone ?? 'muted'}`}>{sub}</div>}
      {spark && spark.length > 2 && <Sparkline data={spark} />}
    </div>
  )
}
const tone = (v: number | null | undefined) => (v == null ? undefined : v >= 0 ? 'good' : 'bad')

export function Kpis({ a }: { a: Analysis }) {
  const k = a.kpis, m = a.config.measure
  return (
    <div className="kpis">
      <Kpi label={`Total ${m}`} value={fmt(k.total)} sub={`${k.rows.toLocaleString()} records${k.first_label ? ` · ${k.first_label} – ${k.last_label}` : ''}`} />
      {k.last_label && <Kpi label={`Latest (${k.last_label})`} value={fmt(k.last)} sub={`${pct(k.change)} vs previous`} tone={tone(k.change)} spark={k.spark} />}
      {k.yoy != null && <Kpi label="vs same period last year" value={pct(k.yoy)} tone={tone(k.yoy)} sub="year over year" />}
      {a.forecast && <Kpi label={`Forecast next ${a.config.horizon}`} value={fmt(k.forecast_total)}
        sub={`next period ${pct(a.forecast.next_change)}`} tone={tone(a.forecast.next_change)} />}
      {k.attainment != null && <Kpi label={`Target attainment ${a.targets?.ytd.year ?? ''}`} value={share(k.attainment)}
        sub={k.attainment >= 1 ? 'on or above target' : 'below target'} tone={k.attainment >= 1 ? 'good' : 'bad'} />}
      {k.attainment == null && <Kpi label={`Average ${m}`} value={fmt(k.mean)} sub={`median ${fmt(k.median)}`} />}
    </div>
  )
}

export function Insights({ a }: { a: Analysis }) {
  const fired = a.alerts.filter((x) => x.fired)
  const n = a.insights.length + fired.length
  return (
    <div className="card">
      <header><h2>Operational insights</h2><span className="muted small">{n} signal{n === 1 ? '' : 's'} from the current view</span></header>
      <div className="tt-feed">
        {fired.map((x) => (
          <div key={x.id} className="tt-sig bad"><span className="tt-sig-k">alert</span><p>{x.name}</p></div>))}
        {a.insights.map((i, k) => (
          <div key={k} className={`tt-sig ${i.kind}`}>
            <span className="tt-sig-k">{i.kind === 'good' ? 'up' : i.kind === 'bad' ? 'down' : i.kind === 'warn' ? 'watch' : 'note'}</span>
            <p>{i.text}</p></div>))}
        {!n && <p className="muted small">Nothing notable in the current view.</p>}
      </div>
    </div>
  )
}

function Spark({ data }: { data: (number | null)[] }) {
  const v = data.filter((x): x is number => x != null)
  if (v.length < 3) return null
  const lo = Math.min(...v), hi = Math.max(...v), r = hi - lo || 1
  const pts = v.map((x, i) => [(i / (v.length - 1)) * 300, 70 - ((x - lo) / r) * 60] as const)
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const [ex, ey] = pts[pts.length - 1]
  return (
    <svg className="tt-spark" viewBox="0 0 300 76" preserveAspectRatio="none" aria-hidden>
      <defs><linearGradient id="tt-sf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#38bdf8" stopOpacity=".35" /><stop offset="1" stopColor="#38bdf8" stopOpacity="0" /></linearGradient></defs>
      <path d={`${d} L300,76 L0,76 Z`} fill="url(#tt-sf)" />
      <path d={d} fill="none" stroke="#7dd3fc" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <circle cx={ex} cy={ey} r="4" fill="#f1f6ff" stroke="#38bdf8" strokeWidth="2" vectorEffect="non-scaling-stroke" />
    </svg>)
}

export function Overview({ a }: { a: Analysis }) {
  const hasTarget = a.trend.some((p) => p.target != null)
  const k = a.kpis, m = a.config.measure
  const b = a.breakdown
  const top = b?.rows[0]?.value ?? 0
  const arrow = (v: number | null | undefined) => v == null ? '' : v >= 0 ? '▲ ' : '▼ '
  return (
    <div className="tt">
      <section className="tt-hero">
        <div className="tt-id">
          <div className="tt-kicker">Traffic &amp; throughput · traffic deck</div>
          <h2><b>{fmt(k.total)}</b> <span>total {m}</span></h2>
          <p>{k.rows.toLocaleString()} records{k.first_label ? ` · ${k.first_label} – ${k.last_label}` : ''} · by {a.config.period}</p>
          {k.spark && <Spark data={k.spark} />}
        </div>
        <div className="tt-reads">
          {k.last_label && <div className={tone(k.change)}><b>{fmt(k.last)}</b><span>latest · {k.last_label}</span><em>{arrow(k.change)}{pct(k.change)} vs previous</em></div>}
          {k.yoy != null && <div className={tone(k.yoy)}><b>{arrow(k.yoy)}{pct(k.yoy)}</b><span>vs same period last year</span><em>year over year</em></div>}
          {a.forecast && <div className={tone(a.forecast.next_change)}><b>{fmt(k.forecast_total)}</b><span>forecast · next {a.config.horizon}</span><em>{arrow(a.forecast.next_change)}{pct(a.forecast.next_change)} next period</em></div>}
          {k.attainment != null
            ? <div className={k.attainment >= 1 ? 'good' : 'bad'}><b>{share(k.attainment)}</b><span>target {a.targets?.ytd.year ?? ''}</span><em>{k.attainment >= 1 ? 'on or above target' : 'below target'}</em></div>
            : <div><b>{fmt(k.mean)}</b><span>average {m}</span><em>median {fmt(k.median)}</em></div>}
        </div>
      </section>
      {a.trend.length > 0 && (
        <div className="card">
          <header>
            <h2>{m} by {a.config.period}</h2>
            <Legend items={[['Actual', C.actual, 'line'], ...(a.forecast ? [['Forecast', C.forecast, 'dash'] as [string, string, 'dash']] : []),
              ...(hasTarget ? [['Target', C.target, 'dash'] as [string, string, 'dash']] : [])]} />
          </header>
          <TrendChart data={a.trend} />
        </div>
      )}
      <Insights a={a} />
      {b && (
        <div className="cols">
          <div className="card"><header><h2>By {b.column}</h2><span className="muted small">{b.count} value{b.count === 1 ? '' : 's'}</span></header>
            <BreakdownChart b={b} /></div>
          {b.rows[0]?.share != null && (
            <div className="card"><header><h2>Traffic concentration (Pareto)</h2><span className="muted small">share and cumulative share</span></header>
              <Pareto b={b} /></div>
          )}
          {b.trend.length > 1 && (
            <div className="card"><header><h2>{b.column} over time</h2><span className="muted small">top {b.trend_keys.length}</span></header>
              <SegmentTrend rows={b.trend} keys={b.trend_keys} /></div>
          )}
          <div className="card">
            <header><h2>{b.column} ranking</h2><span className="muted small">value, share and change in the last period</span></header>
            <div className="tt-rank">
              {b.rows.map((r, i) => (
                <div key={r.name} className="tt-rrow">
                  <span className="tt-rn">{String(i + 1).padStart(2, '0')}</span>
                  <div className="tt-rmain">
                    <div className="tt-rtop"><span title={r.name}>{r.name}</span><b>{fmt(r.value, false)}</b></div>
                    <span className="tt-rbar"><i style={{ width: `${top ? Math.max(1, ((r.value ?? 0) / top) * 100) : 0}%` }} /></span>
                  </div>
                  <span className="tt-rshare">{share(r.share)}</span>
                  <span className={`tt-rchg ${tone(r.growth) ?? ''}`}>{arrow(r.growth)}{pct(r.growth)}</span>
                </div>))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export function ForecastView({ a }: { a: Analysis }) {
  if (!a.forecast) return (
    <div className="pt-none card">
      <div className="pt-none-ico fc-ico"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M3 17l6-6 4 4 8-8 M15 7h6v6" /></svg></div>
      <h2>Not enough data for a forecast yet</h2>
      <p>A traffic forecast needs a date column and at least 3 periods of port data.</p>
    </div>)
  const f = a.forecast
  const rows = f.table
  const lo = Math.min(...rows.map((r) => r.lower ?? r.forecast ?? Infinity))
  const hi = Math.max(...rows.map((r) => r.upper ?? r.forecast ?? -Infinity))
  const span = hi > lo ? hi - lo : 1
  const P = (v: number | null | undefined) => v == null ? 0 : ((v - lo) / span) * 100
  const ranked = Object.entries(f.scores).sort((x, y) => (x[1] ?? 9) - (y[1] ?? 9))
  return (
    <div className="fc">
      <section className="fc-hero">
        <div className="fc-id">
          <div className="fc-kicker">Traffic forecast · outlook</div>
          <h2>Next period <b>{fmt(f.next)}</b>
            {f.next_change != null && <span className={`fc-chg ${f.next_change >= 0 ? 'up' : 'down'}`}>{f.next_change >= 0 ? '▲' : '▼'} {pct(f.next_change)}</span>}</h2>
          <p>Projected with {f.model_name}, chosen because it had the smallest error on the last {f.holdout} periods held back for testing.</p>
          <div className="fc-reads">
            <div><b>{fmt(f.total)}</b><span>next {rows.length} periods</span></div>
            <div><b>{f.accuracy == null ? '–' : share(f.accuracy)}</b><span>accuracy</span></div>
            <div className={f.anomaly_labels.length ? 'warn' : ''}><b>{f.anomaly_labels.length}</b><span>unusual periods</span></div>
          </div>
        </div>
        <div className="fc-ribbon" aria-label="Forecast range for each coming period">
          {rows.map((r) => (
            <div key={r.period} className="fc-col" title={`${r.period}: ${fmt(r.forecast)} (range ${fmt(r.lower)}–${fmt(r.upper)})`}>
              <div className="fc-col-track">
                <i className="rng" style={{ bottom: `${P(r.lower)}%`, height: `${Math.max(2, P(r.upper) - P(r.lower))}%` }} />
                <i className="pt" style={{ bottom: `${P(r.forecast)}%` }} />
              </div>
              <span>{r.period.replace(/^(\w{3})\w* (\d{2})?(\d{2})$/, '$1 $3')}</span>
            </div>))}
        </div>
      </section>

      <div className="card">
        <header>
          <h2>Forecast: {f.model_name}</h2>
          <Legend items={[['Actual', C.actual, 'line'], ['Forecast', C.forecast, 'dash'], ['95% range', C.forecast], ['Model fit', C.muted, 'dash']]} />
        </header>
        <TrendChart data={a.trend} height={360} showFit showTarget={false} />
        <div className="fc-anom">
          <span className="fc-anom-h">Unusual periods</span>
          {f.anomaly_labels.length ? f.anomaly_labels.map((l) => <span key={l} className="fc-anom-chip">{l}</span>)
            : <span className="muted small">none found</span>}
          <span className="muted small fc-anom-n">circled on the chart · more than 2.6 standard deviations from the model fit</span>
        </div>
      </div>
      <div className="cols">
        <div className="card">
          <header><h2>Model comparison</h2><span className="muted small">error on the last {f.holdout} periods held out</span></header>
          {!ranked.length ? <p className="muted small">Too little history to compare models.</p> : (
            <div className="fc-models">
              {ranked.map(([k, v], i) => (
                <div key={k} className={`fc-model ${k === f.model_name ? 'on' : ''}`}>
                  <span className="fc-rank">{String(i + 1).padStart(2, '0')}</span>
                  <span className="fc-mname"><span>{k}</span>{k === f.model_name && <em>in use</em>}</span>
                  <span className="fc-mbar"><i style={{ width: `${v == null ? 0 : Math.max(0, (1 - v)) * 100}%` }} /></span>
                  <span className="fc-macc"><b>{v == null ? '–' : share(1 - v)}</b><small>err {v == null ? '–' : share(v)}</small></span>
                </div>))}
            </div>)}
        </div>
        <div className="card">
          <header><h2>Traffic forecast table</h2><span className="muted small">total {fmt(f.total)}</span></header>
          <div className="scroll fc-table"><table>
            <thead><tr><th>Period</th><th>Forecast</th><th>Low</th><th>High</th><th>Range</th></tr></thead>
            <tbody>{rows.map((r) => <tr key={r.period}><td>{r.period}</td><td className="fc-f">{fmt(r.forecast, false)}</td>
              <td>{fmt(r.lower, false)}</td><td>{fmt(r.upper, false)}</td>
              <td><span className="fc-rbar"><i style={{ left: `${P(r.lower)}%`, width: `${Math.max(1, P(r.upper) - P(r.lower))}%` }} /><b style={{ left: `${P(r.forecast)}%` }} /></span></td></tr>)}</tbody>
          </table></div>
        </div>
      </div>
    </div>
  )
}

function Gauge({ v }: { v: number | null }) {
  const r = 52, c = 2 * Math.PI * r, f = Math.max(0, Math.min(1, v ?? 0))
  return (
    <svg className="pt-gauge" viewBox="0 0 132 132" width="132" height="132" role="img" aria-label={`${share(v)} of target`}>
      <defs><linearGradient id="pt-g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#38bdf8" /><stop offset="1" stopColor={f >= 1 ? '#34d399' : '#f472b6'} /></linearGradient></defs>
      <circle cx="66" cy="66" r={r} className="trk" />
      {[0.25, 0.5, 0.75].map((k) => <line key={k} x1="66" y1="8" x2="66" y2="14" className="tick" transform={`rotate(${k * 360} 66 66)`} />)}
      <circle cx="66" cy="66" r={r} className="val" stroke="url(#pt-g)" strokeDasharray={`${f * c} ${c}`} transform="rotate(-90 66 66)" />
      <text x="66" y="64" className="big">{v == null ? '–' : share(v)}</text>
      <text x="66" y="84" className="sm">of target</text>
    </svg>)
}

export function TargetsView({ a }: { a: Analysis }) {
  const t = a.targets
  if (!t) return (
    <div className="pt-none card">
      <div className="pt-none-ico"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1.5" /></svg></div>
      <h2>No performance target set yet</h2>
      <p>Choose one in the sidebar to compare actual port performance against it:</p>
      <div className="pt-none-opts">
        <div><b>Last year + growth</b><span>last year’s traffic plus a growth rate</span></div>
        <div><b>Fixed target</b><span>a set figure per period, such as budget TEU</span></div>
        <div><b>Target column</b><span>a column in your data that holds the targets</span></div>
      </div>
    </div>)
  const past = t.rows.filter((r) => !r.future && r.target != null)
  const last = past[past.length - 1]
  let streak = 0
  for (let i = past.length - 1; i >= 0 && (past[i].attainment ?? 0) >= 1; i--) streak++
  const hitRate = t.periods_with_target ? t.periods_hit / t.periods_with_target : null
  return (
    <div className="pt">
      <section className="pt-hero">
        <Gauge v={t.ytd.attainment} />
        <div className="pt-id">
          <div className="pt-kicker">Performance targets · scorecard</div>
          <h2>{t.ytd.year} to date: {fmt(t.ytd.actual)} <span>of {fmt(t.ytd.target)}</span></h2>
          <div className="pt-strip" aria-label="Each period: on target, below target or forecast">
            {t.rows.filter((r) => r.target != null).map((r) => {
              const k = r.future ? 'fc' : (r.attainment ?? 0) >= 1 ? 'hit' : 'miss'
              return <i key={r.period} className={k} title={`${r.period}: ${r.future ? 'forecast ' : ''}${share(r.attainment)}`} />
            })}
          </div>
          <div className="pt-key"><span><i className="hit" />on target</span><span><i className="miss" />below</span><span><i className="fc" />forecast</span></div>
        </div>
        <div className="pt-reads">
          <div><b>{t.periods_hit}<small>/{t.periods_with_target}</small></b><span>periods on target{hitRate != null ? ` · ${share(hitRate)}` : ''}</span></div>
          <div className={streak ? 'good' : ''}><b>{streak}</b><span>on-target streak</span></div>
          {last && <div className={(last.attainment ?? 0) >= 1 ? 'good' : 'bad'}><b>{share(last.attainment)}</b><span>latest · {last.period}</span></div>}
          {t.outlook.target > 0 && <div className={t.outlook.gap >= 0 ? 'good' : 'bad'}><b>{t.outlook.gap >= 0 ? '+' : ''}{fmt(t.outlook.gap)}</b><span>forecast vs target · {share(t.outlook.attainment)}</span></div>}
        </div>
      </section>
      <div className="card">
        <header><h2>Target vs actual</h2>
          <Legend items={[['Met target', C.actual], ['Below target', C.below], ['Forecast', C.forecast], ['Target', C.target, 'dash']]} /></header>
        <TargetChart t={t} />
      </div>
      <div className="cols">
        <div className="card"><header><h2>Variance</h2><Legend items={[['Above', C.good], ['Below', C.bad]]} /></header><VarianceChart t={t} /></div>
        <div className="card"><header><h2>Detail</h2><span className="muted small">bar marks 100% of target</span></header>
          <div className="scroll pt-table"><table>
            <thead><tr><th>Period</th><th>Actual</th><th>Target</th><th>Variance</th><th>Attainment</th></tr></thead>
            <tbody>{t.rows.map((r) => {
              const at = r.attainment
              return (
                <tr key={r.period} className={r.future ? 'fc' : undefined}>
                  <td>{r.period}{r.future && <span className="pt-fc">forecast</span>}</td><td>{fmt(r.future ? r.forecast : r.actual, false)}</td>
                  <td>{fmt(r.target, false)}</td><td className={tone(r.variance)}>{fmt(r.variance, false)}</td>
                  <td>{at == null ? <span className="muted">–</span> : <span className="pt-att"><span className="pt-att-bar"><i className={at != null && at >= 1 ? 'hit' : 'miss'} style={{ width: `${Math.min(100, (at ?? 0) / 1.25 * 100)}%` }} /><em /></span>{share(at)}</span>}</td>
                </tr>)
            })}</tbody>
          </table></div>
        </div>
      </div>
    </div>
  )
}
