/** Sign-in backdrop: a harbour-control console with MPL's north-to-south port route under a radar sweep.
 *  Decorative only: it shows facts about the ports, never figures from the data (nobody is signed in yet). */
const STOPS: { y: number; code: string; name: string; main?: boolean }[] = [
  { y: 70, code: 'KPL', name: 'Kulhudhuffushi' },
  { y: 196, code: 'MCH', name: 'Malé · the hub', main: true },
  { y: 330, code: 'HPL', name: 'Hithadhoo' },
]

export function LoginArt() {
  return (
    <div className="art" aria-hidden="true">
      <div className="art-grid" />
      <div className="art-in">
        <span className="art-kicker"><i />MPL · PORT INSIGHTS</span>
        <h2 className="art-head">Every call, every box,<br /><em>one console.</em></h2>
        <p className="art-lede">Vessel calls, TEU, turnaround and forecasts for the main port, the regional ports and the terminal.</p>

        <div className="art-scope">
          <svg viewBox="0 0 360 400" className="art-svg">
            <defs>
              <radialGradient id="artSweep" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(180 200) scale(180)">
                <stop offset="0" stopColor="#38bdf8" stopOpacity=".35" /><stop offset="1" stopColor="#38bdf8" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="artRoute" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#2dd4bf" /><stop offset=".5" stopColor="#3b82f6" /><stop offset="1" stopColor="#f97316" />
              </linearGradient>
            </defs>
            {[60, 110, 160].map((r) => <circle key={r} cx="180" cy="200" r={r} className="art-ring" />)}
            <path d="M180 30v340M10 200h340" className="art-cross" />
            <g className="art-sweep"><path d="M180 200 L180 20 A180 180 0 0 1 335 110 Z" fill="url(#artSweep)" /></g>
            <path d="M180 70 C 168 120, 192 150, 180 196 S 170 290, 180 330" className="art-route" stroke="url(#artRoute)" />
            {STOPS.map((s, i) => (
              <g key={s.code} className="art-stop" style={{ animationDelay: `${i * 0.7}s` }}>
                <circle cx="180" cy={s.y} r={s.main ? 18 : 13} className="art-halo" />
                <circle cx="180" cy={s.y} r={s.main ? 7 : 5} className={s.main ? 'art-node main' : 'art-node'} />
                <text x="204" y={s.y - 2} className="art-code">{s.code}</text>
                <text x="204" y={s.y + 13} className="art-name">{s.name}</text>
              </g>))}
          </svg>
        </div>

        <div className="art-readouts">
          <div><b>7</b><span>facilities</span></div>
          <div><b>3</b><span>regions</span></div>
          <div><b>803 km</b><span>north to south</span></div>
        </div>
      </div>
    </div>
  )
}
