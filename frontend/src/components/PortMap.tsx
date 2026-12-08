import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { FACILITIES, type Facility } from '../mplPorts'

interface Props {
  sel: Facility
  pick: (f: Facility) => void
  size: (f: Facility) => number // marker radius in px
}

type Layer = 'map' | 'satellite'
const BASE: Record<Layer, (dark: boolean) => L.TileLayer> = {
  // OpenStreetMap's own tiles need no key; in dark mode they are inverted with CSS
  map: (dark) => L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, className: dark ? 'osm-dark' : '',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }),
  satellite: () => L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 18, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics',
  }),
}
const ALL = L.latLngBounds(FACILITIES.map((f) => [f.lat, f.lon] as [number, number])).pad(0.12)
const MALE = L.latLngBounds(FACILITIES.filter((f) => f.region === 'Greater Malé').map((f) => [f.lat, f.lon] as [number, number])).pad(0.25)

const isDark = () => document.documentElement.dataset.theme === 'dark'

/** A real, zoomable map of the MPL facilities (OpenStreetMap / CARTO tiles, Esri satellite). */
export function PortMap({ sel, pick, size }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<L.Map | null>(null)
  const base = useRef<L.TileLayer | null>(null)
  const pins = useRef(new Map<string, L.CircleMarker>())
  const [layer, setLayer] = useState<Layer>('map')
  const [dark, setDark] = useState(isDark())
  const [failed, setFailed] = useState(false)

  // follow light/dark mode
  useEffect(() => {
    const o = new MutationObserver(() => setDark(isDark()))
    o.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => o.disconnect()
  }, [])

  // create the map once
  useEffect(() => {
    if (!box.current) return
    const m = L.map(box.current, { zoomControl: true, scrollWheelZoom: false, attributionControl: true, worldCopyJump: false })
    m.fitBounds(ALL)
    m.on('focus', () => m.scrollWheelZoom.enable())
    m.on('blur', () => m.scrollWheelZoom.disable())
    map.current = m
    const ro = new ResizeObserver(() => m.invalidateSize())
    ro.observe(box.current)
    return () => { ro.disconnect(); m.remove(); map.current = null; pins.current.clear() }
  }, [])

  // base tiles
  useEffect(() => {
    const m = map.current
    if (!m) return
    base.current?.remove()
    setFailed(false)
    let errors = 0
    const t = BASE[layer](dark).on('tileerror', () => { if (++errors > 6) setFailed(true) }).on('tileload', () => setFailed(false))
    t.addTo(m)
    base.current = t
  }, [layer, dark])

  // markers (redrawn when sizes or selection change)
  useEffect(() => {
    const m = map.current
    if (!m) return
    for (const p of pins.current.values()) p.remove()
    pins.current.clear()
    for (const f of FACILITIES) {
      const on = f.id === sel.id
      const dev = f.kind === 'Port under development'
      const local = f.kind === 'Local harbour'
      const p = L.circleMarker([f.lat, f.lon], {
        radius: size(f), weight: on ? 3 : 2,
        color: on ? '#ffffff' : dev ? '#d97706' : local ? '#64748b' : '#1d4ed8',
        fillColor: dev ? '#f59e0b' : local ? '#94a3b8' : '#2563eb',
        fillOpacity: on ? 0.95 : 0.7, dashArray: dev ? '4 3' : undefined,
        className: `pmap-pin${on ? ' on' : ''}`,
      })
      p.bindTooltip(`<b>${f.short}</b> ${f.name}<br><span>${f.kind}</span>`, {
        direction: 'top', offset: [0, -size(f)], permanent: false, className: 'pmap-tip',
      })
      p.on('click', () => pick(f))
      p.addTo(m)
      if (on) p.bringToFront()
      pins.current.set(f.id, p)
    }
  }, [sel, size, pick])

  // fly to the selected port (not on first load: then the map shows every port)
  const first = useRef(true)
  useEffect(() => {
    const m = map.current
    if (!m) return
    if (first.current) { first.current = false; return }
    const z = sel.region === 'Greater Malé' ? 13 : 12
    m.flyTo([sel.lat, sel.lon], z, { duration: 0.8 })
  }, [sel])

  const go = (b: L.LatLngBounds) => map.current?.flyToBounds(b, { duration: 0.8 })

  return (
    <div className="pmap">
      <div ref={box} className="pmap-box" aria-label="Map of MPL ports in the Maldives" />
      <div className="pmap-ctl">
        <div className="segmented">
          <button className={layer === 'map' ? 'on' : ''} onClick={() => setLayer('map')}>Map</button>
          <button className={layer === 'satellite' ? 'on' : ''} onClick={() => setLayer('satellite')}>Satellite</button>
        </div>
        <div className="segmented">
          <button onClick={() => go(ALL)}>All ports</button>
          <button onClick={() => go(MALE)}>Greater Malé</button>
        </div>
      </div>
      {failed && <div className="pmap-off small">Map tiles could not load. Check your internet connection.</div>}
    </div>
  )
}
