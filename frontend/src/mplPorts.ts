// Facts about MPL's ports and terminals, from port.mv (December 2026). Photos are MPL's own, from port.mv.

// MPL runs three ports (the main port and two regional ports), Hulhumalé Terminal and two local harbours (not ports);
// Thilafushi is a port still being developed.
export type Kind = 'Main port' | 'Regional port' | 'Terminal' | 'Local harbour' | 'Port under development'
export const KINDS: Kind[] = ['Main port', 'Regional port', 'Terminal', 'Local harbour', 'Port under development']

export interface Facility {
  id: string; name: string; short: string; region: 'Greater Malé' | 'North' | 'South'
  kind: Kind
  lat: number; lon: number; since: string; photo: string; aerial?: string
  role: string; text: string
  facts: [string, string][]; services: string[]
  match: RegExp   // how a value in a "port" column is recognised as this facility
}

export const FACILITIES: Facility[] = [
  {
    id: 'mch', name: 'Malé Commercial Harbour', short: 'MCH', region: 'Greater Malé', kind: 'Main port', lat: 4.178, lon: 73.508,
    since: '1986', photo: '/ports/mch.webp', aerial: '/ports/mch-overview.webp',
    role: 'Main port of the Maldives · international gateway',
    text: 'The main port of the Maldives and the core international maritime gateway, at the north-west corner of Malé. Docking, clearance and storage are all provided from MCH.',
    facts: [['Quay length', '102 m'], ['Depth', 'CD −9.25 m'], ['Barge quays', '≈75 m east and west, −6.5 m'], ['Relocated', '15 Sep 1986'], ['First cargo vessel', 'M.V Ruthuris, 10 Jan 1989 (38 containers)']],
    services: ['Stevedoring', 'Cargo handling', 'Wharfage', 'Storage', 'Pilotage', 'Towage'],
    match: /\b(mch|male'?`?\s*commercial|commercial\s*harbou?r|mal[eé]\s*port)\b/i,
  },
  {
    id: 'hmt', name: 'Hulhumalé Terminal', short: 'HMT', region: 'Greater Malé', kind: 'Terminal', lat: 4.215, lon: 73.545,
    since: '2013', photo: '/ports/hmt.webp', aerial: '/ports/hmt-aerial.webp',
    role: 'Terminal next to MCH · containers transferred from MCH and cleared here',
    text: 'A terminal close to Malé Commercial Harbour. Because MCH has limited space, containers are transferred here from MCH to be cleared at the terminal; it also takes a few direct calls. Fully ISPS-compliant; it relieves container congestion at MCH, serves Hulhumalé’s urban growth and is the main hub for perishable cargo.',
    facts: [['Berth length', '180 m'], ['Open storage', '500 TEU'], ['Warehouses', '2 × 100 × 30 ft'], ['Reefer plug points', '5'], ['Operating since', '2013']],
    services: ['International & local loading/unloading', 'Bonded warehouse', 'Logistics', 'Vehicle rental', 'Express & re-shifting'],
    match: /\b(hmt|hulhumal[eé]'?`?)\b/i,
  },
  {
    id: 'thilafushi', name: 'Thilafushi Port', short: 'TLF', region: 'Greater Malé', kind: 'Port under development', lat: 4.183, lon: 73.44,
    since: '2026', photo: '/ports/thilafushi.webp',
    role: 'Port under development · dockyard',
    text: 'A port still being developed, alongside MPL’s vessel repair and maintenance dockyard. In November 2026 the first container vessel berthed at the Thilafushi Cargo Terminal: MSS Galena, 524 TEU on board, 490 TEU unloaded there.',
    facts: [['Status', 'Under development'], ['Dockyard', 'Repairs and maintenance'], ['First container call', 'Nov 2026, MSS Galena'], ['TEU unloaded', '490 of 524']],
    services: ['Vessel repair', 'Maintenance', 'Container unloading'],
    match: /\b(thilafushi|tlf)\b/i,
  },
  {
    id: 'mnh', name: 'North Harbour', short: 'MNH', region: 'Greater Malé', kind: 'Local harbour', lat: 4.181, lon: 73.515,
    since: '—', photo: '/ports/mnh.webp',
    role: 'Local harbour (not a port) · domestic quay for atoll dhoanis',
    text: 'Domestic quay for vessels (dhoani) carrying cargo and passengers from the atolls. Open 24 hours, with a prayer room, washrooms and waiting areas.',
    facts: [['Capacity', '30–37 vessels at once'], ['Hours', '24 hours']],
    services: ['Domestic berthing', 'Passenger facilities'],
    match: /\b(mnh|north\s*harbou?r)\b/i,
  },
  {
    id: 'mswh', name: 'T-Jetty Harbour', short: 'T-Jetty', region: 'Greater Malé', kind: 'Local harbour', lat: 4.171, lon: 73.502,
    since: '2015', photo: '/ports/mswh.webp',
    role: 'Local harbour (not a port) · also called Malé South West Harbour',
    text: 'Transferred to MPL on 12 March 2015. Developed from basic facilities to provide water and electricity, a waiting area with a prayer room, and an optimised quay wall.',
    facts: [['Transferred to MPL', '12 Mar 2015'], ['Utilities', 'Water and electricity']],
    services: ['Domestic berthing', 'Water', 'Electricity'],
    match: /\b(mswh|south\s*-?\s*west|t\s*-?\s*jetty|jetty\s*harbou?r)\b/i,
  },
  {
    id: 'kpl', name: 'Kulhudhuffushi Port', short: 'KPL', region: 'North', kind: 'Regional port', lat: 6.615, lon: 73.066,
    since: '2005', photo: '/ports/kpl.webp', aerial: '/ports/kpl-reachstacker.webp',
    role: 'Regional port · northern hub, Haa Dhaalu',
    text: 'Operational since 5 December 2005 on Kulhudhuffushi, the economic centre of the north. Plans include direct cargo from India via the Cochin ferry link.',
    facts: [['Berth length', '200 m'], ['Built-in area', '11,350 m²'], ['Free storage', '10 days'], ['Import tariff concession', '30%'], ['Operating since', '5 Dec 2005']],
    services: ['Container handling & clearing', 'Cargo handling', 'Conditional warehousing', 'Equipment rental', 'Marine launch maintenance'],
    match: /\b(kpl|kulhudhu+h?fushi|kulhudhuffushi|krp)\b/i,
  },
  {
    id: 'hpl', name: 'Hithadhoo Port', short: 'HPL', region: 'South', kind: 'Regional port', lat: -0.631, lon: 73.111,
    since: '2009', photo: '/ports/hpl.webp', aerial: '/ports/hpl-aerial.webp',
    role: 'Regional port · southern hub, Addu City',
    text: 'Began operations in July 2009 in Addu, the southern-most atoll. Handles containerised and general cargo; free warehousing helps businesses avoid double handling at MCH.',
    facts: [['Stacking area', '5,400 m²'], ['Warehouse', '1,725 m²'], ['Built-in (quay)', '130 m'], ['Free warehousing', '10 days'], ['Import tariff concession', '30%']],
    services: ['Container handling', 'Stripping & stuffing', 'Cargo handling', 'Conditional warehousing'],
    match: /\b(hpl|hithadhoo|addu|gan)\b/i,
  },
]

export const findFacility = (name: string) => FACILITIES.find((f) => f.match.test(name))

export const SERVICES: { title: string; text: string; items: string[] }[] = [
  { title: 'Cargo services', text: 'From ship to storage and back.', items: ['Stevedoring', 'Handling', 'Wharfage', 'Storage', 'Shifting', 'Sorting', 'Measuring', 'Stuffing', 'Stripping', 'Lashing'] },
  { title: 'Marine services', text: 'Getting vessels in and alongside safely.', items: ['Pilotage', 'Dockage', 'Towage', 'Salvage & rescue'] },
  { title: 'Technical services', text: 'Workshops and the Thilafushi repair yard.', items: ['Heavy vehicle repair', 'Hydraulic hose crimping', 'Power generation', 'Motor winding', 'Painting'] },
  { title: 'Safety & security', text: 'Perimeter, emergencies and the ISPS code.', items: ['Perimeter monitoring', 'Emergency response', 'ISPS code', 'Safety drills'] },
  { title: 'Other services', text: 'Equipment and utilities.', items: ['Tug, barge & crane rental', 'Forklifts', 'Fresh water'] },
]

export const HISTORY: [string, string][] = [
  ['1950s', 'MNTC and the Orchid Company bring barges, tugs and harbour cranes to Malé.'],
  ['1983', 'Maldives Transport and Contracting Company (MTCC) formed.'],
  ['1985', 'Malé Commercial Harbour project: dredging, new jetties and container terminals.'],
  ['1986', 'Maldives Ports Authority formed; MCH moves to its current site on 15 September.'],
  ['1989', 'First cargo vessel, M.V Ruthuris, arrives with 38 containers.'],
  ['2005', 'Kulhudhuffushi Port opens in the north.'],
  ['2008', 'Corporatised as Maldives Ports Limited, 100% government owned (31 July).'],
  ['2009', 'Hithadhoo Port opens in Addu.'],
  ['2013', 'Hulhumalé Terminal begins operation.'],
  ['2015', 'T-Jetty Harbour (Malé South West Harbour) transferred to MPL.'],
  ['2026', 'First container vessel berths at Thilafushi Cargo Terminal.'],
]

export const GALLERY: [string, string][] = [
  ['/ports/hero.webp', 'Container vessel alongside at Malé Commercial Harbour'],
  ['/ports/male-aerial.webp', 'Malé and the harbour from the air'],
  ['/ports/container-vessel.webp', 'Container discharge to barges'],
  ['/ports/mch-overview.webp', 'MCH container yard from above'],
  ['/ports/hmt.webp', 'Hulhumalé Terminal'],
  ['/ports/kpl.webp', 'Kulhudhuffushi Port'],
  ['/ports/hpl.webp', 'Hithadhoo Port'],
  ['/ports/mnh.webp', 'North Harbour'],
  ['/ports/mswh.webp', 'T-Jetty Harbour'],
]

// a schematic outline of the atoll chain (centre lat, lon, radius-lat, radius-lon)
export const ATOLLS: [number, number, number, number][] = [
  [6.95, 72.95, 0.22, 0.12], [6.62, 73.05, 0.22, 0.14], [6.25, 73.22, 0.2, 0.13], [5.85, 73.35, 0.2, 0.12], [5.6, 72.97, 0.2, 0.1],
  [5.15, 73.03, 0.17, 0.13], [5.35, 73.55, 0.12, 0.08], [4.4, 73.48, 0.2, 0.12], [3.97, 73.42, 0.17, 0.1], [4.22, 72.88, 0.22, 0.13],
  [3.65, 72.85, 0.3, 0.12], [3.45, 73.55, 0.13, 0.1], [2.95, 73.5, 0.22, 0.1], [3.2, 72.95, 0.15, 0.1], [2.82, 72.92, 0.15, 0.1],
  [2.38, 73.1, 0.2, 0.13], [1.95, 73.4, 0.18, 0.1], [0.5, 73.25, 0.38, 0.27], [-0.3, 73.43, 0.05, 0.04], [-0.63, 73.15, 0.08, 0.1],
]
