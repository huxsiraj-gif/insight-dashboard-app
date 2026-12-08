import { useEffect, useMemo, useRef, useState } from 'react'
import { Icon } from './Icon'

export interface SearchItem { id: string; label: string; group: string; icon: string; hint?: string; keys?: string; run: () => void }

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

/** Search window: type to find a page, tab, setting or action; arrows and Enter to open. */
export function Search({ items, onClose }: { items: SearchItem[]; onClose: () => void }) {
  const [q, setQ] = useState('')
  const [at, setAt] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => { input.current?.focus() }, [])
  const found = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean)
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
  }, [q, items])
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
      <div className="search" role="dialog" aria-modal="true" aria-label="Search">
        <div className="search-field">
          <Icon name="search" size={20} />
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Search pages, charts, settings…"
            role="combobox" aria-expanded="true" aria-controls="search-list" aria-activedescendant={found[at] ? `s-${found[at].id}` : undefined} />
          <kbd>Esc</kbd>
        </div>
        <div className="search-list" id="search-list" role="listbox" ref={list}>
          {found.length === 0 && <p className="muted search-none">Nothing matches “{q}”.</p>}
          {found.map((it, i) => {
            const head = it.group !== last ? (last = it.group) : null
            return (
              <div key={it.id}>
                {head && <div className="search-group">{head}</div>}
                <button id={`s-${it.id}`} role="option" aria-selected={i === at} className={i === at ? 'on' : ''}
                  onMouseMove={() => setAt(i)} onClick={() => open(it)}>
                  <span className="search-icon"><Icon name={it.icon} size={17} /></span>
                  <span className="search-text"><b>{it.label}</b>{it.hint && <small>{it.hint}</small>}</span>
                  {i === at && <Icon name="enter" size={15} />}
                </button>
              </div>)
          })}
        </div>
        <div className="search-foot small muted"><span><kbd>↑</kbd><kbd>↓</kbd> move</span><span><kbd>Enter</kbd> open</span><span><kbd>Ctrl</kbd><kbd>K</kbd> or <kbd>/</kbd> search</span></div>
      </div>
    </div>
  )
}
