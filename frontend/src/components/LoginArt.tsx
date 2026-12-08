/** Decorative backdrop for the sign-in page: a tilted wall of the app's own chart tiles. Illustrative only. */
const line = (pts: number[], w = 220, h = 70) => {
  const max = Math.max(...pts), min = Math.min(...pts)
  return pts.map((v, i) => `${(i / (pts.length - 1)) * w},${h - ((v - min) / (max - min || 1)) * (h - 8) - 4}`).join(' ')
}
const TEU = [101, 125, 118, 96, 132, 150, 171, 139, 162, 148]
const TURN = [131, 201, 160, 180, 150, 140, 170, 165, 135, 243]
const CALLS = [25, 25, 28, 27, 18, 15, 16, 16, 17, 22, 24, 23]
const HEAT = [2, 3, 4, 3, 5, 4, 2, 1, 3, 4, 5, 5, 4, 3, 2, 3, 4, 4, 5, 3, 2, 1, 2, 3]
const HEAT_C = ['#1f9d7a', '#5bb85c', '#d9b43a', '#e58a2c', '#d9483b']

function Tile({ title, children, className = '' }: { title: string; children: React.ReactNode; className?: string }) {
  return <div className={`art-tile ${className}`}><div className="art-title">{title}</div>{children}</div>
}

export function LoginArt() {
  return (
    <div className="art" aria-hidden="true">
      <div className="art-wall"><Tiles n={1} /><Tiles n={2} /></div>
    </div>
  )
}

function Tiles({ n }: { n: number }) {
  return (
    <>
        <Tile title="Container TEU by year" className="w2">
          <svg viewBox="0 0 220 70" preserveAspectRatio="none"><defs><linearGradient id={`artg${n}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#5aa9ff" stopOpacity=".45" /><stop offset="1" stopColor="#5aa9ff" stopOpacity="0" /></linearGradient></defs>
            <polygon points={`0,70 ${line(TEU)} 220,70`} fill={`url(#artg${n})`} /><polyline points={line(TEU)} fill="none" stroke="#6cb4ff" strokeWidth="2" /></svg>
          <div className="art-big">147.7K <span>TEU · 2026</span></div>
        </Tile>
        <Tile title="Vessel calls"><div className="art-big">447</div><div className="art-sub">135 container · 312 conventional</div></Tile>
        <Tile title="40ft share of boxes"><div className="art-big teal">47%</div><div className="art-sub">up from 35% in 2017</div></Tile>
        <Tile title="MCH berth activity" className="w2">
          <div className="art-heat">{HEAT.map((v, i) => <i key={i} style={{ background: HEAT_C[v - 1] }} />)}</div>
          <div className="art-sub">Low <b style={{ color: HEAT_C[0] }}>■</b><b style={{ color: HEAT_C[2] }}>■</b><b style={{ color: HEAT_C[4] }}>■</b> High</div>
        </Tile>
        <Tile title="Median port time" className="w2">
          <svg viewBox="0 0 220 70" preserveAspectRatio="none"><polyline points={line(TURN)} fill="none" stroke="#a78bfa" strokeWidth="2" /></svg>
          <div className="art-big violet">243 h <span>container vessels</span></div>
        </Tile>
        <Tile title="Calls by month">
          <div className="art-bars">{CALLS.map((v, i) => <i key={i} style={{ height: `${(v / 28) * 100}%` }} />)}</div>
        </Tile>
        <Tile title="Containers by size">
          <div className="art-stack"><i style={{ flex: 52, background: '#5aa9ff' }} /><i style={{ flex: 47, background: '#2dd4bf' }} /><i style={{ flex: 1, background: '#f59e0b' }} /></div>
          <div className="art-sub">20ft · 40ft · 45ft</div>
        </Tile>
        <Tile title="Vessels in port"><div className="art-big amber">5.2</div><div className="art-sub">a day · container</div></Tile>
        <Tile title="Top agents" className="w2">
          {[['MSSC', 62], ['Clarion', 21], ['Lily', 17]].map(([n, v]) => (
            <div key={n} className="art-row"><span>{n}</span><b style={{ width: `${v}%` }} /><em>{v}%</em></div>))}
        </Tile>
        <Tile title="Handling rate"><div className="art-big">4.5</div><div className="art-sub">TEU an hour in port</div></Tile>
    </>
  )
}
