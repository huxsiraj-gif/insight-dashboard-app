import { useEffect, useState } from 'react'
import { api, type Dataset, type ImportPreview, type ImportSheet, type SyncReport } from '../api'
import { FACILITIES, KINDS } from '../mplPorts'

const NONE = '__none'
const realPort = (p?: string | null) => (p && p !== NONE ? p : null)

const sqlName = (s: string) => {
  let n = s.trim().replace(/[^0-9a-zA-Z]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase() || 'sheet'
  if (/^\d/.test(n)) n = `sheet_${n}`
  return n.slice(0, 60)
}

/** Step 2 of an upload: choose a table and key for each sheet, see the changes, then import. */
export function ImportDialog({ preview, datasets, onClose, onDone }:
  { preview: ImportPreview; datasets: Dataset[]; onClose: () => void; onDone: (table: string) => void }) {
  // the template's instructions sheet is not data
  const [sheets, setSheets] = useState<ImportSheet[]>(preview.sheets.map((s) => ({ ...s, skip: /^(read ?me|instructions|guide)$/i.test(s.sheet.trim()) })))
  const [busy, setBusy] = useState(false)
  const [results, setResults] = useState<SyncReport[] | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const update = (i: number, patch: Partial<ImportSheet>) => setSheets((all) => all.map((s, j) => (j === i ? { ...s, ...patch } : s)))

  const commit = async () => {
    setBusy(true); setErr(null)
    try {
      setResults(await api.importCommit(preview.import_id, sheets.map(({ index, target, key_columns, remove_missing, skip, port }) =>
        ({ index, target: target.mode === 'new' ? { ...target, table: sqlName(target.table) } : target, key_columns, remove_missing, skip, port: realPort(port) }))))
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const active = sheets.filter((s) => !s.skip)
  const noPort = active.some((s) => !s.has_port_column && !s.port)
  const blocked = active.some((s) => s.plan.error) || !active.length

  return (
    <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal">
        <header className="modal-head">
          <div><h2>Import {preview.filename}</h2>
            <span className="small muted">{results ? 'Done' : `${sheets.length} sheet${sheets.length > 1 ? 's' : ''}; the first row of each sheet gives the column names`}</span></div>
          <button className="ghost" onClick={onClose} disabled={busy}>✕</button>
        </header>
        {results ? <Results results={results} onOpen={(t) => onDone(t)} /> : (
          <>
            <div className="modal-body">
              {sheets.map((s, i) => <SheetCard key={s.index} importId={preview.import_id} s={s} datasets={datasets} set={(p) => update(i, p)} />)}
            </div>
            {err && <div className="error">{err}</div>}
            <footer className="modal-foot">
              <span className="small muted">
                {active.reduce((n, s) => n + (s.plan.inserted ?? 0), 0).toLocaleString()} new rows ·{' '}
                {active.reduce((n, s) => n + (s.plan.updated ?? 0), 0).toLocaleString()} updated ·{' '}
                {active.reduce((n, s) => n + (s.plan.unchanged ?? 0), 0).toLocaleString()} unchanged
              </span>
              <span style={{ flex: 1 }} />
              {noPort && <span className="small warn">Choose the port or terminal for each sheet</span>}
              <button onClick={onClose} disabled={busy}>Cancel</button>
              <button className="primary" onClick={commit} disabled={busy || blocked || noPort}>{busy ? 'Importing…' : 'Import to database'}</button>
            </footer>
          </>
        )}
      </div>
    </div>
  )
}

function SheetCard({ importId, s, datasets, set }:
  { importId: string; s: ImportSheet; datasets: Dataset[]; set: (p: Partial<ImportSheet>) => void }) {
  const [planning, setPlanning] = useState(false)
  const key = JSON.stringify([s.target, s.key_columns, s.remove_missing, s.port])
  const [lastKey, setLastKey] = useState(key)

  useEffect(() => {
    if (key === lastKey) return
    setPlanning(true)
    const t = setTimeout(() => {
      const target = s.target.mode === 'new' ? { ...s.target, table: sqlName(s.target.table) } : s.target
      api.importPlan(importId, { index: s.index, target, key_columns: s.key_columns, remove_missing: s.remove_missing, port: realPort(s.port) })
        .then((plan) => { set({ plan }); setLastKey(key) })
        .catch((e: Error) => set({ plan: { ...s.plan, error: e.message } }))
        .finally(() => setPlanning(false))
    }, 300)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const p = s.plan
  const existing = s.target.mode === 'existing' ? datasets.find((d) => d.id === s.target.table) : undefined
  const pickTarget = (v: string) => {
    if (v === '__new') set({ target: { mode: 'new', table: sqlName(s.sheet) }, key_columns: s.key_columns, remove_missing: false })
    else set({ target: { mode: 'existing', table: v }, key_columns: datasets.find((d) => d.id === v)?.key_columns ?? [] })
  }
  const toggleKey = (c: string) => set({ key_columns: s.key_columns.includes(c) ? s.key_columns.filter((k) => k !== c) : [...s.key_columns, c] })

  return (
    <section className={`sheet ${s.skip ? 'skipped' : ''}`}>
      <div className="sheet-head">
        <label className="row"><input type="checkbox" checked={!s.skip} onChange={(e) => set({ skip: !e.target.checked })} />
          <b>{s.sheet}</b></label>
        <span className="small muted">{s.rows.toLocaleString()} rows · {s.headers.length} columns</span>
      </div>
      {!s.skip && <>
        <div className={`port-ask ${!s.has_port_column && !s.port ? 'todo' : ''}`}>
          <label>Which port or terminal is this data for?
            {s.has_port_column ? <span className="small">From the port column in the sheet (several ports in one sheet).</span> : (
              <select value={s.port ?? ''} onChange={(e) => set({ port: e.target.value || null })}>
                <option value="">Choose the location…</option>
                <option value={NONE}>All of MPL / not for one location</option>
                {KINDS.map((k) => (
                  <optgroup key={k} label={k === 'Local harbour' ? 'Local harbours (not ports)' : k}>
                    {FACILITIES.filter((f) => f.kind === k).map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}
                  </optgroup>))}
              </select>)}
          </label>
          {!s.has_port_column && <span className="small muted">
            {s.port === NONE ? 'No location is saved; these rows are not split by port.' : s.port ? 'Saved in a Port column on every row, so files from different ports can go into the same table.'
              : 'The sheet has no port column. Choose where these figures are from, so they are analysed as the right port, terminal or harbour.'}</span>}
        </div>
        <div className="grid2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}>
          <label>Save to
            <select value={s.target.mode === 'new' ? '__new' : s.target.table} onChange={(e) => pickTarget(e.target.value)}>
              <option value="__new">A new table</option>
              {datasets.length > 0 && <optgroup label="Update an existing table">
                {datasets.map((d) => <option key={d.id} value={d.id}>{d.name} ({d.table_name})</option>)}
              </optgroup>}
            </select>
          </label>
          {s.target.mode === 'new' ? (
            <label>Table name
              <input value={s.target.table} onChange={(e) => set({ target: { mode: 'new', table: e.target.value } })} />
              {sqlName(s.target.table) !== s.target.table && <span className="small">saved as <code>{sqlName(s.target.table)}</code></span>}
            </label>
          ) : (
            <label className="row" style={{ alignSelf: 'end' }}>
              <input type="checkbox" checked={s.remove_missing} onChange={(e) => set({ remove_missing: e.target.checked })} />
              Delete table rows that are not in this sheet
            </label>
          )}
        </div>
        <div>
          <div className="small muted" style={{ margin: '10px 0 6px' }}>
            Key columns: rows with the same key are updated instead of added again.
            {!s.key_columns.length && ' None chosen: whole rows are compared, so only rows that are not already in the table are added.'}
          </div>
          <div className="chips">
            {s.headers.map((h) => (
              <button key={h.column} className={`chip ${s.key_columns.includes(h.column) ? 'on' : ''}`} onClick={() => toggleKey(h.column)}
                title={`column ${h.column}`}>{s.key_columns.includes(h.column) ? '🔑 ' : ''}{h.name}</button>))}
          </div>
        </div>
        <div className="plan">
          {planning ? <span className="muted small">Checking changes…</span> : p.error ? <div className="error">{p.error}</div> : <>
            <span className="badge add">+{p.inserted.toLocaleString()} new</span>
            {!p.new_table && <span className="badge upd">{p.updated.toLocaleString()} updated</span>}
            {!p.new_table && <span className="badge">{p.unchanged.toLocaleString()} unchanged</span>}
            {p.deleted > 0 && <span className="badge fired">{p.deleted.toLocaleString()} deleted</span>}
            {p.new_table ? <span className="small muted">creates table <code>{p.table}</code></span>
              : <span className="small muted">into <code>{p.table}</code>{existing ? ` (${existing.rows.toLocaleString()} rows now)` : ''}</span>}
            {p.duplicate_keys_in_file > 0 && <span className="small warn">{p.duplicate_keys_in_file} repeated keys in the sheet; the last one is used</span>}
            {p.values_not_converted > 0 && <span className="small warn">{p.values_not_converted} values don't match their column type and are left empty</span>}
            {p.columns_not_in_file.length > 0 && <span className="small muted">not in this sheet (left as they are): {p.columns_not_in_file.join(', ')}</span>}
          </>}
        </div>
        {!p.error && p.columns && (
          <details>
            <summary className="small">Columns</summary>
            <table style={{ marginTop: 6 }}>
              <thead><tr><th>Excel header</th><th>Table column</th><th>Type</th><th /></tr></thead>
              <tbody>{p.columns.map((c) => (
                <tr key={c.column}><td>{c.name}</td><td><code>{c.column}</code></td><td>{c.type}</td>
                  <td>{c.new && !p.new_table ? <span className="badge add">new column</span> : ''}</td></tr>))}</tbody>
            </table>
          </details>
        )}
      </>}
    </section>
  )
}

function Results({ results, onOpen }: { results: SyncReport[]; onOpen: (t: string) => void }) {
  return (
    <div className="modal-body">
      {results.map((r) => (
        <section key={r.table + r.sheet} className="sheet">
          <div className="sheet-head"><b>{r.sheet}</b>
            {r.error ? <span className="bad small">{r.error}</span> : <button className="primary" onClick={() => onOpen(r.table)}>Open</button>}</div>
          {!r.error && <p className="small" style={{ margin: 0 }}>
            {r.new_table ? 'Created' : 'Updated'} table <code>{r.table}</code>: {r.inserted.toLocaleString()} rows added,
            {' '}{r.updated.toLocaleString()} updated, {r.unchanged.toLocaleString()} unchanged{r.deleted ? `, ${r.deleted} deleted` : ''}.
            {r.added_columns.length > 0 && ` New columns: ${r.added_columns.join(', ')}.`} The table now has {r.row_count?.toLocaleString()} rows.</p>}
        </section>))}
    </div>
  )
}
