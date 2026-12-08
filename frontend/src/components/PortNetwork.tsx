import { FACILITIES, type Facility } from '../mplPorts'
import { fmt } from '../format'

interface Props {
  sel: Facility
  pick: (f: Facility) => void
  /** this port's figure in the user's data and its share of the largest, if the data has a port column */
  value: (f: Facility) => { v: number; of: number } | null
  unit: string
}

const MCH = FACILITIES.find((f) => f.id === 'mch') ?? FACILITIES[0]
/** Great-circle distance in km. */
function km(a: Facility, b: Facility) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2
  return 6371 * 2 * Math.asin(Math.sqrt(h))
}
const dist = (f: Facility) => {
  const d = km(MCH, f)
  return f.id === MCH.id ? 'hub' : d < 20 ? `${d.toFixed(1)} km from MCH` : `${fmt(Math.round(d), false)} km from Malé`
}
const tone = (f: Facility) => (f.kind === 'Port under development' ? 'dev' : f.kind === 'Local harbour' ? 'local' : f.kind === 'Main port' ? 'main' : 'port')
const REGIONS: { id: Facility['region']; label: string; sub: string }[] = [
  { id: 'North', label: 'North', sub: 'Haa Dhaalu' },
  { id: 'Greater Malé', label: 'Greater Malé', sub: 'the hub' },
  { id: 'South', label: 'South', sub: 'Addu City' },
]

/** MPL's ports as a north-to-south network: one route line, a stop for each facility. */
export function PortNetwork({ sel, pick, value, unit }: Props) {
  const north = FACILITIES.find((f) => f.region === 'North'), south = FACILITIES.find((f) => f.region === 'South')
  const span = north && south ? Math.round(km(north, south)) : null
  return (
    <div className="pnet">
      <div className="pnet-head">
        <div><b>{FACILITIES.length}</b><span>facilities</span></div>
        <div><b>3</b><span>regions</span></div>
        {span && <div><b>{fmt(span, false)} km</b><span>north to south</span></div>}
      </div>
      <ol className="pnet-line">
        {REGIONS.map((reg) => {
          const fs = FACILITIES.filter((f) => f.region === reg.id)
          if (!fs.length) return null
          return (
            <li key={reg.id} className={`pnet-region ${reg.id === 'Greater Malé' ? 'hub' : ''}`}>
              <div className="pnet-reg"><b>{reg.label}</b><span>{reg.sub}</span></div>
              <div className="pnet-stops">
                {fs.map((f) => {
                  const v = value(f)
                  return (
                    <button key={f.id} className={`pnet-stop ${tone(f)} ${f.id === sel.id ? 'on' : ''}`} onClick={() => pick(f)} aria-pressed={f.id === sel.id}>
                      <i className="pnet-node" />
                      <span className="pnet-code">{f.short}</span>
                      <span className="pnet-name"><b>{f.name}</b><small>{f.kind} · {dist(f)}</small></span>
                      {v && <span className="pnet-vol" title={`${fmt(v.v, false)} ${unit}`}>
                        <em style={{ width: `${Math.max(4, (v.v / v.of) * 100)}%` }} /><small>{fmt(v.v)}</small></span>}
                    </button>)
                })}
              </div>
            </li>)
        })}
      </ol>
    </div>
  )
}
