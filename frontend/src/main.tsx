import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { ErrorBoundary } from './components/Feedback'
import { ChartDefs } from './components/Charts'
import { applyPrefs, loadPrefs } from './prefs'

applyPrefs(loadPrefs())  // theme before first paint

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><ChartDefs /><App /></ErrorBoundary></StrictMode>)
