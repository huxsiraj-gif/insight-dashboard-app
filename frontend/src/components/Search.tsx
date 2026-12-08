import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './Icon'

export interface SearchItem { id: string; label: string; group: string; icon: string; hint?: string; keys?: string; run: () => void }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Wrap the first match of each search word in <mark>; positions map 1:1 as long as norm keeps length. */
function hi(text: string, words: string[]) {
  const n = norm(text)
  if (!words.length || n.length !== text.length) return text
  const marks: [number, number][] = []
  for (const w of words) { const i = n.indexOf(w); if (i >= 0) marks.push([i, i + w.length]) }
  if (!marks.length) return text
  marks.sort((a, b) => a[0] - b[0])
  const out: React.ReactNode[] = []
  let at = 0
  marks.forEach(([a, b], k) => { if (a < at) return; out.push(text.slice(at, a), <mark key={k}>{text.slice(a, b)}</mark>); at = b })
  out.push(text.slice(at))
  return out
}

/** Search window: type to find a page, tab, setting or action; arrows and Enter to open. */
export function Search({ items, onClose }: { items: SearchItem[]; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => { input.current?.focus() }, [])
  const words = useMemo(() => norm(q).split(/\s+/).filter(Boolean), [q])
  const found = useMemo(() => {
    if (!words.length) return items
    return items
      .map((it) => {
        const hay = norm(`${it.label} ${it.group} ${it.hint ?? ''} ${it.keys ?? ''}`)
        if (!words.every((w) => hay.includes(w))) return null
        const lab = norm(it.label)
        return { it, score: lab.startsWith(words[0]) ? 0 : lab.includes(words[0]) ? 1 : 2 }
      })
      .filter((x): x is { it: SearchItem; score: number } => !!x)
      .sort((a, b) => a.score - b.score)
      .map((x) => x.it)
  }, [words, items])
  const counts = useMemo(() => found.reduce<Record<string, number>>((m, it) => { m[it.group] = (m[it.group] ?? 0) + 1; return m }, {}), [found])
  useEffect(() => { setAt(0) }, [q])
  useEffect(() => { list.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' }) }, [at])
  const open = (it?: SearchItem) => { if (!it) return; onClose(); it.run() }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setAt((a) => Math.min(found.length - 1, a + 1)) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((a) => Math.max(0, a - 1)) }
    else if (e.key === 'Enter') { e.preventDefault(); open(found[at]) }
    else if (e.key === 'Escape') { e.preventDefault(); onClose() }
  }
  let last = ''
  return (
    <div className="modal-bg search-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="search v2" role="dialog" aria-modal="true" aria-label="Search">
        <div className="sx-head">
          <div className="sx-top">
            <span className="sx-kicker">Search · command console</span>
            <span className="sx-count">{q ? `${found.length} match${found.length === 1 ? '' : 'es'}` : `${items.length} destinations`}</span>
          </div>
          <div className="search-field">
            <Icon name="search" size={20} />
            <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Search pages, charts, settings…"
              role="combobox" aria-expanded="true" aria-controls="search-list" aria-activedescendant={found[at] ? `s-${found[at].id}` : undefined} />
            {q && <button className="sx-clear" aria-label="Clear search" onClick={() => { setQ(''); input.current?.focus() }}>✕</button>}
            <kbd>Esc</kbd>
          </div>
        </div>
        <div className="search-list" id="search-list" role="listbox" ref={list}>
          {found.length === 0 && (
            <div className="sx-none"><Icon name="search" size={22} /><b>Nothing matches “{q}”</b><span>Try a page name, a chart, a setting or an action such as “dark”.</span></div>)}
          {found.map((it, i) => {
            const head = it.group !== last ? (last = it.group) : null
            return (
              <div key={it.id}>
                {head && <div className="search-group"><span>{head}</span><i>{counts[head]}</i></div>}
                <button id={`s-${it.id}`} role="option" aria-selected={i === at} className={i === at ? 'on' : ''}
                  onMouseMove={() => setAt(i)} onClick={() => open(it)}>
                  <span className="search-icon"><Icon name={it.icon} size={17} /></span>
                  <span className="search-text"><b>{hi(it.label, words)}</b>{it.hint && <small>{hi(it.hint, words)}</small>}</span>
                  {i === at && <span className="sx-go">open <Icon name="enter" size={14} /></span>}
                </button>
              </div>)
          })}
        </div>
        <div className="search-foot"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Esc</kbd> close</span><span className="sx-foot-r"><kbd>Ctrl</kbd><kbd>K</kbd> or <kbd>/</kbd> anywhere</span></div>
      </div>
    </div>
  )
}
