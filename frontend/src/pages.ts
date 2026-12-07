export const TABS = ['Port operations', 'Our ports', 'Traffic & throughput', 'Traffic forecast', 'Performance targets', 'Capacity scenarios',
  'Operational statistics', 'Port data', 'Ask Claude', 'Snapshots & alerts', 'Settings', 'Help'] as const
export type Tab = typeof TABS[number]
export const TABS_FOR_KEYS = TABS.slice(0, 9)
