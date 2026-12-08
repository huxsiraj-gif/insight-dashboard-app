export type ColType = 'date' | 'number' | 'category' | 'text'
export type Agg = 'sum' | 'mean' | 'count' | 'min' | 'max' | 'median'
export type Period = 'day' | 'week' | 'month' | 'quarter' | 'year'

export interface Dataset {
  id: string; table_name: string; name: string; source: string; sheet: string; key_columns: string[]
  rows: number; columns: number; types: Record<string, ColType>; created: number; updated: number
}
export interface SyncReport {
  table: string; new_table: boolean; rows_in_file: number; inserted: number; updated: number; unchanged: number
  deleted: number; duplicate_keys_in_file: number; values_not_converted: number; added_columns: string[]
  columns_not_in_file: string[]; key_columns: string[]; row_count?: number; error?: string; sheet?: string
  columns: { name: string; column: string; type: ColType; new: boolean }[]
}
export interface SheetChoice {
  index: number; target: { mode: 'new' | 'existing'; table: string }; key_columns: string[]; remove_missing: boolean; skip?: boolean
  port?: string | null   // the port or terminal a sheet without a Port column is for
}
export interface ImportSheet extends SheetChoice {
  sheet: string; rows: number; has_port_column?: boolean; headers: { name: string; column: string }[]; sample: Row[]; plan: SyncReport
}
export interface ImportPreview { import_id: string; filename: string; sheets: ImportSheet[] }
export interface ColumnInfo { name: string; type: ColType; missing: number; values?: string[]; min?: string; max?: string }
export interface DatasetDetail extends Dataset {
  columns_info: ColumnInfo[]
  suggested: { date_col: string | null; measure: string | null; segment_col: string | null
    cost_col: string | null; driver_col: string | null; target_col: string | null }
  preview: Row[]; duplicates: number
}
export type Row = Record<string, string | number | boolean | null>

export interface Config {
  date_col: string | null; measure: string; agg: Agg; period: Period; horizon: number
  model: 'auto' | 'holt_winters' | 'holt' | 'linear'
  segment_col: string | null; filters: Record<string, string[]>; exclude_outliers: boolean
  target: { mode: 'none' | 'yoy' | 'flat' | 'column'; growth: number; value: number; column: string | null }
  cleaning: { types: Record<string, ColType>; drop_duplicates: boolean; missing: 'keep' | 'zero' | 'prev' | 'drop' }
}

export interface TrendPoint {
  period: string; start: string; actual?: number | null; fitted?: number | null; forecast?: number | null
  lower?: number | null; upper?: number | null; target?: number | null; anomaly?: boolean
}
export interface Insight { kind: 'good' | 'bad' | 'warn' | 'info'; text: string }
export interface Alert { id: string; name: string; metric: string; op: '<' | '>'; threshold: number; value: number | null; fired: boolean }
export interface Stat { column: string; count: number; missing: number; mean: number | null; std: number | null
  min: number | null; q1: number | null; median: number | null; q3: number | null; max: number | null
  sum: number | null; skew: number | null; outliers: number }
export interface Analysis {
  config: Config; types: Record<string, ColType>
  cleaning: { rows_in: number; rows_out: number; duplicates_removed: number; missing_filled: number; rows_dropped: number; outliers_excluded: number }
  kpis: { rows: number; total: number | null; mean: number | null; median: number | null; last?: number; last_label?: string
    prev?: number | null; change?: number | null; yoy?: number | null; spark?: (number | null)[]; periods?: number
    first_label?: string; forecast_total?: number | null; attainment?: number | null }
  trend: TrendPoint[]
  forecast: null | { model: string; model_name: string; scores: Record<string, number | null>; accuracy: number | null
    holdout: number; total: number | null; next: number | null; next_change: number | null; anomaly_labels: string[]
    table: { period: string; forecast: number | null; lower: number | null; upper: number | null }[] }
  breakdown: null | { column: string; count: number; trend: Row[]; trend_keys: string[]
    rows: { name: string; value: number | null; share: number | null; cumulative: number | null; growth: number | null }[] }
  targets: null | { periods_hit: number; periods_with_target: number
    ytd: { year: number; actual: number; target: number; attainment: number | null }
    outlook: { forecast: number; target: number; gap: number; attainment: number | null }
    rows: { period: string; actual?: number | null; forecast?: number | null; target: number | null
      variance: number | null; attainment: number | null; future: boolean }[] }
  stats: Stat[]
  histograms: Record<string, { x0: number; x1: number; count: number }[]>
  correlations: { columns: string[]; matrix: (number | null)[][] }
  insights: Insight[]; alerts: Alert[]; dropped_partial: string | null
}

export interface Scenario { name: string; volume_change: number; driver_change: number; cost_change: number; extra_spend: number }
export interface WhatIf {
  periods: string[]; history: { period: string; value: number | null }[]
  baseline: (number | null)[]; baseline_total: number; baseline_profit: number | null
  targets: (number | null)[]; target_total: number | null
  elasticity: { value: number; used: number; method: string; n: number; se?: number; driver: string | null }
  cost_ratio: number | null
  scenarios: { name: string; factor: number; values: (number | null)[]; total: number; change: number | null
    profit: number | null; vs_target: number | null; attainment: number | null }[]
  goal_seek: null | { target_total: number; baseline_total: number; volume_needed: number; driver_change_needed?: number }
}
export interface SavedItem<T = unknown> { id: string; name: string; payload: T; created: number }

let slow = 0
async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const timer = setTimeout(() => { if (slow++ === 0) window.dispatchEvent(new Event('insight:slow')) }, 5000)
  let r: Response
  try {
    r = await fetch(path, init)
  } catch {
    throw new Error(navigator.onLine ? 'Could not reach the server. Check your connection and try again.' : 'You are offline.')
  } finally {
    clearTimeout(timer)
    if (slow > 0 && --slow === 0) window.dispatchEvent(new Event('insight:fast'))
  }
  if (r.status === 401 && !path.startsWith('/api/auth/')) window.dispatchEvent(new Event('insight:unauthorized'))
  if (!r.ok) {
    let msg = r.statusText
    try { const j = await r.json(); msg = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail) } catch { /* not JSON */ }
    throw new Error(msg || `Request failed (${r.status})`)
  }
  return r.json() as Promise<T>
}
const post = <T,>(path: string, body: unknown) =>
  req<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

export interface PortKpi {
  key: string; label: string; unit: string; up_good: boolean | null; value: number; last: number | null
  last_label: string | null; change: number | null; yoy: number | null; spark: (number | null)[]
}
export type PortValues = Partial<Record<string, number>>
export interface PortBreakdown { by: string; label: string; column: string | null; sort: string | null; count: number; rows: (PortValues & { name: string; share?: number | null; ports?: string[] })[] }
export interface PortRoleOption { label: string; kind: string; multi: boolean; columns: string[] }
export interface PortResult {
  roles: Record<string, string | string[]>; detected: Record<string, string | string[]>; berths: number | null
  role_options: Record<string, PortRoleOption>; kpis: PortKpi[]; labels: string[]; series: Record<string, (number | null)[]>
  breakdowns: PortBreakdown[]; sizes?: PortSizes | null; calls?: PortCalls | null; handling?: PortHandling | null; split: { measure: string; import: number | null; export: number | null }[]
  rows: number; per_call: boolean; insights: Insight[]; notes: string[]
  structure: PortStructure | null
}
export type TurnStat = { calls: number; p25: number | null; median: number | null; p75: number | null; p90: number | null }
export interface PortHandling {
  labels: string[]; classes: string[]
  teu: { period: string; calls: number; unload: number | null; load: number | null; load_pct: number | null; unload_per_call: number | null
    load_per_call: number | null; unload_median: number | null; load_median: number | null; unload_max: number | null; load_max: number | null }[]
  monthly?: { year: number; month: number; calls?: number; unload?: number | null; load?: number | null; ft_calls?: number; ft?: number | null }[]
  tonnes: { period: string; calls: number; tonnes: number | null; per_call: number | null; median: number | null; max: number | null }[]
  turn?: ({ period: string } & Record<string, TurnStat | string>)[]
  stay_bands?: CallCounts[]
  teu_per_hour?: { period: string; value: number | null }[]
  call_size?: { name: string; calls: number; median: number | null; p90: number | null; teu_per_hour: number | null }[]
  agents?: { agent: string; class: string; calls: number; median: number | null; p90: number | null }[]
  longest?: { vessel: string | null; class: string; agent: string | null; arrived: string; departed: string; days: number | null }[]
  open?: { vessel: string | null; class: string; agent: string | null; arrived: string }[]
  open_count?: number; backwards?: number; over_max?: number
}
export type CallCounts = { name: string } & Record<string, number | string | null>
export interface PortCalls {
  classes: string[]; weekday: CallCounts[]; hour: CallCounts[]; season: CallCounts[]; gaps: CallCounts[]
  summary: { class: string; calls: number; vessels: number | null; median_days_between_calls: number | null
    median_hours_between_arrivals: number | null; within_24h: number; arrivals: number }[]
  default_time: { time: string; share: number; arrivals: number } | null
  in_port: Record<string, (number | null)[]>
  top_vessels: { vessel: string; class: string; calls: number; agent: string | null; median_days_between_calls: number | null }[]
}
export interface PortSizes {
  rows: { size: string; unload?: number | null; load?: number | null; total?: number | null; boxes: number | null; share: number | null }[]
  dirs: ('unload' | 'load' | 'total')[]; series: Record<string, (number | null)[]>; total: number | null; container_only?: boolean
  by_agent?: ({ agent: string; boxes: number | null; share: number | null; share40: number | null } & Record<string, number | string | null>)[]; agents?: number
  agent_series?: Record<string, Record<string, (number | null)[]>>
}
export interface PortGroup {
  kind: string; value: number | null; ports: string[]; transit: number | null; direct: number | null
  direct_calls: number | null; direct_by_port?: Record<string, number>
}
export interface PortStructure {
  measure: string; groups: PortGroup[]; gateway: number | null; feeder: number | null; relay_ratio: number | null
  transit_known: boolean; transit_share?: number | null; direct_calls?: number; direct_by_port?: Record<string, number>
}
export interface PortRequest { filters: Config['filters']; period: Period; roles: Record<string, string | string[] | null>; berths: number | null; cleaning: Config['cleaning'] }

export interface Health { ok: boolean; version: string; build: string | null; commit: string | null }
export interface About {
  version: string; frontend: { version?: string; build?: string }; commit: string | null; started: number; python: string
  database: { dialect: string; host: string | null; schema: string | null }; tables: number
  password_protection: boolean; ask_claude: boolean
}

export type Role = 'admin' | 'editor' | 'viewer'
export interface User {
  id: string; username: string; name: string; role: Role; role_label: string; active: boolean
  created: number | null; last_login: number | null; shared: boolean
  locations: string[]   // viewers only: the locations they may see; empty = all
}
export interface AuthStatus { required: boolean; authenticated: boolean; configured: boolean; accounts?: boolean; user?: User | null }
const json = (method: string, body: unknown) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

// Port figures: requests made at the same moment (home, welcome window, page) share one call, and
// the last answer for each request is kept on this device so a page can show it straight away
// while fresh figures load.
const portInflight = new Map<string, Promise<PortResult>>()
const PORT_CACHE = 'insight:portcache'
const portCacheKey = (id: string, body: PortRequest) => `${id}|${JSON.stringify(body)}`
export function cachedPort(id: string, body: PortRequest): PortResult | null {
  try {
    const all = JSON.parse(localStorage.getItem(PORT_CACHE) ?? '[]') as [string, PortResult][]
    return all.find(([k]) => k === portCacheKey(id, body))?.[1] ?? null
  } catch { return null }
}
function keepPort(key: string, r: PortResult) {
  try {
    const all = (JSON.parse(localStorage.getItem(PORT_CACHE) ?? '[]') as [string, PortResult][]).filter(([k]) => k !== key)
    all.unshift([key, r])
    localStorage.setItem(PORT_CACHE, JSON.stringify(all.slice(0, 3)))
  } catch { try { localStorage.removeItem(PORT_CACHE) } catch { /* storage full or blocked */ } }
}

export const api = {
  port: (id: string, body: PortRequest) => {
    const key = portCacheKey(id, body)
    let p = portInflight.get(key)
    if (!p) {
      p = post<PortResult>(`/api/datasets/${id}/port`, body)
        .then((r) => { keepPort(key, r); return r })
        .finally(() => portInflight.delete(key))
      portInflight.set(key, p)
    }
    return p
  },
  health: () => req<Health>('/api/health'),
  about: () => req<About>('/api/about'),
  authStatus: (signal?: AbortSignal) => req<AuthStatus>('/api/auth/status', { signal }),
  login: (username: string, password: string) => { try { localStorage.removeItem(PORT_CACHE) } catch { /* blocked */ } return post<{ ok: boolean; user: User }>('/api/auth/login', { username, password }) },
  changePassword: (current: string, next: string) => post<{ ok: boolean }>('/api/auth/password', { current, new: next }),
  users: () => req<User[]>('/api/users'),
  addUser: (u: { username: string; name: string; role: Role; password: string; locations?: string[] }) => post<User>('/api/users', u),
  updateUser: (id: string, changes: Partial<{ name: string; role: Role; active: boolean; password: string; locations: string[] }>) =>
    req<User>(`/api/users/${id}`, json('PATCH', changes)),
  deleteUser: (id: string) => req<{ ok: boolean }>(`/api/users/${id}`, { method: 'DELETE' }),
  logout: () => { try { localStorage.removeItem(PORT_CACHE) } catch { /* blocked */ } return post<{ ok: boolean }>('/api/auth/logout', {}) },
  list: () => req<Dataset[]>('/api/datasets'),
  get: (id: string) => req<DatasetDetail>(`/api/datasets/${id}`),
  database: () => req<{ dialect: string; database: string; host: string | null }>('/api/database'),
  importPreview: (file: File) => { const f = new FormData(); f.append('file', file); return req<ImportPreview>('/api/imports/preview', { method: 'POST', body: f }) },
  importPlan: (imp: string, c: SheetChoice) => post<SyncReport>(`/api/imports/${imp}/plan`, c),
  importCommit: (imp: string, sheets: SheetChoice[]) => post<SyncReport[]>(`/api/imports/${imp}/commit`, { sheets }),
  uploads: (id: string) => req<{ id: string; file: string; sheet: string; created: number; report: SyncReport }[]>(`/api/datasets/${id}/uploads`),
  sample: () => post<Dataset>('/api/datasets/sample', {}),
  combine: (b: { left: string; right: string; mode: 'append' | 'join'; key?: string; how?: string }) => post<Dataset>('/api/datasets/combine', b),
  remove: (id: string) => req(`/api/datasets/${id}`, { method: 'DELETE' }),
  analyze: (id: string, c: Config) => post<Analysis>(`/api/datasets/${id}/analyze`, c),
  whatif: (id: string, b: { config: Config; driver_col: string | null; cost_col: string | null; elasticity: number | null; scenarios: Scenario[] }) =>
    post<WhatIf>(`/api/datasets/${id}/whatif`, b),
  scatter: (id: string, c: Config, x: string, y: string, color?: string | null) =>
    post<{ points: Row[]; r: number | null; slope: number | null; intercept: number | null }>(
      `/api/datasets/${id}/scatter?${new URLSearchParams({ x, y, ...(color ? { color } : {}) })}`, c),
  rows: (id: string, c: Config, q: { offset: number; limit: number; sort?: string; desc?: boolean; search?: string }) =>
    post<{ total: number; rows: Row[] }>(`/api/datasets/${id}/rows?${new URLSearchParams(
      Object.entries(q).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)]))}`, c),
  ask: (id: string, question: string, config: Config, history: { role: string; content: string }[]) =>
    post<{ answer: string; trace: { tool: string; input: unknown; error: boolean }[] }>(`/api/datasets/${id}/ask`, { question, config, history }),
  items: <T,>(id: string, kind: string) => req<SavedItem<T>[]>(`/api/datasets/${id}/items/${kind}`),
  addItem: <T,>(id: string, kind: string, name: string, payload: T) => post<SavedItem<T>>(`/api/datasets/${id}/items/${kind}`, { name, payload }),
  addAlert: (id: string, r: { name: string; metric: string; op: string; threshold: number }) => post(`/api/datasets/${id}/alerts`, r),
  deleteItem: (itemId: string) => req(`/api/items/${itemId}`, { method: 'DELETE' }),
  async download(id: string, kind: 'xlsx' | 'csv', c: Config) {
    const r = await fetch(`/api/datasets/${id}/export.${kind}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) })
    if (r.status === 401) window.dispatchEvent(new Event('insight:unauthorized'))
    if (!r.ok) throw new Error('Export failed')
    const url = URL.createObjectURL(await r.blob())
    const a = Object.assign(document.createElement('a'), { href: url, download: kind === 'xlsx' ? 'insight-report.xlsx' : 'cleaned-data.csv' })
    a.click(); URL.revokeObjectURL(url)
  },
}
