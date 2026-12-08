import { useEffect, useState } from 'react'
import { api, type Config, type DatasetDetail, type SavedItem, type Scenario, type WhatIf } from '../api'
import { C, SERIES, fmt, pct, share } from '../format'
import { Legend, ScenarioChart } from './Charts'

const blank = (n: number): Scenario => ({ name: `Scenario ${n}`, volume_change: 0, driver_change: 0.1, cost_change: 0, extra_spend: 0 })
type Saved = { scenarios: Scenario[]; driver: string | null; cost: string | null; elasticity: number | null }

const sign = (v: number | null | undefined) => v == null ? '' : v > 0 ? 'up' : v < 0 ? 'down' : ''

function Dial({ label, hint, v, on, min = -50, max = 50 }: { label: string; hint: string; v: number; on: (n: number) => void; min?: number; max?: number }) {
  const n = Math.round(v * 1000) / 10
  return (
    <div className={`cs-dial ${sign(v)}`}>
      <div className="cs-dial-top"><span title={hint}>{label}</span></div>
      <div className="cs-dial-row">
        <input type="range" min={min} max={max} step={1} value={Math.max(min, Math.min(max, n))} aria-label={`${label} slider`}
          onChange={(e) => on(Number(e.target.value) / 100)} style={{ ['--p' as string]: `${((Math.max(min, Math.min(max, n)) - min) / (max - min)) * 100}%` }} />
        <span className="cs-dial-in"><input type="number" step={1} value={n} aria-label={`${label} (%)`} onChange={(e) => on(Number(e.target.value) / 100)} /><em>%</em></span>
      </div>
    </div>)
}


export function WhatIfView({ id, cfg, detail }: { id: string; cfg: Config; detail: DatasetDetail }) {
  const nums = detail.columns_info.filter((c) => (cfg.cleaning.types[c.name] ?? c.type) === 'number' && c.name !== cfg.measure).map((c) => c.name)
  const [driver, setDriver] = useState<string | null>(detail.suggested.driver_col)
  const [cost, setCost] = useState<string | null>(detail.suggested.cost_col)
  const [elOverride, setEl] = useState<number | null>(null)
  const [scen, setScen] = useState<Scenario[]>([{ ...blank(1), name: 'Traffic growth', volume_change: 0.05, driver_change: 0.2 }])
  const [visible, setVisible] = useState<boolean[]>([])
  const [w, setW] = useState<WhatIf | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [saved, setSaved] = useState<SavedItem<Saved>[]>([])

  useEffect(() => { api.items<Saved>(id, 'scenarios').then(setSaved).catch(() => {}) }, [id])
  useEffect(() => {
    const t = setTimeout(() => {
      api.whatif(id, { config: cfg, driver_col: driver, cost_col: cost, elasticity: elOverride, scenarios: scen })
        .then((r) => { setW(r); setErr(null) }).catch((e: Error) => setErr(e.message))
    }, 250)
    return () => clearTimeout(t)
  }, [id, cfg, driver, cost, elOverride, scen])

  const upd = (i: number, p: Partial<Scenario>) => setScen(scen.map((s, j) => (j === i ? { ...s, ...p } : s)))
  const [setName, setSetName] = useState('')
  const save = async () => {
    const name = setName.trim() || scen.map((s) => s.name).join(', ')
    const it = await api.addItem<Saved>(id, 'scenarios', name, { scenarios: scen, driver, cost, elasticity: elOverride })
    setSaved([...saved, it]); setSetName('')
  }
  const load = (s: SavedItem<Saved>) => {
    setScen(s.payload.scenarios); setDriver(s.payload.driver); setCost(s.payload.cost); setEl(s.payload.elasticity); setVisible([])
  }
  const g = w?.goal_seek
  const colour = (j: number) => j === 0 ? C.scenario : SERIES[(j + 2) % SERIES.length]
  const res = (i: number) => w?.scenarios[i]
  const best = w?.scenarios.length ? w.scenarios.reduce((b, s) => (s.total > b.total ? s : b)) : null
  const maxAbs = Math.max(0.01, ...(w?.scenarios.map((s) => Math.abs(s.change ?? 0)) ?? [0]))

  return (
    <div className="cs">
      <section className="cs-hero">
        <div className="cs-id">
          <div className="cs-kicker">Capacity scenarios · planning deck</div>
          <h2>Test what changes would do to {cfg.measure}</h2>
          <p>Set traffic, tariff and cost changes for up to five scenarios. Each is projected from the baseline traffic forecast{w ? ` over the next ${w.periods.length} periods` : ''}.</p>
        </div>
        <div className="cs-reads">
          <div><b>{w ? fmt(w.baseline_total) : '–'}</b><span>baseline</span></div>
          <div className={best && (best.change ?? 0) > 0 ? 'good' : best && (best.change ?? 0) < 0 ? 'bad' : ''} title={best?.name}>
            <b>{best ? pct(best.change) : '–'}</b><span>{best ? `best · ${best.name}` : 'best scenario'}</span></div>
          <div className={w?.target_total != null ? (w.baseline_total >= w.target_total ? 'good' : 'bad') : ''}>
            <b>{w?.target_total != null ? share(w.baseline_total / w.target_total) : 'none'}</b><span>baseline vs target</span></div>
          <div><b>{w ? w.elasticity.used.toFixed(2) : '–'}</b><span>elasticity</span></div>
        </div>
      </section>

      <section className="card cs-model">
        <header><h2>Capacity drivers</h2>
          {w && <span className="cs-chip">{w.elasticity.method} · {w.elasticity.n} points{w.elasticity.se != null ? ` · ±${w.elasticity.se.toFixed(2)}` : ''}</span>}
        </header>
        <div className="cs-model-grid">
          <label><span>Driver column</span><em>tariff, vessel calls, crane hours…</em>
            <select value={driver ?? ''} onChange={(e) => setDriver(e.target.value || null)}>
              <option value="">None</option>{nums.map((c) => <option key={c}>{c}</option>)}
            </select></label>
          <label><span>Cost column</span><em>for operating margin</em>
            <select value={cost ?? ''} onChange={(e) => setCost(e.target.value || null)}>
              <option value="">None</option>{nums.map((c) => <option key={c}>{c}</option>)}
            </select></label>
          <label><span>Elasticity override</span><em>leave blank to use the estimate</em>
            <input type="number" step={0.05} placeholder={w ? `estimated ${w.elasticity.value.toFixed(2)}` : 'estimated'} value={elOverride ?? ''}
              onChange={(e) => setEl(e.target.value === '' ? null : Number(e.target.value))} /></label>
          <div className="cs-effect">
            <span>10% more {driver ?? 'driver'} gives</span>
            <b>{w ? pct(Math.pow(1.1, w.elasticity.used) - 1) : '–'}</b>
            <span>{cfg.measure}</span>
          </div>
        </div>
        <div className="cs-formula"><span>scenario</span> = baseline forecast × (1 + traffic volume) × (1 + driver change)<sup>elasticity</sup></div>
      </section>

      <section className="card">
        <header className="cs-scen-h"><h2>Operating scenarios</h2>
          <span className="muted small">{scen.length} of 5</span></header>
        <div className="cs-scens">
          {scen.map((s, i) => {
            const r = res(i)
            const hidden = visible[i] === false
            return (
              <div className={`cs-scen ${hidden ? 'off' : ''}`} key={i} style={{ ['--sc' as string]: colour(i) }}>
                <div className="cs-scen-top">
                  <span className="cs-swatch" />
                  <input className="cs-scen-name" value={s.name} aria-label="Scenario name" onChange={(e) => upd(i, { name: e.target.value })} />
                  <button className="ghost cs-ico" title={hidden ? 'Show on chart' : 'Hide from chart'} aria-pressed={!hidden}
                    onClick={() => { const v = [...visible]; v[i] = !hidden ? false : true; setVisible(v) }}>{hidden ? '◌' : '●'}</button>
                  <button className="ghost cs-ico" title="Remove" aria-label={`Remove ${s.name}`} onClick={() => { setScen(scen.filter((_, j) => j !== i)); setVisible(visible.filter((_, j) => j !== i)) }}>✕</button>
                </div>
                <div className="cs-dials">
                  <Dial label="Traffic volume" hint="Change in port traffic" v={s.volume_change} on={(v) => upd(i, { volume_change: v })} />
                  <Dial label="Tariff / driver" hint="Change in the driver column" v={s.driver_change} on={(v) => upd(i, { driver_change: v })} />
                  <Dial label="Operating cost" hint="Change in operating cost" v={s.cost_change} on={(v) => upd(i, { cost_change: v })} />
                  <div className="cs-dial">
                    <div className="cs-dial-top"><span>Extra cost</span></div>
                    <input type="number" className="cs-extra" aria-label="Extra cost" value={s.extra_spend} onChange={(e) => upd(i, { extra_spend: Number(e.target.value) })} />
                  </div>
                </div>
                <div className="cs-out">
                  <div><span>projected</span><b>{r ? fmt(r.total) : '–'}</b></div>
                  <div><span>vs baseline</span><b className={sign(r?.change)}>{r ? pct(r.change) : '–'}</b></div>
                  {w?.target_total != null && <div><span>vs target</span><b className={r && (r.attainment ?? 0) >= 1 ? 'up' : 'down'}>{r ? share(r.attainment) : '–'}</b></div>}
                  {w?.cost_ratio != null && <div><span>margin</span><b>{r ? fmt(r.profit) : '–'}</b></div>}
                </div>
              </div>)
          })}
          {scen.length < 5 && (
            <button className="cs-add" onClick={() => setScen([...scen, blank(scen.length + 1)])}>
              <span>+</span>Add scenario</button>)}
        </div>
        <div className="cs-sets">
          <form className="cs-save" onSubmit={(e) => { e.preventDefault(); save() }}>
            <input value={setName} aria-label="Name for this set" placeholder={scen.map((s) => s.name).join(', ') || 'Name this set'} onChange={(e) => setSetName(e.target.value)} />
            <button className="primary">Save set</button>
          </form>
          {saved.length > 0 && (
            <div className="cs-saved"><span>Saved sets</span>
              {saved.map((s) => <button key={s.id} className="cs-set" onClick={() => load(s)} title={`Load ${s.name}`}>{s.name}</button>)}</div>)}
        </div>
      </section>

      {err && <div className="error">{err}</div>}
      {w && (
        <>
          <section className="card">
            <header><h2>Throughput projection</h2>
              <Legend items={[['Actual', C.actual, 'line'], ['Baseline', C.forecast, 'dash'], ['Target', C.target, 'dash'],
                ...w.scenarios.map((s, j) => [s.name, colour(j), 'line'] as [string, string, 'line'])]} />
            </header>
            <ScenarioChart w={w} visible={visible} />
          </section>
          <div className="cols">
            <section className="card">
              <header><h2>Compare</h2><span className="muted small">next {w.periods.length} periods</span></header>
              <div className="cs-cmp">
                <div className="cs-row head"><span>Scenario</span><span title={cfg.measure}>{cfg.measure}</span><span>vs baseline</span><span />{w.target_total != null && <span>of target</span>}</div>
                <div className="cs-row base"><span className="cs-n"><i style={{ background: C.forecast }} />Baseline</span><b>{fmt(w.baseline_total)}</b>
                  <span className="cs-bar"><i className="mid" /></span><span className="cs-c">–</span>
                  {w.target_total != null && <span className={`cs-t ${w.baseline_total >= w.target_total ? 'up' : 'down'}`}>{share(w.baseline_total / w.target_total)}</span>}</div>
                {w.scenarios.map((s, j) => {
                  const c = s.change ?? 0
                  return (
                    <div className="cs-row" key={j}>
                      <span className="cs-n" title={s.name}><i style={{ background: colour(j) }} />{s.name}</span><b>{fmt(s.total)}</b>
                      <span className="cs-bar"><i className="mid" /><i className={c >= 0 ? 'pos' : 'neg'}
                        style={{ width: `${(Math.abs(c) / maxAbs) * 50}%`, [c >= 0 ? 'left' : 'right']: '50%' }} /></span>
                      <span className={`cs-c ${sign(s.change)}`}>{pct(s.change)}</span>
                      {w.target_total != null && <span className={`cs-t ${(s.attainment ?? 0) >= 1 ? 'up' : 'down'}`}>{share(s.attainment)}</span>}
                    </div>)
                })}
              </div>
              {w.cost_ratio != null && (
                <div className="cs-margin">
                  <div className="cs-margin-h">Operating margin</div>
                  <div className="cs-margin-row"><span>Baseline</span><b>{fmt(w.baseline_profit)}</b></div>
                  {w.scenarios.map((s, j) => <div className="cs-margin-row" key={j}><span>{s.name}</span><b>{fmt(s.profit)}</b></div>)}
                  <p className="small muted">Uses the last 12 periods’ cost ratio ({share(w.cost_ratio)}), adjusted by each scenario’s cost change, minus extra cost.</p>
                </div>)}
            </section>
            <section className="card">
              <header><h2>What it takes to reach the target</h2></header>
              {!g ? <p className="cs-empty">Set a performance target in the sidebar to see what it takes to reach it.</p> : (
                <>
                  <div className="cs-gap">
                    <div className="cs-gap-top"><span>baseline <b>{fmt(g.baseline_total)}</b></span><span>target <b>{fmt(g.target_total)}</b></span></div>
                    <div className="cs-gap-bar"><i style={{ width: `${Math.min(100, (g.baseline_total / g.target_total) * 100)}%` }} className={g.volume_needed > 0 ? 'short' : 'ok'} /></div>
                    <div className={`cs-gap-big ${g.volume_needed > 0 ? 'down' : 'up'}`}>
                      <b>{g.volume_needed > 0 ? `+${pct(g.volume_needed, false)}` : pct(-g.volume_needed, false)}</b>
                      <span>{g.volume_needed > 0 ? 'more traffic needed to close the gap' : 'the baseline already beats the target by'}</span></div>
                  </div>
                  <ul className="cs-steps">
                    {g.driver_change_needed != null && g.volume_needed > 0 && (
                      <li><span className="dot info" />Or change {driver} by <b>{pct(g.driver_change_needed)}</b> on its own (at elasticity {w.elasticity.used.toFixed(2)}).</li>)}
                    {w.scenarios.map((s, j) => s.vs_target != null && (
                      <li key={j}><span className={`dot ${s.vs_target >= 0 ? 'good' : 'bad'}`} />
                        <span><b>{s.name}</b> {s.vs_target >= 0 ? 'beats' : 'misses'} the target by <b>{fmt(Math.abs(s.vs_target))}</b>.</span></li>))}
                  </ul>
                </>)}
            </section>
          </div>
        </>
      )}
    </div>
  )
}
