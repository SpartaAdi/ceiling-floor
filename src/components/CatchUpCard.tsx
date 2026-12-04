import { useState } from 'react'
import { Check, ChevronDown, EyeOff, History, X } from 'lucide-react'
import type { Block, DayLog } from '../types'
import { endMin, nowMin } from '../lib/time'
import { useStore } from '../store/AppStore'
import { Time12 } from './ui'
import { useMarkDone } from './DoneSheet'

/** Most recent blocks shown first; the rest one tap away (the timeline below has them all too). */
const PREVIEW = 3

const dismissKey = (date: string) => `cfm:catchup-dismissed:${date}`

const readDismissed = (date: string) => {
  try {
    return sessionStorage.getItem(dismissKey(date)) === '1'
  } catch {
    return false
  }
}

/** "Earlier Today" — past, unlogged blocks with 1-tap ✓ / ✕. Only while no Day Mode is set. */
export function CatchUpCard({ date, day, blocks, now }: { date: string; day?: DayLog; blocks: Block[]; now: Date }) {
  const { setBlockStatus } = useStore()
  const markDone = useMarkDone()
  const [dismissed, setDismissed] = useState(() => readDismissed(date))
  const [showAll, setShowAll] = useState(false)
  if (dismissed || day?.confirmed) return null

  const m = nowMin(now)
  const pending = blocks.filter((b) => endMin(b.start, b.end) <= m && !day?.statuses[b.id])
  if (!pending.length) return null

  const dismiss = () => {
    try {
      sessionStorage.setItem(dismissKey(date), '1')
    } catch {
      /* ignore */
    }
    setDismissed(true)
  }

  return (
    <section aria-label="Earlier today" className="animate-fade rounded-2xl border border-slate-200 bg-white p-3 dark:border-night-line dark:bg-night-card">
      <div className="mb-2 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2">
          <History size={16} className="text-slate-500" />
          <div>
            <h2 className="text-sm font-semibold text-ink dark:text-white">Earlier today</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">{pending.length} unlogged • Mark each, or all at once</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => pending.forEach((b) => setBlockStatus(date, b.id, 'completed'))}
            aria-label="Mark all done"
            title="Mark every block above as done"
            className="inline-flex h-11 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-ceiling-ink hover:border-ceiling dark:border-night-line dark:bg-night-card"
          >
            <Check size={14} strokeWidth={3} /> All done
          </button>
          <button
            onClick={() => pending.forEach((b) => setBlockStatus(date, b.id, 'missed'))}
            aria-label="Mark all missed"
            title="Mark every block above as missed"
            className="inline-flex h-11 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-miss-ink hover:border-miss dark:border-night-line dark:bg-night-card"
          >
            <X size={14} strokeWidth={3} /> All missed
          </button>
          <button
            onClick={dismiss}
            aria-label="Hide for now"
            title="Hide this card • Blocks stay unlogged • Log them on the timeline"
            className="inline-flex h-11 items-center gap-1 rounded-xl px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-ink dark:text-slate-400 dark:hover:bg-night dark:hover:text-white"
          >
            <EyeOff size={14} /> Hide
          </button>
        </div>
      </div>
      <ul className="flex flex-col gap-1">
        {(showAll ? pending : pending.slice(-PREVIEW)).map((b) => (
          <li key={b.id} className="flex items-center gap-2 rounded-xl bg-slate-50 px-2.5 py-1 dark:bg-night">
            <Time12 hhmm={b.start} className="w-[68px] font-mono text-xs text-slate-600 dark:text-slate-400" />
            <span className="min-w-0 flex-1 truncate text-sm font-medium text-ink dark:text-white">{b.title}</span>
            <button
              onClick={() => markDone(date, b)}
              aria-label={`${b.title} done`}
              className="flex size-11 items-center justify-center rounded-full text-ceiling-ink hover:bg-ceiling/10"
            >
              <Check size={20} strokeWidth={3} />
            </button>
            <button
              onClick={() => setBlockStatus(date, b.id, 'missed')}
              aria-label={`${b.title} missed`}
              className="flex size-11 items-center justify-center rounded-full text-miss-ink hover:bg-miss/10"
            >
              <X size={20} strokeWidth={3} />
            </button>
          </li>
        ))}
      </ul>
      {pending.length > PREVIEW && (
        <button
          onClick={() => setShowAll((v) => !v)}
          aria-expanded={showAll}
          className="mt-1.5 inline-flex h-11 w-full items-center justify-center gap-1 rounded-xl text-xs font-semibold text-brand hover:bg-white dark:text-accent dark:hover:bg-night-card"
        >
          <ChevronDown size={14} className={showAll ? 'rotate-180 transition-transform' : 'transition-transform'} />
          {showAll ? 'Show fewer' : `Show all ${pending.length}`}
        </button>
      )}
    </section>
  )
}
