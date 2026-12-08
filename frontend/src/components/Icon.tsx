// Small line icons (24px grid, stroke = currentColor).
const P: Record<string, string> = {
  ship: 'M3 17l2.5 4h13L21 17H3z M6 17v-6h12v6 M9 11V7h6v4 M12 3v4',
  bars: 'M4 20V11 M10 20V5 M16 20v-6 M21 20H3',
  trend: 'M3 17l6-6 4 4 8-8 M15 7h6v6',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M12 12h.01',
  sliders: 'M4 6h9 M17 6h3 M4 12h3 M11 12h9 M4 18h11 M19 18h1 M15 4v4 M9 10v4 M17 16v4',
  stats: 'M3 3v18h18 M7 15l3-4 3 3 5-7',
  table: 'M3 5h18v14H3z M3 10h18 M3 15h18 M9 5v14',
  chat: 'M21 12a8 8 0 0 1-11.6 7.1L3 21l1.9-6.2A8 8 0 1 1 21 12z',
  bell: 'M6 9a6 6 0 0 1 12 0c0 6 3 8 3 8H3s3-2 3-8 M10 21a2 2 0 0 0 4 0',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M12 2v3 M12 19v3 M2 12h3 M19 12h3 M4.9 4.9L7 7 M17 17l2.1 2.1 M4.9 19.1L7 17 M17 7l2.1-2.1',
  download: 'M12 3v12 M7 10l5 5 5-5 M4 21h16',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3 M12 17h.01',
  anchor: 'M12 8a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M12 8v13 M5 12H2a10 10 0 0 0 20 0h-3 M8 11h8',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M12 2v2 M12 20v2 M4.9 4.9l1.4 1.4 M17.7 17.7l1.4 1.4 M2 12h2 M20 12h2 M4.9 19.1l1.4-1.4 M17.7 6.3l1.4-1.4',
  moon: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z',
  auto: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M12 3v18 M12 7h5 M12 11h8 M12 15h8 M12 19h5',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4 M16 17l5-5-5-5 M21 12H9',
  user: 'M20 21a8 8 0 0 0-16 0 M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  home: 'M3 11l9-8 9 8 M5 10v10h5v-6h4v6h5V10',
  sidebar: 'M3 4h18v16H3z M9 4v16',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M21 21l-5-5',
  enter: 'M20 5v7a3 3 0 0 1-3 3H5 M9 11l-4 4 4 4',
  arrow: 'M5 12h14 M13 6l6 6-6 6',
}

export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={P[name] ?? ''} /></svg>
  )
}
