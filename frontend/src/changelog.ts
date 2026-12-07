// What's new, newest first. Shown in Settings → About.
export const CHANGELOG: { version: string; date: string; items: string[] }[] = [
  { version: '2.2.0', date: '2026-12-07', items: [
    'User accounts: each person signs in with their own username and password.',
    'Roles: Administrator, Editor and Viewer. Administrators add users, change roles, reset passwords and disable accounts in Settings → Users.',
    'Settings → My account shows your access and lets you change your password.',
    'Sign out, light/dark mode and colour theme in the top-left corner.',
  ] },
  { version: '2.1.0', date: '2026-12-07', items: [
    'New “Our ports” page: MPL’s ports and terminals on a clickable map, with photos, facts and services from port.mv.',
    'Each port shows your own figures (calls, TEU, tonnes, share) and opens Port operations filtered to it.',
    'Share-by-port bars, a milestones timeline and a photo gallery.',
    'The app opens with its own start screen while the server wakes up.',
  ] },
  {
    version: '2.0.0', date: '2026-12-07', items: [
      'New app layout with a navigation bar, Settings and Help pages.',
      'Port operations page: vessel calls, TEU, tonnes, turnaround, waiting time, berth occupancy, crane productivity, dwell and revenue.',
      'Port terms throughout; Ask Claude answers as a port operations analyst.',
      'Light, dark or system mode, four colour themes, compact layout and number format options.',
      'Faster loading: compressed responses, cached results, background warm-up and loading placeholders.',
      'Notifications, offline and new-version notices, keyboard shortcuts.',
    ],
  },
  {
    version: '1.1.0', date: '2026-12-07', items: [
      'Password protection and online hosting on Render (Singapore).',
    ],
  },
  {
    version: '1.0.0', date: '2026-12-06', items: [
      'Excel/CSV uploads become database tables; re-uploads write only new and changed rows.',
      'Statistics, forecasts, targets, what-if scenarios, snapshots, alerts and Excel reports.',
    ],
  },
]
