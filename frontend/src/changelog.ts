// What's new, newest first. Shown in Settings → About.
export const CHANGELOG: { version: string; date: string; items: string[] }[] = [
  { version: '2.45.0', date: '2026-12-08', items: [
    'The phone’s Back button now works inside the app. Back returns to the page you were on before, step by step, and closes an open menu, search or dialog first, instead of closing the app. From Home, Back leaves the app as usual. The browser’s Back and Forward buttons work the same way.',
  ] },
  { version: '2.44.0', date: '2026-12-08', items: [
    'Ask Claude: when the server has no Anthropic API key yet, the page now says so up front (status “Not set up”) and explains how an administrator switches it on in Render, instead of showing an error after you ask a question.',
  ] },
  { version: '2.43.0', date: '2026-12-08', items: [
    'New logo everywhere. The MPL mark now appears on the sign-in screen, the welcome briefing, the home screen, the sidebar, the feedback panel, the browser tab and the icon you get when you add the app to a phone or desktop home screen.',
  ] },
  { version: '2.42.0', date: '2026-12-08', items: [
    'Picking a port is much faster. After you open Port operations or Our ports, the server works out each port’s figures in the background while it is otherwise idle, so choosing a port (or clearing the port filter again) is usually instant instead of waiting several seconds. The port figures themselves are also quicker to work out, with exactly the same results.',
  ] },
  { version: '2.41.0', date: '2026-12-08', items: [
    'Our ports: cards line up. “Where we operate” and the selected port card now end at the same height, with the “In your data” panel at the bottom; the five service cards sit in one even row (two columns with the last one full-width on medium screens); the gallery fills whole rows with no gaps at any width; and long facility names such as Malé Commercial Harbour wrap instead of being cut off.',
  ] },
  { version: '2.40.0', date: '2026-12-08', items: [
    'Faster Port operations: the page now shows the figures it loaded last time straight away and refreshes them in the background, instead of empty boxes while the server works. When the home screen, the welcome window and a page ask for the same figures at once, they are worked out only once. The server loads your tables from the database as soon as it starts, and the keep-awake check that stops the free server going to sleep now runs reliably, so the “server is waking up” wait should be rare. Saved figures are cleared from the device when anyone signs in or out.',
  ] },
  { version: '2.39.0', date: '2026-12-08', items: [
    'Our ports: the selected port card is rearranged and much more compact. A dark header strip carries the port code, kind and name; the photo is now a small framed picture (with the Photo / Aerial switch) beside the description instead of a full-width banner; key facts are a neat two-column table; services sit under their own label; and the “In your data” figures are an even row of tiles with the Open Port operations button below. On medium-width screens the port list and the card now stack, so neither gets squeezed.',
  ] },
  { version: '2.38.0', date: '2026-12-08', items: [
    'The top of the sidebar is restyled: the logo sits in a glowing tile; your account is a crew card with your initials, a green online light and a role badge coloured by access (administrator, editor, viewer or shared), with a sign-out button that turns red on hover; and mode and colour theme are a small labelled Look panel, so all four colour dots now fit instead of the last one being cut off.',
  ] },
  { version: '2.37.0', date: '2026-12-08', items: [
    'Signing out now asks in the app’s own console-style window instead of the browser’s plain box: it shows who is signed in and their access, notes that appearance and saved choices stay on this device and that port data is not affected, and offers Stay signed in or Sign out (Enter signs out, Esc stays). It is used everywhere you can sign out: the home screen, the sidebar, search and Settings → My account.',
  ] },
  { version: '2.36.0', date: '2026-12-08', items: [
    'Settings is restyled as a control panel: a dark, numbered section rail with a glowing marker; a header panel naming the section you are on, what it covers and its place in the list, with a status strip showing the table in use, its records, where data is stored, the current look and who is signed in. Port data now shows the database table, records, columns and last update as tiles, and resetting this device sits in its own clearly marked danger zone. All settings work as before.',
  ] },
  { version: '2.35.0', date: '2026-12-08', items: [
    'Help is restyled as an operator manual: a header panel with readouts for the KPIs, column names, roles and shortcuts it covers, and a match count while you search; a contents rail with numbered sections that follows where you are on the page; numbered section headings; each KPI with its formula (for example ATD − ATA); a table of what administrators, editors and viewers can do; and the words you search for highlighted in the results.',
  ] },
  { version: '2.34.0', date: '2026-12-08', items: [
    'The search window (Ctrl K or /) is restyled as a command console: a dark header showing how many matches or destinations there are, a larger search field with a clear button, matching words highlighted in each result, a count beside each group, a glowing marker and an “open ↵” label on the selected row, a clearer message when nothing matches, and a footer listing the keys. Search finds the same pages, charts, settings and actions as before.',
  ] },
  { version: '2.33.0', date: '2026-12-08', items: [
    'Port operations is restyled as an ops room: a header panel naming the tab you are on, with the record count, period, latest month and filters in use, readouts for how many measures are improving or worsening, and numbered tabs in a console bar with a glowing marker. KPI tiles are instruments with monospaced figures, a coloured edge and change chip for the direction, and year-on-year beside them; click a tile to show that measure in the chart. Port insights and each tab’s key points are now signal cards tagged up, down, watch or note.',
  ] },
  { version: '2.32.0', date: '2026-12-08', items: [
    'Our ports is restyled in the console look: the harbour photo header with a grid overlay and monospaced readouts; a Facilities panel grouping every site by kind, each with its own colour and code tile; the selected port’s photo with its code and name over it, its key facts as specification tiles and its services as tags; services as numbered cards showing how many services each covers; milestones with a large year, a counter and earlier / later buttons; and a gallery led by one large photo. All the port information is unchanged.',
  ] },
  { version: '2.31.0', date: '2026-12-08', items: [
    'Traffic & throughput is restyled as a traffic deck: a header panel with the total in large figures, the records and date range, a glowing sparkline of the trend, and readouts for the latest period, the change on last year, the forecast and the target (or the average when there is no target). Operational insights are now a grid of signal cards tagged up, down, watch, note or alert, and the breakdown table is a ranking with a bar for each value, its share and its change in the last period.',
  ] },
  { version: '2.30.0', date: '2026-12-08', items: [
    'Traffic forecast is restyled as an outlook: a header panel with the next period’s forecast and its change, the total for the forecast horizon, the model’s accuracy and the number of unusual periods, beside a column for each coming period showing its forecast and 95% range. Unusual periods are listed as tags under the chart, models are ranked by accuracy with bars and an “in use” badge, and the forecast table shows each period’s range as a bar.',
  ] },
  { version: '2.29.0', date: '2026-12-08', items: [
    'Performance targets is restyled as a scorecard: a glowing ring showing the year to date against target, a strip of squares for every period (green on target, red below, dashed for forecast), and readouts for periods on target, the current on-target streak, the latest period and the forecast against target. The detail table now has a bar for each period’s attainment with a mark at 100%, and forecast periods are tagged. With no target set, the page explains the three kinds of target you can choose.',
  ] },
  { version: '2.28.0', date: '2026-12-08', items: [
    'Capacity scenarios is restyled as a planning deck: a header panel with the baseline, the best scenario, the baseline against target and the elasticity; capacity drivers with a live “10% more driver gives …” readout and the formula shown plainly; each scenario as its own colour-coded card with sliders and number boxes for traffic volume, tariff / driver and operating cost, and its projected total, change on baseline and share of target right on the card; an Add scenario tile; scenario sets saved by name on the page and reloaded with one click; Compare as bars either side of the baseline; and the target gap as a progress bar with the extra traffic needed.',
  ] },
  { version: '2.27.0', date: '2026-12-08', items: [
    'Operational statistics is restyled as an instrument bay: a header panel with rows in view, number columns, columns with outliers and the strongest link between two columns; column profiles with a box plot of each column’s spread, a bar for missing values, the median highlighted, skew and outliers flagged (click a row to see its distribution); the distribution chart with mean, median, standard deviation and shape beneath it; a cleaner correlation grid with the strongest links listed (click one to plot it); and the relationship chart labelled as strong, moderate or weak, positive or negative.',
  ] },
  { version: '2.26.0', date: '2026-12-08', items: [
    'Snapshots & alerts is restyled as a watch station: a header panel counting triggered alerts, alerts that are OK, snapshots and saved views; alerts as status cards with a coloured light (a pulsing red light when triggered), the rule in words and the current value; a new-alert builder that reads as a sentence (“Alert me when … is below … %”); snapshots on a timeline, with the comparison to now showing each change in green or red; and saved views as cards showing their settings, applied with one click. Snapshots and views are now named in a box on the page instead of a pop-up.',
  ] },
  { version: '2.25.0', date: '2026-12-08', items: [
    'Ask Claude is restyled as an analyst console: a header panel showing the measure and split in use and how many questions and data queries this conversation has made; suggested questions as numbered cards; your questions and Claude’s answers as labelled, timestamped messages, with tables in answers laid out cleanly and the data queries behind each answer shown as tags; an animated “Querying your data…” indicator; a New conversation button; and a larger question box (Enter to ask, Shift + Enter for a new line).',
  ] },
  { version: '2.24.0', date: '2026-12-08', items: [
    'Port data is restyled: a console panel for the table in use (records, columns, last update and row key as readouts) with the cleaning steps shown as a pipeline from rows loaded to rows analysed; a rows toolbar with search, a row count and page buttons; column headings that stay in view and show each column’s type; numbers in a monospaced font; and upload history as a list of cards with added, updated, unchanged and deleted tags.',
  ] },
  { version: '2.23.0', date: '2026-12-08', items: [
    'Help is now a help centre: a search box that filters everything on the page as you type, quick-jump buttons, Getting started as numbered steps, KPI definitions as cards, recognised column names as grouped chips (matches highlighted), the three roles as cards, and keyboard shortcuts as keycaps, now including Ctrl K, / and Ctrl B.',
  ] },
  { version: '2.22.0', date: '2026-12-08', items: [
    'Settings is restyled: a section menu on the left with an icon and a short hint for each section (a scrolling strip on phones), Light, Dark and Match device as preview tiles, round colour swatches, switch-style toggles, About as status tiles, and What’s new as a release timeline (earlier releases fold away).',
  ] },
  { version: '2.21.0', date: '2026-12-08', items: [
    'The Welcome window is restyled as a console briefing: numbered feature modules, the latest figures as readouts, quick-start keyboard shortcuts (Ctrl K, 1–9, Ctrl B, ?), a switch for “Don’t show this again” and a gradient Get started button.',
  ] },
  { version: '2.20.0', date: '2026-12-08', items: [
    'A new Home screen in the console style: a clock and date, a greeting, live readouts for the latest month of your data (vessel calls, TEU, cargo tonnes and container port time, each with its change on the month before), and numbered modules for each section that light up in their own colour. Press 1–9 to jump, or Ctrl K to search.',
  ] },
  { version: '2.19.0', date: '2026-12-08', items: [
    'A new “Access verified” animation after signing in, in the same console style: radar rings lock on, a glowing check mark draws in, a short status log fills in (credentials checked, loading port data, opening the dashboard) and a progress bar runs while the dashboard opens.',
  ] },
  { version: '2.18.0', date: '2026-12-08', items: [
    'A new sign-in page in the same style as the app: a harbour-control console with the north-to-south port route under a slow radar sweep, and the sign-in form on a glass panel with a gradient Sign in button. On phones only the form shows.',
  ] },
  { version: '2.17.0', date: '2026-12-08', items: [
    'A new look across the app, our own rather than other port tools’: a deep navy sidebar with a glowing marker on the current page, a dotted page background, KPI tiles styled as instrument readouts with monospaced figures, underline tabs with a glowing marker, gradient primary buttons, cleaner tables with monospaced headings, and glowing edges on the Home tiles.',
    'Our ports → Where we operate no longer uses a map. It shows the port network from north to south: Kulhudhuffushi, the Greater Malé ports and Hithadhoo on one route line, with each port’s type, its distance from Malé and a bar for its share of your data. Click a port to see its details.',
  ] },
  { version: '2.16.0', date: '2026-12-08', items: [
    'A more distinctive chart style, our own rather than the look of other port tools: gradient bars, softly glowing lines with a pulsing marker on the latest value, a dark tooltip with monospaced figures, dotted grids, monospaced axis labels, and an accent strip and corner glow on every chart card.',
    'The main chart on Port operations shows the average as a dashed line. The Throughput tab uses the app’s own colours.',
  ] },
  { version: '2.15.0', date: '2026-12-08', items: [
    'A modern look for every chart: smooth lines with a soft fade beneath, a highlighted point and a dashed guide as you hover, rounder and slimmer bars (the bar you point at stays bright while the others dim), a cleaner tooltip, pill-style legends, and a short draw-in animation (off when Reduce motion is on, and when printing). KPI sparklines get the same fade.',
  ] },
  { version: '2.14.1', date: '2026-12-08', items: [
    'Fixed the port map showing “API key required”: the street map now uses OpenStreetMap’s own tiles, darkened in dark mode.',
  ] },
  { version: '2.14.0', date: '2026-12-08', items: [
    'Our ports → Where we operate is now a real, zoomable map (OpenStreetMap) instead of a sketch. Switch between Map and Satellite, jump to All ports or Greater Malé, and click a port to fly to it. The map follows light and dark mode.',
  ] },
  { version: '2.13.0', date: '2026-12-08', items: [
    'The sidebar can be collapsed to icons only: use the button beside the page title or press Ctrl+B (⌘B on Mac). The app remembers your choice.',
    'New search: click Search in the top bar, or press Ctrl+K (⌘K) or /, then type to jump to any page, Port operations tab or Settings section, or to run an action such as the Excel report or switching mode. Use the arrow keys and Enter.',
  ] },
  { version: '2.12.0', date: '2026-12-08', items: [
    'A modern look on every page: cleaner slate colours, bold sans-serif headings, rounder cards with soft shadows, a grey sidebar with a Navigation heading, a breadcrumb and a large page title with its icon, pill-style tabs, dashed chart grids and highlighted table rows. Dark mode uses deep navy.',
  ] },
  { version: '2.11.0', date: '2026-12-08', items: [
    'Port operations → Throughput (was Unload & load) opens with year-to-date cards: container TEU and conventional freight tonnes, against the same months last year.',
    'New charts: yearly container throughput against unloaded and loaded (full year or year to date), monthly TEU volume with vessel calls (pick a year), average TEU per call year by year (pick years; unloaded, both or loaded), and quarterly throughput by year.',
  ] },
  { version: '2.10.0', date: '2026-12-08', items: [
    'New sign-in page: a dark panel with the logo beside a slowly drifting wall of port charts. On phones the charts fade behind the form.',
    'After signing in, a short “Access verified” animation, then a new Home screen: a greeting and a tile for each section. Home is in the menu too.',
    'A Welcome window the first time you open a section in a session, with the latest figures and a quick start. Tick “Don’t show this again” to turn it off.',
  ] },
  { version: '2.9.0', date: '2026-12-08', items: [
    'Port operations is split into tabs: Overview, Unload & load, Turnaround, Container sizes, Call patterns, By agent, port & more, and Data checks. Each tab opens with its key points, and the app remembers the last tab you used.',
    'Unload & load: unloaded and loaded TEU on container vessels by period, per call and biggest call, loaded as a share of unloaded, and freight tonnes on non-container vessels with the median and biggest call.',
    'Turnaround: median time in port by period with the middle half shaded, the slowest 10%, the container handling rate (TEU an hour in port), time in port by call size, how long vessels stay, time in port by agent, and the longest stays.',
    'Data checks: calls with no departure time, departures before arrival and stays over 30 days, with the calls still open listed.',
    'Numbers are easier to read: fewer decimals (1,335 not 1,334.53; 6.4 days not 6.43 days). The breakdown tab opens on vessel agents.',
  ] },
  { version: '2.8.0', date: '2026-12-08', items: [
    'New “Vessel call patterns” card on Port operations, container and conventional (non-container) vessels apart: calls by month of the year, by day of the week and by hour, how often the same vessel returns, vessels in port at once by period, and the most frequent vessels.',
    'Port insights give each vessel class’s calls, how often the same vessel returns and how many arrivals bunch within 24 hours, name strongly seasonal calls, and warn when one arrival time (such as 06:00) looks like a default entry.',
  ] },
  { version: '2.7.0', date: '2026-12-08', items: [
    'Containers by size by agent and month: pick one of the 10 largest vessel agents above the size chart to see its 20ft, 40ft and 45ft boxes for each period.',
  ] },
  { version: '2.6.0', date: '2026-12-08', items: [
    'Containers by size by vessel agent: 20ft, 40ft and 45ft boxes for each agent, their share of all boxes and the 40ft share of each agent’s boxes, on container vessels.',
    'Port insights name which of the largest agents bring the most and the fewest 40ft boxes.',
  ] },
  { version: '2.5.1', date: '2026-12-08', items: [
    'Where a table holds both kinds of vessel, only container vessels (10 TEU or more) are counted by size; the few boxes on non-container vessels are left out.',
  ] },
  { version: '2.5.0', date: '2026-12-08', items: [
    'New “Containers by size” card on Port operations: 20ft, 40ft and 45ft boxes, unloaded and loaded, their share of all boxes, and the size mix by period.',
    'Port insights say what share of boxes each size makes up, and when the 40ft share has moved against a year earlier.',
  ] },
  { version: '2.4.2', date: '2026-12-08', items: [
    'A vessel with fewer than 10 TEU is now counted as non-container: non-container vessels carry freight tonnes and may carry a few boxes. Container vessels are those with 10 TEU or more.',
  ] },
  { version: '2.4.1', date: '2026-12-08', items: [
    'Vessel agent column recognised: volumes and calls by agent, and how much the top agents handle.',
    'Container vessels (TEU, unload + load) and non-container vessels (freight tonnes) are analysed separately: calls, TEU per container call, tonnes per non-container call and median port time for each, plus a “Cargo class” breakdown.',
    'Column names with underscores (Unload_TEUS, Load_TEUS, 20_unload_unit…) are now recognised, so voyage-wise throughput files show TEU, containers and the import/export split.',
    'The start screen counts the seconds while the server wakes.',
  ] },
  { version: '2.4.0', date: '2026-12-07', items: [
    'Viewers can be limited to locations: in Settings → Users, tick the ports, terminal or harbours a viewer may see (or leave “All locations”).',
    'A limited viewer sees only rows for those locations on every page, in exports and in Ask Claude answers; snapshots, which hold figures for all locations, are hidden from them.',
    'The account button shows a limited viewer’s locations.',
  ] },
  { version: '2.3.1', date: '2026-12-07', items: [
    'Hulhumalé Terminal, next to MCH, is shown with its own flow: containers transferred from MCH, which has limited space, to be cleared at the terminal (not transit). The regional ports keep transit cargo relayed from MCH.',
    'The “Cargo flow” column takes Transfer from MCH, Transit from MCH, Direct call or International; cargo moved on from MCH is not counted twice.',
  ] },
  { version: '2.3.0', date: '2026-12-07', items: [
    'Analysis follows MPL’s structure: the main port (MCH), the two regional ports (Kulhudhuffushi, Hithadhoo), Hulhumalé Terminal, the local harbours (North Harbour, T-Jetty Harbour) and Thilafushi, a port under development.',
    'New “Port type” breakdown and an “MPL structure” card on Port operations.',
    'Regional ports are treated as mostly receiving transit cargo relayed from MCH, plus a few direct calls; a “Cargo flow” column (Transit from MCH / Direct call) splits the two so transit cargo is not counted twice.',
    'Uploading asks which port, terminal or harbour a sheet is for (suggested from the file name), so files can be sent one port at a time into the same table.',
    'Partial data: a port with no figure for a measure is left out of it, not counted as zero, and the page says which are missing.',
  ] },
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
