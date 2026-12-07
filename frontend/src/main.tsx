import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { ErrorBoundary } from './components/Feedback'
import { applyPrefs, loadPrefs } from './prefs'

applyPrefs(loadPrefs())  // theme before first paint

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><App /></ErrorBoundary></StrictMode>)
