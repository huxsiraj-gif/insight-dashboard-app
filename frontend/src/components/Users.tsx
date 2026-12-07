import { useCallback, useEffect, useState } from 'react'
import { api, type Role, type User } from '../api'
import { ago, toast } from '../prefs'
import { FACILITIES, KINDS } from '../mplPorts'

const ROLE_INFO: Record<Role, string> = {
  admin: 'Everything, including adding users and changing roles',
  editor: 'Upload and import port data, delete tables, save snapshots and alerts',
  viewer: 'View pages, export reports and ask questions; changes nothing. Can be limited to some locations.',
}
const ROLE_NAME: Record<Role, string> = { admin: 'Administrator', editor: 'Editor', viewer: 'Viewer' }

/** Settings → Users: administrators add people, assign roles, reset passwords and disable accounts. */
export function UsersAdmin({ me, onSignedOut }: { me: User; onSignedOut: () => void }) {
  const [users, setUsers] = useState<User[] | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const load = useCallback(() => api.users().then(setUsers).catch((e: Error) => setErr(e.message)), [])
  useEffect(() => { load() }, [load])

  const first = users !== null && users.length === 0
  const run = async (fn: () => Promise<unknown>, done: string) => {
    try { await fn(); toast(done); load() } catch (e) { toast((e as Error).message, 'bad') }
  }

  return (
    <>
      <div className="card">
        <header>
          <h2>Users</h2>
          <button className="primary" onClick={() => setAdding(true)}>Add user</button>
        </header>
        {first && (
          <div className="note">
            <b>No user accounts yet.</b> Everyone signs in with the shared password for now. Add yourself first, as an
            Administrator. As soon as the first account exists, the shared password stops working and everyone signs in
            with their own username and password.
          </div>
        )}
        {err && <div className="error">{err}</div>}
        {users === null ? <div className="card skel" style={{ height: 120 }} /> : users.length > 0 && (
          <div className="scroll"><table className="users">
            <thead><tr><th>Name</th><th>Username</th><th>Role</th><th>Locations</th><th>Status</th><th>Last sign-in</th><th /></tr></thead>
            <tbody>{users.map((u) => <UserRow key={u.id} u={u} me={me} run={run} />)}</tbody>
          </table></div>
        )}
      </div>
      <div className="card">
        <header><h2>What each role can do</h2></header>
        <dl className="about">{(Object.keys(ROLE_INFO) as Role[]).map((r) => <RoleLine key={r} r={r} />)}</dl>
      </div>
      {adding && <AddUser first={first} onClose={() => setAdding(false)} onAdded={(u) => {
        setAdding(false); load(); toast(`Added ${u.name}`)
        if (first) {   // the sign-in screen opens with this username filled in
          localStorage.setItem('insight:username', u.username)
          toast(`Now sign in as ${u.username}`, 'info'); setTimeout(onSignedOut, 2500)
        }
      }} />}
    </>
  )
}

function RoleLine({ r }: { r: Role }) {
  return <><dt><span className={`role-badge ${r}`}>{ROLE_NAME[r]}</span></dt><dd>{ROLE_INFO[r]}</dd></>
}

function UserRow({ u, me, run }: { u: User; me: User; run: (fn: () => Promise<unknown>, done: string) => void }) {
  const self = u.id === me.id
  const [editing, setEditing] = useState(false)
  return (
    <tr className={u.active ? '' : 'inactive'}>
      <td><b>{u.name}</b>{self && <span className="small muted"> (you)</span>}</td>
      <td><code>{u.username}</code></td>
      <td>
        <select value={u.role} disabled={self} title={self ? 'You can’t change your own role' : ''}
          onChange={(e) => run(() => api.updateUser(u.id, { role: e.target.value as Role }), `${u.name} is now ${ROLE_NAME[e.target.value as Role]}`)}>
          {(Object.keys(ROLE_NAME) as Role[]).map((r) => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}
        </select>
      </td>
      <td>{u.role === 'viewer' ? (
        <button className="ghost loc-btn" onClick={() => setEditing(true)} title="Choose the locations this viewer can see">
          {u.locations.length ? u.locations.join(', ') : 'All locations'} ✎</button>
      ) : <span className="small muted">All locations</span>}
        {editing && <LocationsModal name={u.name} value={u.locations} onClose={() => setEditing(false)}
          onSave={(v) => { setEditing(false); run(() => api.updateUser(u.id, { locations: v }), `${u.name} can now see ${v.length ? v.join(', ') : 'all locations'}`) }} />}
      </td>
      <td><span className={`status ${u.active ? 'on' : 'off'}`}>{u.active ? 'Active' : 'Disabled'}</span></td>
      <td className="small muted">{u.last_login ? ago(u.last_login) : 'never'}</td>
      <td className="row-actions">
        <button className="ghost" onClick={() => {
          const pw = prompt(`New password for ${u.name} (at least 8 characters). They will be signed out everywhere.`)
          if (pw) run(() => api.updateUser(u.id, { password: pw }), `Password reset for ${u.name}`)
        }}>Reset password</button>
        {!self && <button className="ghost" onClick={() => run(() => api.updateUser(u.id, { active: !u.active }),
          `${u.name} ${u.active ? 'disabled' : 'enabled'}`)}>{u.active ? 'Disable' : 'Enable'}</button>}
        {!self && <button className="ghost danger" onClick={() => {
          if (confirm(`Delete the account of ${u.name} (${u.username})? This can’t be undone.`)) run(() => api.deleteUser(u.id), `Deleted ${u.name}`)
        }}>Delete</button>}
      </td>
    </tr>
  )
}

function AddUser({ first, onClose, onAdded }: { first: boolean; onClose: () => void; onAdded: (u: User) => void }) {
  const [f, setF] = useState({ name: '', username: '', role: (first ? 'admin' : 'viewer') as Role, password: '', locations: [] as string[] })
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null)
    try { onAdded(await api.addUser({ ...f, locations: f.role === 'viewer' ? f.locations : [] })) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  const suggest = () => { const p = Array.from(crypto.getRandomValues(new Uint8Array(9)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join(''); setF({ ...f, password: p }) }
  return (
    <div className="modal-bg" onClick={onClose}>
      <form className="modal small-modal" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="modal-head"><h2 style={{ margin: 0 }}>{first ? 'Add the first administrator' : 'Add user'}</h2>
          <button type="button" className="ghost" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="modal-body">
          <label>Full name<input autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Aishath Ali" /></label>
          <label>Username (used to sign in)<input value={f.username} onChange={(e) => setF({ ...f, username: e.target.value.toLowerCase() })}
            placeholder="e.g. aishath or aishath@port.mv" autoComplete="off" /></label>
          <label>Role
            <select value={f.role} disabled={first} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
              {(Object.keys(ROLE_NAME) as Role[]).map((r) => <option key={r} value={r}>{ROLE_NAME[r]}</option>)}
            </select>
            <span className="small muted">{ROLE_INFO[f.role]}</span>
          </label>
          {f.role === 'viewer' && <div className="field">
            <span>Locations this viewer can see</span>
            <LocationPicker value={f.locations} onChange={(locations) => setF({ ...f, locations })} />
          </div>}
          <label>Temporary password
            <div className="row"><input value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} autoComplete="off" data-lpignore="true" placeholder="at least 8 characters" />
              <button type="button" onClick={suggest}>Suggest</button></div>
            <span className="small muted">Give it to them privately; they can change it in Settings → My account.</span>
          </label>
          {err && <div className="error">{err}</div>}
        </div>
        <div className="modal-foot"><span className="spacer" />
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="primary" disabled={busy || !f.username || f.password.length < 8}>{busy ? 'Adding…' : 'Add user'}</button>
        </div>
      </form>
    </div>
  )
}

/** Settings → My account: who you are, and changing your own password. */
export function MyAccount({ me, onLogout }: { me: User; onLogout: () => void }) {
  const [cur, setCur] = useState(''), [pw, setPw] = useState(''), [pw2, setPw2] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr(null)
    if (pw !== pw2) { setErr('The new passwords don’t match.'); return }
    try { await api.changePassword(cur, pw); setCur(''); setPw(''); setPw2(''); toast('Password changed. Other devices are signed out.') }
    catch (x) { setErr((x as Error).message) }
  }
  return (
    <>
      <div className="card">
        <header><h2>My account</h2><span className={`role-badge ${me.role}`}>{ROLE_NAME[me.role]}</span></header>
        <dl className="about">
          <dt>Name</dt><dd>{me.name}</dd>
          {!me.shared && <><dt>Username</dt><dd><code>{me.username}</code></dd></>}
          <dt>Access</dt><dd>{ROLE_INFO[me.role]}</dd>
          {me.role === 'viewer' && <><dt>Locations</dt><dd>{me.locations.length ? me.locations.join(', ') : 'All locations'}</dd></>}
        </dl>
        <button style={{ alignSelf: 'flex-start' }} onClick={onLogout}>Sign out</button>
      </div>
      {me.shared ? (
        <div className="card"><p className="muted small" style={{ margin: 0 }}>You are signed in with the shared password.
          {me.role === 'admin' && ' Add user accounts in Settings → Users; after that, everyone signs in with their own username.'}</p></div>
      ) : (
        <form className="card" onSubmit={submit}>
          <header><h2>Change password</h2></header>
          <div className="settings-row">
            <label>Current password<input type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} /></label>
            <label>New password<input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="at least 8 characters" /></label>
            <label>New password again<input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
          </div>
          {err && <div className="error">{err}</div>}
          <button className="primary" style={{ alignSelf: 'flex-start' }} disabled={!cur || pw.length < 8}>Change password</button>
        </form>
      )}
    </>
  )
}

/** Tick the locations a viewer may see; none ticked means all of them. */
function LocationPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (n: string) => onChange(value.includes(n) ? value.filter((x) => x !== n) : [...value, n])
  return (
    <div className="loc-picker">
      <label className="row"><input type="radio" checked={value.length === 0} onChange={() => onChange([])} /> All locations</label>
      {KINDS.map((k) => (
        <div key={k} className="loc-group">
          <span className="small muted">{k === 'Local harbour' ? 'Local harbours (not ports)' : k}</span>
          {FACILITIES.filter((f) => f.kind === k).map((f) => (
            <label key={f.id} className="row"><input type="checkbox" checked={value.includes(f.name)} onChange={() => toggle(f.name)} /> {f.name}</label>
          ))}
        </div>
      ))}
      <span className="small muted">{value.length ? `Sees only rows for ${value.join(', ')}. Tables without a port column show nothing.` : 'Sees every location.'}</span>
    </div>
  )
}

function LocationsModal({ name, value, onClose, onSave }: { name: string; value: string[]; onClose: () => void; onSave: (v: string[]) => void }) {
  const [v, setV] = useState(value)
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal small-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><h2 style={{ margin: 0 }}>Locations for {name}</h2>
          <button type="button" className="ghost" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="modal-body"><LocationPicker value={v} onChange={setV} /></div>
        <div className="modal-foot"><span className="spacer" />
          <button onClick={onClose}>Cancel</button>
          <button className="primary" onClick={() => onSave(v)}>Save</button>
        </div>
      </div>
    </div>
  )
}
