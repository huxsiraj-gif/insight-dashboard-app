import { Fragment, useEffect, useMemo, useState } from 'react'
import { api, type Config, type PortBreakdown, type PortResult } from '../api'
import { fmt, share } from '../format'
import { ATOLLS, FACILITIES, GALLERY, HISTORY, KINDS, SERVICES, findFacility, type Facility } from '../mplPorts'
import type { PortSettings } from './PortView'

interface Props {
  id: string | null; cfg: Config | null; ps: PortSettings | null
  setCfg: (c: Config) => void; openPortOps: () => void; openSettings: () => void
}

// map projection for the schematic chart of the atolls
const W = 240, H = 520
const x = (lon: number) => ((lon - 72.55) / 1.25) * W
const y = (lat: number) => ((7.3 - lat) / 8.2) * H
// zoomed-in panel for the Greater Malé facilities
const IX = 300, IY = 150, IW = 200, IH = 150
// the Malé facilities sit within a few km of each other, so they are spread out by hand in the panel
const INSET: Record<string, [number, number]> = { tlf: [0.14, 0.55], thilafushi: [0.14, 0.55], mswh: [0.5, 0.78], mch: [0.56, 0.52], mnh: [0.72, 0.3], hmt: [0.88, 0.62] }
const ix = (f: Facility) => IX + (INSET[f.id]?.[0] ?? 0.5) * IW
const iy = (f: Facility) => IY + (INSET[f.id]?.[1] ?? 0.5) * IH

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

  const pick = (f: Facility) => { setSel(f); setAerial(false) }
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
  const male = FACILITIES.filter((f) => f.region === 'Greater Malé')
  const dot = (f: Facility) => 6 + 10 * Math.sqrt(Number(vol.get(f.id)?.[measure as keyof Volume] ?? 0) / maxVol)

  return (
    <>
      <section className="hero" style={{ backgroundImage: 'url(/ports/hero.webp)' }}>
        <div className="hero-in">
          <span className="hero-kicker">Maldives Ports Limited · since 1986</span>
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

      <div className="port-groups">
        {KINDS.map((k) => (
          <div key={k} className="port-group">
            <span className="small muted">{k === 'Port under development' ? 'Under development' : k === 'Regional port' ? 'Regional ports' : k === 'Local harbour' ? 'Local harbours (not ports)' : k}</span>
            <div className="chips">
              {FACILITIES.filter((f) => f.kind === k).map((f) => (
                <button key={f.id} className={`chip ${f.id === sel.id ? 'on' : ''}`} onClick={() => pick(f)}>
                  <b>{f.short}</b> {f.name}</button>))}
            </div>
          </div>))}
      </div>

      <div className="ports-grid">
        <div className="card map-card">
          <header><h2>Where we operate</h2><span className="small muted">click a port</span></header>
          <svg viewBox={`0 0 ${IX + IW + 10} ${H}`} className="atoll-map" role="img" aria-label="Map of MPL ports in the Maldives">
            {ATOLLS.map(([la, lo, rl, ro], i) => (
              <ellipse key={i} cx={x(lo)} cy={y(la)} rx={(ro / 1.25) * W} ry={(rl / 8.2) * H} className="atoll" />))}
            <line x1={0} x2={W} y1={y(0)} y2={y(0)} className="equator" /><text x={4} y={y(0) - 4} className="map-label">Equator</text>
            {/* Greater Malé panel */}
            <path d={`M${x(73.5)},${y(4.18)} L${IX},${IY + IH / 2}`} className="leader" />
            <rect x={IX} y={IY} width={IW} height={IH} rx={10} className="inset" />
            <text x={IX + 8} y={IY + 16} className="map-label">Greater Malé</text>
            {male.map((f) => (
              <g key={f.id} className={`pin ${f.id === sel.id ? 'on' : ''} ${f.kind === 'Port under development' ? 'dev' : ''}`} onClick={() => pick(f)} tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && pick(f)}>
                <circle cx={ix(f)} cy={iy(f)} r={dot(f)} /><text x={ix(f)} y={iy(f) - dot(f) - 4}>{f.short}</text>
              </g>))}
            {FACILITIES.filter((f) => f.region !== 'Greater Malé').map((f) => (
              <g key={f.id} className={`pin ${f.id === sel.id ? 'on' : ''} ${f.kind === 'Port under development' ? 'dev' : ''}`} onClick={() => pick(f)} tabIndex={0}
                onKeyDown={(e) => e.key === 'Enter' && pick(f)}>
                <circle cx={x(f.lon)} cy={y(f.lat)} r={dot(f)} />
                <text x={x(f.lon) + dot(f) + 6} y={y(f.lat) + 4} className="side">{f.short} · {f.kind}</text>
              </g>))}
            <circle cx={x(73.5)} cy={y(4.18)} r={5} className="male-dot" />
          </svg>
          <p className="small muted" style={{ margin: 0 }}>Schematic, not to scale.{vol.size > 0 && ` Circle size shows ${measure === 'teu' ? 'TEU' : measure} in your data.`}</p>
        </div>

        <div className="card port-detail">
          <div className="port-photo">
            <img key={sel.id + aerial} src={aerial && sel.aerial ? sel.aerial : sel.photo} alt={sel.name} />
            {sel.aerial && (
              <div className="segmented photo-toggle">
                <button className={!aerial ? 'on' : ''} onClick={() => setAerial(false)}>Photo</button>
                <button className={aerial ? 'on' : ''} onClick={() => setAerial(true)}>Aerial</button>
              </div>)}
          </div>
          <header><h2>{sel.name}</h2><span className={`badge kind-${sel.kind === 'Port under development' ? 'dev' : 'ok'}`}>{sel.kind}</span></header>
          <span className="small accent-text">{sel.role}</span>
          <p style={{ margin: 0 }}>{sel.text}</p>
          <dl className="about">{sel.facts.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}</dl>
          <div className="chips">{sel.services.map((s) => <span key={s} className="chip">{s}</span>)}</div>

          <div className="in-data">
            <b>In your data</b>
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
        <header><h2>Our services</h2></header>
        <div className="services">
          {SERVICES.map((s) => (
            <details key={s.title} className="service">
              <summary><b>{s.title}</b><span className="small muted">{s.text}</span></summary>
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
        <p className="milestone"><b>{HISTORY[year][0]}</b> {HISTORY[year][1]}</p>
      </div>

      <div className="card">
        <header><h2>Gallery</h2><span className="small muted">photos: port.mv</span></header>
        <div className="gallery">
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
    </>
  )
}
