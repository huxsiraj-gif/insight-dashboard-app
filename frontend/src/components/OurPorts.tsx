import { useCallback, useEffect, useMemo, useState } from 'react'
import { api, type Config, type PortBreakdown, type PortResult } from '../api'
import { fmt, share } from '../format'
import { FACILITIES, GALLERY, HISTORY, KINDS, SERVICES, findFacility, type Facility } from '../mplPorts'
import type { PortSettings } from './PortView'
import { PortNetwork } from './PortNetwork'

interface Props {
  id: string | null; cfg: Config | null; ps: PortSettings | null
  setCfg: (c: Config) => void; openPortOps: () => void; openSettings: () => void
}

type Volume = { name: string; calls?: number; teu?: number; tonnes?: number; share?: number | null; revenue?: number }

export function OurPorts({ id, cfg, ps, setCfg, openPortOps, openSettings }: Props) {
  const [sel, setSel] = useState<Facility>(FACILITIES[0])
  const [aerial, setAerial] = useState(false)
  const [r, setR] = useState<PortResult | null>(null)
  const [lightbox, setLightbox] = useState<number | null>(null)
  const [year, setYear] = useState(HISTORY.length - 1)

  useEffect(() => {
    if (!id || !cfg || !ps) { setR(null); return }
    api.port(id, { filters: cfg.filters, period: cfg.period, roles: ps.roles, berths: ps.berths, cleaning: cfg.cleaning })
      .then(setR).catch(() => setR(null))
  }, [id, cfg, ps])

  // the user's own figures per facility, when the data has a port/terminal column
  const byPort: PortBreakdown | undefined = r?.breakdowns.find((b) => b.by === 'port') ?? r?.breakdowns.find((b) => b.by === 'terminal')
  const vol = useMemo(() => {
    const m = new Map<string, Volume>()
    for (const row of byPort?.rows ?? []) {
      const f = findFacility(row.name)
      if (f && !m.has(f.id)) m.set(f.id, row as Volume)
    }
    return m
  }, [byPort])
  const measure = byPort?.sort ?? 'calls'
  const maxVol = Math.max(1, ...[...vol.values()].map((v) => Number(v[measure as keyof Volume] ?? 0)))
  const mine = vol.get(sel.id)

  const pick = useCallback((f: Facility) => { setSel(f); setAerial(false) }, [])
  const filterTo = () => {
    if (!cfg || !byPort?.column || !mine) return
    setCfg({ ...cfg, filters: { ...cfg.filters, [byPort.column]: [mine.name] } }); openPortOps()
  }

  useEffect(() => {
    if (lightbox == null) return
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null)
      if (e.key === 'ArrowRight') setLightbox((i) => ((i ?? 0) + 1) % GALLERY.length)
      if (e.key === 'ArrowLeft') setLightbox((i) => ((i ?? 0) - 1 + GALLERY.length) % GALLERY.length)
      e.stopPropagation()
    }
    window.addEventListener('keydown', on, true)
    return () => window.removeEventListener('keydown', on, true)
  }, [lightbox])

  const totals = r?.kpis.filter((k) => ['calls', 'teu', 'tonnes'].includes(k.key)) ?? []
  const unitName = measure === 'teu' ? 'TEU' : measure

  const kindLabel = (k: string) => k === 'Port under development' ? 'Under development' : k === 'Regional port' ? 'Regional ports' : k === 'Local harbour' ? 'Local harbours (not ports)' : k === 'Main port' ? 'Main port' : k + 's'
  const kindKey = (k: string) => k === 'Main port' ? 'main' : k === 'Regional port' ? 'reg' : k === 'Terminal' ? 'term' : k === 'Local harbour' ? 'local' : 'dev'

  return (
    <div className="op">
      <section className="hero op-hero" style={{ backgroundImage: 'url(/ports/hero.webp)' }}>
        <div className="hero-in">
          <span className="hero-kicker">Our ports · Maldives Ports Limited · since 1986</span>
          <h2>The gateway to the Maldivian economy</h2>
          <p>The main port at Malé and two regional ports, Kulhudhuffushi in the north and Hithadhoo in Addu, with Hulhumalé Terminal next to MCH,
            two local harbours and Thilafushi Port under development. 100% government owned.</p>
          <div className="hero-stats">
            {totals.length ? totals.map((k) => (
              <div key={k.key}><b>{fmt(k.value)}</b><span>{k.label} in your data</span></div>
            )) : <>
              <div><b>3</b><span>ports: Malé, Kulhudhuffushi, Hithadhoo</span></div>
              <div><b>102 m</b><span>MCH main quay</span></div>
              <div><b>−9.25 m</b><span>MCH depth (CD)</span></div>
            </>}
          </div>
        </div>
      </section>

      <section className="card op-dir">
        <header><h2>Facilities</h2><span className="small muted">{FACILITIES.length} sites · pick one to see its details</span></header>
        <div className="op-groups">
          {KINDS.map((k) => (
            <div key={k} className={`op-group k-${kindKey(k)}`}>
              <span className="op-group-h"><i />{kindLabel(k)}</span>
              <div className="op-tiles">
                {FACILITIES.filter((f) => f.kind === k).map((f) => (
                  <button key={f.id} className={`op-tile ${f.id === sel.id ? 'on' : ''}`} aria-pressed={f.id === sel.id} onClick={() => pick(f)}>
                    <b>{f.short}</b><span>{f.name}</span></button>))}
              </div>
            </div>))}
        </div>
      </section>

      <div className="ports-grid">
        <div className="card map-card">
          <header><h2>Where we operate</h2><span className="small muted">north to south · click a port</span></header>
          <PortNetwork sel={sel} pick={pick} unit={unitName}
            value={(f) => { const v = vol.get(f.id); return v ? { v: Number(v[measure as keyof Volume] ?? 0), of: maxVol } : null }} />
          {vol.size > 0 && <p className="small muted" style={{ margin: 0 }}>Bars show {unitName} in your data, current filters.</p>}
        </div>

        <div className={`card port-detail op-detail v3 k-${kindKey(sel.kind)}`}>
          <header className="op-dh">
            <span className="op-code">{sel.short}</span>
            <div className="op-dh-t"><span className="op-kind">{sel.kind}</span><h2>{sel.name}</h2></div>
          </header>
          <div className="op-dbody">
            <figure className="op-fig">
              <img key={sel.id + aerial} src={aerial && sel.aerial ? sel.aerial : sel.photo} alt={sel.name} />
              {sel.aerial && (
                <div className="segmented photo-toggle">
                  <button className={!aerial ? 'on' : ''} onClick={() => setAerial(false)}>Photo</button>
                  <button className={aerial ? 'on' : ''} onClick={() => setAerial(true)}>Aerial</button>
                </div>)}
            </figure>
            <div className="op-dinfo">
              <span className="op-role">{sel.role}</span>
              <p>{sel.text}</p>
            </div>
          </div>
          <div className="op-block">
            <span className="op-sub">Key facts</span>
            <dl className="op-specs">{sel.facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
          </div>
          <div className="op-block">
            <span className="op-sub">Services</span>
            <div className="op-svc">{sel.services.map((s) => <span key={s}>{s}</span>)}</div>
          </div>

          <div className="in-data">
            <span className="op-sub">In your data</span>
            {!id ? <span className="small muted">No port data yet. <button className="linkish" onClick={openSettings}>Upload it in Settings</button>.</span>
              : !byPort ? <span className="small muted">Your table has no port or terminal column, so figures can’t be split by port.{' '}
                <button className="linkish" onClick={openSettings}>Set it in Settings → Column roles</button>.</span>
              : !mine ? <span className="small muted">No rows matched {sel.short} in the “{byPort.column}” column.</span>
              : <>
                <div className="mini-stats">
                  {mine.calls != null && <div><b>{fmt(mine.calls)}</b><span>vessel calls</span></div>}
                  {mine.teu != null && <div><b>{fmt(mine.teu)}</b><span>TEU</span></div>}
                  {mine.tonnes != null && <div><b>{fmt(mine.tonnes)}</b><span>tonnes</span></div>}
                  {mine.share != null && <div><b>{share(mine.share)}</b><span>share of total</span></div>}
                </div>
                <button className="primary" onClick={filterTo}>Open Port operations for {sel.short}</button>
              </>}
          </div>
        </div>
      </div>

      {vol.size > 1 && (
        <div className="card">
          <header><h2>Share by port</h2><span className="small muted">{measure === 'teu' ? 'TEU' : measure} · current filters · click to select</span></header>
          <div className="share-bars">
            {FACILITIES.filter((f) => vol.has(f.id)).sort((a, b) => Number(vol.get(b.id)![measure as keyof Volume] ?? 0) - Number(vol.get(a.id)![measure as keyof Volume] ?? 0)).map((f) => {
              const v = Number(vol.get(f.id)![measure as keyof Volume] ?? 0)
              return (
                <button key={f.id} className={`share-row ${f.id === sel.id ? 'on' : ''}`} onClick={() => pick(f)}>
                  <span>{f.name}</span><i style={{ width: `${(v / maxVol) * 100}%` }} /><b>{fmt(v)}</b>
                </button>)
            })}
          </div>
        </div>
      )}

      <div className="card">
        <header><h2>Our services</h2><span className="small muted">open a card to see what it covers</span></header>
        <div className="services op-services">
          {SERVICES.map((s, i) => (
            <details key={s.title} className="service">
              <summary><span className="op-n">{String(i + 1).padStart(2, '0')}</span><b>{s.title}</b><span className="small muted">{s.text}</span>
                <span className="op-more">{s.items.length} services</span></summary>
              <div className="chips">{s.items.map((i) => <span key={i} className="chip">{i}</span>)}</div>
            </details>))}
        </div>
      </div>

      <div className="card">
        <header><h2>Milestones</h2><span className="small muted">click a year</span></header>
        <div className="timeline">
          {HISTORY.map(([y_], i) => (
            <button key={y_} className={i === year ? 'on' : ''} onClick={() => setYear(i)}><i />{y_}</button>))}
        </div>
        <div className="milestone op-ms">
          <span className="op-ms-y">{HISTORY[year][0]}</span>
          <p>{HISTORY[year][1]}</p>
          <div className="op-ms-nav">
            <span>{String(year + 1).padStart(2, '0')} / {String(HISTORY.length).padStart(2, '0')}</span>
            <button className="ghost" aria-label="Earlier milestone" disabled={year === 0} onClick={() => setYear(year - 1)}>‹</button>
            <button className="ghost" aria-label="Later milestone" disabled={year === HISTORY.length - 1} onClick={() => setYear(year + 1)}>›</button>
          </div>
        </div>
      </div>

      <div className="card">
        <header><h2>Gallery</h2><span className="small muted">photos: port.mv</span></header>
        <div className="gallery op-gallery">
          {GALLERY.map(([src, cap], i) => (
            <button key={src} onClick={() => setLightbox(i)} title={cap}><img src={src} alt={cap} loading="lazy" /></button>))}
        </div>
      </div>

      {lightbox != null && (
        <div className="lightbox" onClick={() => setLightbox(null)}>
          <button className="lb-nav prev" aria-label="Previous" onClick={(e) => { e.stopPropagation(); setLightbox((lightbox - 1 + GALLERY.length) % GALLERY.length) }}>‹</button>
          <figure onClick={(e) => e.stopPropagation()}>
            <img src={GALLERY[lightbox][0]} alt={GALLERY[lightbox][1]} />
            <figcaption>{GALLERY[lightbox][1]} · {lightbox + 1} / {GALLERY.length}</figcaption>
          </figure>
          <button className="lb-nav next" aria-label="Next" onClick={(e) => { e.stopPropagation(); setLightbox((lightbox + 1) % GALLERY.length) }}>›</button>
        </div>
      )}
    </div>
  )
}
