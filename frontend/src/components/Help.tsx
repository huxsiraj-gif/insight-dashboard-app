import { TABS_FOR_KEYS } from '../pages'

const KPIS: [string, string][] = [
  ['Vessel calls', 'Number of vessel visits: one per row in a vessel-call sheet, or the sum of a "calls" / "no. of vessels" column in a summary sheet.'],
  ['TEU handled', 'Twenty-foot equivalent units discharged plus loaded. Columns such as "TEU discharged" and "TEU loaded" are added together.'],
  ['Cargo tonnes', 'Total cargo weight handled (tonnes / MT / freight tons). Vessel size columns (GRT, GT, DWT) are never counted as cargo.'],
  ['Avg turnaround', 'Average time from arrival (ATA) to departure (ATD). Shown in hours, or days when over 72 hours.'],
  ['Avg waiting at anchorage', 'Average time from arrival (ATA) to berthing (ATB). A large share of turnaround spent waiting points to berth capacity or scheduling limits.'],
  ['Avg time at berth', 'Average time from berthing (ATB) to departure (ATD): the service time alongside.'],
  ['Berth occupancy', 'Hours vessels spent at berth ÷ (number of berths × hours in the period). Above about 70%, waiting times usually climb sharply.'],
  ['Crane productivity', 'Crane moves ÷ crane (or gang) hours: moves per crane hour.'],
  ['Avg dwell', 'Average days cargo or containers stay in the yard or storage.'],
  ['Revenue per TEU / tonne', 'Revenue ÷ TEU handled (or ÷ tonnes when there is no TEU column).'],
  ['TEU / tonnes per call', 'Average volume handled per vessel call.'],
  ['YoY', 'Change against the same period last year (e.g. this November vs last November).'],
]

export function HelpView() {
  return (
    <div className="settings help">
      <div className="card">
        <header><h2>Getting started</h2></header>
        <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 6 }}>
          <li>Download the <a href="/templates/mpl-port-data-template.xlsx" download>port data template</a>, fill in your figures, then open <b>Settings → Port data</b> and upload it (Excel or CSV).</li>
          <li>Review each sheet in the import window and click <b>Import to database</b>. Each sheet becomes a table, with columns from its first row.</li>
          <li>Open <b>Port operations</b>. If a KPI is missing, check <b>Settings → Column roles</b> and tell the app which column holds it.</li>
          <li>Next month, upload the updated workbook again: only new and changed rows are written, and the history stays.</li>
          <li>Use <b>Ask Claude</b> for questions in plain language, and <b>Excel report</b> to share figures.</li>
        </ol>
      </div>
      <div className="card">
        <header><h2>Port KPI definitions</h2></header>
        <dl>{KPIS.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </div>
      <div className="card">
        <header><h2>Recognised column names</h2></header>
        <p className="small muted" style={{ margin: 0 }}>Arrival: ATA, Arrival, Anchored · Berthing: ATB, Berthed, All fast · Departure: ATD, Departure, Sailed ·
          Port, Harbour, Terminal, Berth, Wharf, Jetty · Vessel name, Vessel type · Commodity, Cargo type · Import / Export ·
          TEU, Containers, Boxes · Tonnes, MT, Weight · Crane moves, Lifts · Crane hours, Gang hours · Dwell days · Revenue, Charges, Tariff, MVR ·
          No. of vessels, Calls. Other names can be mapped by hand in Settings → Column roles.</p>
      </div>
      <div className="card">
        <header><h2>Users and roles</h2></header>
        <dl className="about">
          <dt><b>Administrator</b></dt><dd>Everything, plus Settings → Users: add people, change roles, reset passwords, disable or delete accounts.</dd>
          <dt><b>Editor</b></dt><dd>Uploads and imports port data, deletes tables, saves snapshots and alerts.</dd>
          <dt><b>Viewer</b></dt><dd>Sees every page, exports reports and asks questions, but changes nothing. An administrator can limit a viewer to some locations (for example only Kulhudhuffushi Port): every page, export and answer then uses only those rows.</dd>
        </dl>
        <p className="small muted" style={{ margin: 0 }}>Change your own password in Settings → My account. Resetting someone’s password or
          disabling them signs them out on every device.</p>
      </div>
      <div className="card">
        <header><h2>Keyboard shortcuts</h2></header>
        <dl>
          {TABS_FOR_KEYS.map((t, i) => <div key={t} style={{ display: 'contents' }}><dt><kbd>{i + 1}</kbd></dt><dd>{t}</dd></div>)}
          <dt><kbd>,</kbd></dt><dd>Settings</dd>
          <dt><kbd>?</kbd></dt><dd>Help</dd>
          <dt><kbd>D</kbd></dt><dd>Switch light / dark mode</dd>
        </dl>
      </div>
    </div>
  )
}
