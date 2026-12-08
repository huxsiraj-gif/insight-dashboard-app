const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 })
const full2 = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 })
const full1 = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })
const full0 = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 })
// fewer decimals as numbers grow: 1,335 not 1,334.53; 64.2 not 64.16; 0.45 stays 0.45
const full = { format: (v: number) => (Math.abs(v) >= 100 ? full0 : Math.abs(v) >= 10 ? full1 : full2).format(v) }

let style: 'compact' | 'full' = 'compact'
export const setNumberStyle = (s: 'compact' | 'full') => { style = s }
export const fmt = (v: number | null | undefined, short = true) =>
  v == null || !Number.isFinite(v) ? '–' : Math.abs(v) >= 10000 && short && style === 'compact' ? compact.format(v) : full.format(v)
export const pct = (v: number | null | undefined, sign = true) =>
  v == null || !Number.isFinite(v) ? '–' : `${sign && v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%`
export const share = (v: number | null | undefined) => (v == null ? '–' : `${(v * 100).toFixed(0)}%`)

/** Chart colours, validated for contrast in light and dark themes. */
export const C = {
  actual: 'var(--c-actual)', forecast: 'var(--c-forecast)', scenario: 'var(--c-scenario)',
  below: 'var(--c-below)', target: 'var(--c-target)', good: 'var(--c-good)', bad: 'var(--c-bad)',
  grid: 'var(--grid)', muted: 'var(--muted)',
}
export const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)', 'var(--s5)', 'var(--s6)']
