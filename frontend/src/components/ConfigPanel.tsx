import type { ColType, Config, DatasetDetail } from '../api'

interface Props { detail: DatasetDetail; cfg: Config; set: (c: Config) => void }

export function ConfigPanel({ detail, cfg, set }: Props) {
  const types = { ...detail.types, ...cfg.cleaning.types }
  const cols = (t: ColType) => detail.columns_info.filter((c) => types[c.name] === t).map((c) => c.name)
  const dates = cols('date'), nums = cols('number'), cats = cols('category')
  const up = (patch: Partial<Config>) => set({ ...cfg, ...patch })
  const upT = (patch: Partial<Config['target']>) => up({ target: { ...cfg.target, ...patch } })
  const upC = (patch: Partial<Config['cleaning']>) => up({ cleaning: { ...cfg.cleaning, ...patch } })

  return (
    <>
      <section>
        <h3>Port KPI</h3>
        <label>Operational measure (TEU, tonnes, calls…)
          <select value={cfg.measure} onChange={(e) => up({ measure: e.target.value })}>
            {nums.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <div className="grid2">
          <label>Summarise as
            <select value={cfg.agg} onChange={(e) => up({ agg: e.target.value as Config['agg'] })}>
              {['sum', 'mean', 'median', 'count', 'min', 'max'].map((a) => <option key={a}>{a}</option>)}
            </select>
          </label>
          <label>Period
            <select value={cfg.period} onChange={(e) => up({ period: e.target.value as Config['period'] })} disabled={!cfg.date_col}>
              {['day', 'week', 'month', 'quarter', 'year'].map((a) => <option key={a}>{a}</option>)}
            </select>
          </label>
        </div>
        <label>Date (arrival, berthing, month…)
          <select value={cfg.date_col ?? ''} onChange={(e) => up({ date_col: e.target.value || null })}>
            <option value="">None</option>
            {dates.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
        <label>Compare by (port, berth, vessel type…)
          <select value={cfg.segment_col ?? ''} onChange={(e) => up({ segment_col: e.target.value || null })}>
            <option value="">None</option>
            {cats.map((c) => <option key={c}>{c}</option>)}
          </select>
        </label>
      </section>

      <section>
        <h3>Traffic forecast</h3>
        <div className="grid2">
          <label>Periods ahead
            <input type="number" min={1} max={60} value={cfg.horizon}
              onChange={(e) => up({ horizon: Math.max(1, Math.min(60, Number(e.target.value) || 1)) })} />
          </label>
          <label>Model
            <select value={cfg.model} onChange={(e) => up({ model: e.target.value as Config['model'] })}>
              <option value="auto">Auto (best fit)</option>
              <option value="holt_winters">Holt-Winters</option>
              <option value="holt">Holt</option>
              <option value="linear">Linear</option>
            </select>
          </label>
        </div>
      </section>

      <section>
        <h3>Performance target</h3>
        <label>Compare against
          <select value={cfg.target.mode} onChange={(e) => upT({ mode: e.target.value as Config['target']['mode'] })}>
            <option value="none">No performance target</option>
            <option value="yoy">Last year's traffic + growth</option>
            <option value="flat">Fixed target per period (e.g. budget TEU)</option>
            <option value="column" disabled={!nums.length}>Target / budget column</option>
          </select>
        </label>
        {cfg.target.mode === 'yoy' && (
          <label>Growth over last year (%)
            <input type="number" step={1} value={Math.round(cfg.target.growth * 1000) / 10}
              onChange={(e) => upT({ growth: Number(e.target.value) / 100 })} />
          </label>
        )}
        {cfg.target.mode === 'flat' && (
          <label>Target per period
            <input type="number" value={cfg.target.value} onChange={(e) => upT({ value: Number(e.target.value) })} />
          </label>
        )}
        {cfg.target.mode === 'column' && (
          <label>Target column
            <select value={cfg.target.column ?? ''} onChange={(e) => upT({ column: e.target.value || null })}>
              <option value="">Choose…</option>
              {nums.filter((c) => c !== cfg.measure).map((c) => <option key={c}>{c}</option>)}
            </select>
          </label>
        )}
      </section>

      <section>
        <h3>Filters (port, berth, vessel type, cargo…)</h3>
        {cats.length === 0 && <span className="muted small">No category columns</span>}
        {cats.map((c) => {
          const info = detail.columns_info.find((x) => x.name === c)
          const sel = cfg.filters[c] ?? []
          const toggle = (v: string) => {
            const next = sel.includes(v) ? sel.filter((x) => x !== v) : [...sel, v]
            const f = { ...cfg.filters, [c]: next }
            if (!next.length) delete f[c]
            up({ filters: f })
          }
          return (
            <details key={c} open={sel.length > 0}>
              <summary className="small">{c}{sel.length ? ` (${sel.length})` : ''}</summary>
              <div className="chips" style={{ marginTop: 6 }}>
                {(info?.values ?? []).slice(0, 40).map((v) => (
                  <button key={v} className={`chip ${sel.includes(v) ? 'on' : ''}`} onClick={() => toggle(v)}>{v}</button>
                ))}
              </div>
            </details>
          )
        })}
        <label className="row"><input type="checkbox" checked={cfg.exclude_outliers}
          onChange={(e) => up({ exclude_outliers: e.target.checked })} />Exclude outlier records</label>
      </section>

      <section>
        <h3>Data cleaning</h3>
        <label>Missing numbers
          <select value={cfg.cleaning.missing} onChange={(e) => upC({ missing: e.target.value as Config['cleaning']['missing'] })}>
            <option value="keep">Leave blank</option>
            <option value="zero">Fill with 0</option>
            <option value="prev">Copy previous row</option>
            <option value="drop">Drop records missing date/KPI</option>
          </select>
        </label>
        <label className="row"><input type="checkbox" checked={cfg.cleaning.drop_duplicates}
          onChange={(e) => upC({ drop_duplicates: e.target.checked })} />
          Remove duplicate rows{detail.duplicates ? ` (${detail.duplicates})` : ''}</label>
        <details>
          <summary className="small">Column types</summary>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
            {detail.columns_info.map((c) => (
              <label key={c.name} className="row" style={{ justifyContent: 'space-between' }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.name}</span>
                <select style={{ width: 110 }} value={types[c.name]}
                  onChange={(e) => upC({ types: { ...cfg.cleaning.types, [c.name]: e.target.value as ColType } })}>
                  {['number', 'date', 'category', 'text'].map((t) => <option key={t}>{t}</option>)}
                </select>
              </label>
            ))}
          </div>
        </details>
      </section>
    </>
  )
}
