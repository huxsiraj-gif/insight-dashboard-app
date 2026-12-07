import { useEffect, useState } from 'react'
import { api, type Config, type DatasetDetail, type SavedItem, type Scenario, type WhatIf } from '../api'
import { C, SERIES, fmt, pct, share } from '../format'
import { Legend, ScenarioChart } from './Charts'

const blank = (n: number): Scenario => ({ name: `Scenario ${n}`, volume_change: 0, driver_change: 0.1, cost_change: 0, extra_spend: 0 })
type Saved = { scenarios: Scenario[]; driver: string | null; cost: string | null; elasticity: number | null }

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
  const pctIn = (v: number, on: (n: number) => void) => (
    <input type="number" step={1} value={Math.round(v * 1000) / 10} onChange={(e) => on(Number(e.target.value) / 100)} />)
  const save = async () => {
    const name = prompt('Name this set of operating scenarios', scen.map((s) => s.name).join(', '))
    if (!name) return
    const it = await api.addItem<Saved>(id, 'scenarios', name, { scenarios: scen, driver, cost, elasticity: elOverride })
    setSaved([...saved, it])
  }
  const g = w?.goal_seek

  return (
    <>
      <div className="card">
        <header><h2>Capacity drivers</h2>
          {w && <span className="small muted">Elasticity of {cfg.measure} to {driver ?? '–'}: <b>{w.elasticity.used.toFixed(2)}</b>
            {' '}({w.elasticity.method}, {w.elasticity.n} points{w.elasticity.se != null ? `, ±${w.elasticity.se.toFixed(2)}` : ''})</span>}
        </header>
        <div className="grid2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
          <label>Driver column (tariff, vessel calls, crane hours…)
            <select value={driver ?? ''} onChange={(e) => setDriver(e.target.value || null)}>
              <option value="">None</option>{nums.map((c) => <option key={c}>{c}</option>)}
            </select></label>
          <label>Cost column (for operating margin)
            <select value={cost ?? ''} onChange={(e) => setCost(e.target.value || null)}>
              <option value="">None</option>{nums.map((c) => <option key={c}>{c}</option>)}
            </select></label>
          <label>Elasticity override
            <input type="number" step={0.05} placeholder="estimated" value={elOverride ?? ''}
              onChange={(e) => setEl(e.target.value === '' ? null : Number(e.target.value))} /></label>
        </div>
        <p className="small muted">A 10% change in the driver changes {cfg.measure} by about {w ? pct(Math.pow(1.1, w.elasticity.used) - 1) : '–'}.
          Scenario = baseline traffic forecast × (1 + traffic volume change) × (1 + driver change)<sup>elasticity</sup>.</p>
      </div>

      <div className="card">
        <header><h2>Operating scenarios</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            {saved.length > 0 && (
              <select style={{ width: 180 }} value="" onChange={(e) => {
                const s = saved.find((x) => x.id === e.target.value); if (!s) return
                setScen(s.payload.scenarios); setDriver(s.payload.driver); setCost(s.payload.cost); setEl(s.payload.elasticity)
              }}><option value="">Load saved…</option>{saved.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>)}
            <button onClick={save}>Save</button>
            <button onClick={() => setScen([...scen, blank(scen.length + 1)])} disabled={scen.length >= 5}>Add scenario</button>
          </div>
        </header>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {scen.map((s, i) => (
            <div className="scen" key={i}>
              <label>Name<input value={s.name} onChange={(e) => upd(i, { name: e.target.value })} /></label>
              <label>Traffic volume %{pctIn(s.volume_change, (v) => upd(i, { volume_change: v }))}</label>
              <label>Tariff / driver %{pctIn(s.driver_change, (v) => upd(i, { driver_change: v }))}</label>
              <label>Operating cost %{pctIn(s.cost_change, (v) => upd(i, { cost_change: v }))}</label>
              <label>Extra cost<input type="number" value={s.extra_spend} onChange={(e) => upd(i, { extra_spend: Number(e.target.value) })} /></label>
              <div style={{ display: 'flex', gap: 4 }}>
                <button className="ghost" title="Show or hide" onClick={() => { const v = [...visible]; v[i] = v[i] === false; setVisible(v) }}>
                  {visible[i] === false ? '◌' : '●'}</button>
                <button className="ghost" title="Remove" onClick={() => setScen(scen.filter((_, j) => j !== i))}>✕</button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {err && <div className="error">{err}</div>}
      {w && (
        <>
          <div className="card">
            <header><h2>Throughput projection</h2>
              <Legend items={[['Actual', C.actual, 'line'], ['Baseline', C.forecast, 'dash'], ['Target', C.target, 'dash'],
                ...w.scenarios.map((s, j) => [s.name, j === 0 ? C.scenario : SERIES[(j + 2) % SERIES.length], 'line'] as [string, string, 'line'])]} />
            </header>
            <ScenarioChart w={w} visible={visible} />
          </div>
          <div className="cols">
            <div className="card">
              <header><h2>Compare</h2><span className="muted small">next {w.periods.length} periods</span></header>
              <table>
                <thead><tr><th>Scenario</th><th>{cfg.measure}</th><th>vs baseline</th>{w.cost_ratio != null && <th>Margin</th>}{w.target_total != null && <th>vs target</th>}</tr></thead>
                <tbody>
                  <tr><td>Baseline</td><td>{fmt(w.baseline_total)}</td><td>–</td>{w.cost_ratio != null && <td>{fmt(w.baseline_profit)}</td>}
                    {w.target_total != null && <td className={w.baseline_total >= w.target_total ? 'good' : 'bad'}>{share(w.baseline_total / w.target_total)}</td>}</tr>
                  {w.scenarios.map((s) => (
                    <tr key={s.name}><td>{s.name}</td><td>{fmt(s.total)}</td><td className={(s.change ?? 0) >= 0 ? 'good' : 'bad'}>{pct(s.change)}</td>
                      {w.cost_ratio != null && <td>{fmt(s.profit)}</td>}
                      {w.target_total != null && <td className={(s.attainment ?? 0) >= 1 ? 'good' : 'bad'}>{share(s.attainment)}</td>}</tr>))}
                </tbody>
              </table>
              {w.cost_ratio != null && <p className="small muted">Margin uses the last 12 periods' cost ratio ({share(w.cost_ratio)}), adjusted by each scenario's cost change, minus extra cost.</p>}
            </div>
            <div className="card">
              <header><h2>What it takes to reach the target</h2></header>
              {!g ? <p className="muted">Set a performance target in the sidebar to see what it takes to reach it.</p> : (
                <ul className="insights">
                  <li><span className="dot info" /><span>Target for the next {w.periods.length} periods is <b>{fmt(g.target_total)}</b>, against a baseline forecast of <b>{fmt(g.baseline_total)}</b>.</span></li>
                  <li><span className={`dot ${g.volume_needed > 0 ? 'warn' : 'good'}`} />
                    {g.volume_needed > 0 ? `Port traffic needs to rise ${pct(g.volume_needed)} to close the gap.` : `The baseline already beats target by ${pct(-g.volume_needed, false)}.`}</li>
                  {g.driver_change_needed != null && g.volume_needed > 0 && (
                    <li><span className="dot info" />Or change {driver} by {pct(g.driver_change_needed)} on its own (at elasticity {w.elasticity.used.toFixed(2)}).</li>)}
                  {w.scenarios.map((s) => s.vs_target != null && (
                    <li key={s.name}><span className={`dot ${s.vs_target >= 0 ? 'good' : 'bad'}`} />
                      {s.name} {s.vs_target >= 0 ? 'beats' : 'misses'} the target by {fmt(Math.abs(s.vs_target))}.</li>))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </>
  )
}
