import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'
import type { User } from '../api'

export function SignOutDialog({ me, onCancel, onConfirm }: { me: User | null; onCancel: () => void; onConfirm: () => void }) {
  const [busy, setBusy] = useState(false)
  const ok = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    ok.current?.focus()
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onCancel() } }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onCancel])
  const name = me && !me.shared ? me.name : 'Shared password'
  const role = me ? (me.shared ? 'Shared access' : me.role_label || me.role) : 'Signed in'
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')
  const since = me?.last_login ? new Date(me.last_login * 1000) : null
  return (
    <div className="so-bg" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onCancel() }}>
      <div className="so" role="alertdialog" aria-modal="true" aria-labelledby="so-t" aria-describedby="so-d">
        <div className="so-head">
          <div className="so-top"><span className="so-kicker">Session · sign out</span><span className="so-live"><i />active</span></div>
          <div className="so-ic"><Icon name="logout" size={24} /></div>
          <h2 id="so-t">Sign out of MPL Port Insights?</h2>
          <p id="so-d">You will need your password to come back in.</p>
        </div>
        <div className="so-body">
          <div className="so-who">
            <span className="so-av">{initials || '•'}</span>
            <div><b>{name}</b><span>{role}{since ? ` · signed in ${since.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : ''}</span></div>
          </div>
          <ul className="so-notes">
            <li><Icon name="gear" size={14} />Appearance and saved choices stay on this device.</li>
            <li><Icon name="table" size={14} />Port data and snapshots are not affected.</li>
          </ul>
        </div>
        <div className="so-foot">
          <button className="ghost" onClick={onCancel} disabled={busy}>Stay signed in</button>
          <button ref={ok} className="so-go" disabled={busy} onClick={() => { setBusy(true); onConfirm() }}>
            <Icon name="logout" size={16} />{busy ? 'Signing out…' : 'Sign out'}</button>
        </div>
        <div className="so-keys"><kbd>Enter</kbd> sign out · <kbd>Esc</kbd> stay</div>
      </div>
    </div>
  )
}
