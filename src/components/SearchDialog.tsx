import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, ClipboardCheck, CornerDownLeft, ListTodo, Search, StickyNote, Target, UtensilsCrossed, X } from 'lucide-react'
import { useStore } from '../store/AppStore'
import { searchAll, type SearchHit } from '../lib/search'
import { TABS } from './Sidebar'
import { Kbd, cx } from './ui'

const GROUP_ICON = { Days: CalendarDays, Notes: StickyNote, Goals: Target, Routine: ListTodo, Foods: UtensilsCrossed } as const

/** ⌘K / Ctrl+K anywhere (or the search button): screens, days, notes, goals, routine, foods. */
export function SearchDialog({ open, today, onClose, onPick }: { open: boolean; today: string; onClose: () => void; onPick: (h: SearchHit) => void }) {
  const { data } = useStore()
  const [q, setQ] = useState('')
  const [active, setActive] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const hits = useMemo(() => searchAll(data, q, today), [data, q, today])

  useEffect(() => {
    if (!open) return
    setQ('')
    setActive(0)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const t = window.setTimeout(() => inputRef.current?.focus(), 30)
    return () => {
      document.body.style.overflow = prev
      window.clearTimeout(t)
    }
  }, [open])
  useEffect(() => setActive(0), [q])

  if (!open) return null
  const pick = (h?: SearchHit) => {
    if (!h) return
    onClose()
    onPick(h)
  }
  const groups = [...new Set(hits.map((h) => h.group))]

  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-brand/40 px-3 pt-[calc(env(safe-area-inset-top)+12px)] backdrop-blur-sm md:pt-[12vh]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        onClick={(e) => e.stopPropagation()}
        className="animate-fade flex max-h-[min(640px,80dvh)] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-night-line dark:bg-night-card"
      >
        <div className="flex items-center gap-2 border-b border-slate-200 px-3 dark:border-night-line">
          <Search size={18} className="shrink-0 text-slate-500" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') onClose()
              else if (e.key === 'ArrowDown') {
                e.preventDefault()
                setActive((a) => Math.min(a + 1, hits.length - 1))
              } else if (e.key === 'ArrowUp') {
                e.preventDefault()
                setActive((a) => Math.max(a - 1, 0))
              } else if (e.key === 'Enter') pick(hits[active])
            }}
            role="combobox"
            aria-expanded
            aria-controls="search-results"
            aria-activedescendant={hits[active] ? `sr-${hits[active].id}` : undefined}
            aria-label="Search everything"
            placeholder="Days, notes, goals, foods… try “yesterday” or “gym”"
            className="h-14 min-w-0 flex-1 bg-transparent text-[16px] text-brand outline-none placeholder:text-slate-500 dark:text-white dark:placeholder:text-slate-400"
          />
          <button onClick={onClose} aria-label="Close search" className="flex size-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-night">
            <X size={18} />
          </button>
        </div>
        <div id="search-results" role="listbox" aria-label="Results" className="min-h-0 flex-1 overflow-y-auto p-2">
          {hits.length === 0 && <p className="px-3 py-8 text-center text-sm text-slate-600 dark:text-slate-400">Nothing found for “{q}” • Try a date like “12 nov”, a weekday, or a food</p>}
          {groups.map((g) => (
            <div key={g} className="mb-1">
              <p className="px-3 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">{g}</p>
              {hits
                .filter((h) => h.group === g)
                .map((h) => {
                  const i = hits.indexOf(h)
                  const Icon = h.group === 'Go to' ? (TABS.find((t) => h.action.kind === 'tab' && t.id === h.action.tab)?.Icon ?? ClipboardCheck) : GROUP_ICON[h.group]
                  return (
                    <button
                      key={h.id}
                      id={`sr-${h.id}`}
                      role="option"
                      aria-selected={i === active}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => pick(h)}
                      className={cx('flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left', i === active ? 'bg-brand/5 dark:bg-accent/10' : '')}
                    >
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-night dark:text-slate-300">
                        <Icon size={15} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-brand dark:text-white">{h.title}</span>
                        <span className="block truncate text-xs text-slate-600 dark:text-slate-400">{h.sub}</span>
                      </span>
                      {i === active && <CornerDownLeft size={14} className="hidden shrink-0 text-slate-500 md:block" />}
                    </button>
                  )
                })}
            </div>
          ))}
        </div>
        <div className="hidden items-center gap-3 border-t border-slate-200 px-4 py-2 text-[11px] text-slate-600 md:flex dark:border-night-line dark:text-slate-400">
          <span><Kbd>↑</Kbd> <Kbd>↓</Kbd> move</span>
          <span><Kbd>Enter</Kbd> open</span>
          <span><Kbd>Esc</Kbd> close</span>
          <span className="ml-auto"><Kbd>⌘</Kbd> <Kbd>K</Kbd> anywhere</span>
        </div>
      </div>
    </div>
  )
}
