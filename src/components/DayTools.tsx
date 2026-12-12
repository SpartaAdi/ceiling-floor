import { useState } from 'react'
import { ChevronDown, Copy, Eraser, Plus, RotateCcw } from 'lucide-react'
import { useStore } from '../store/AppStore'
import { addDays, fmt12, fmtLong, toKey, weekDays, weekStartOf } from '../lib/time'
import { blocksOfDay } from '../lib/dayLogic'
import { BottomSheet, cx } from './ui'

/**
 * Edit day: make this day your own. Add blocks, copy another day's plan,
 * clear them all and start from scratch, or go back to your routine. Never
 * touches your templates.
 */
export function DayTools({ date, count, custom, onClose, onAdd, onChanged }: { date: string; count: number; custom: boolean; onClose: () => void; onAdd: () => void; onChanged: (label: string) => void }) {
  const { data, clearDayBlocks, resetDayToRoutine, copyDayBlocks, notify } = useStore()
  const [armed, setArmed] = useState<'clear' | 'reset' | string | null>(null)
  const [copying, setCopying] = useState(false)
  const today = toKey(new Date())
  const ticked = Object.keys(data.days[date]?.statuses ?? {}).length
  // The 7 days before this one, then the rest of its week (days you've planned ahead)
  const later = weekDays(weekStartOf(date)).filter((k) => k > date && data.days[k]?.custom)
  const sources = [...Array.from({ length: 7 }, (_, i) => addDays(date, -(i + 1))), ...later]
    .map((k) => ({ key: k, blocks: blocksOfDay(data, k), own: !!data.days[k]?.custom, off: !!data.days[k]?.off }))
    .filter((x) => x.blocks.length)
  const name = (k: string) => (k === today ? 'Today' : k === addDays(today, -1) ? 'Yesterday' : k === addDays(today, 1) ? 'Tomorrow' : fmtLong(k))
  const row = 'flex min-h-16 w-full items-center gap-3 rounded-2xl border px-3 py-2 text-left transition-colors'
  return (
    <BottomSheet open onClose={onClose} title="Edit day" sub={`${fmtLong(date)} • This day only • Your routine stays as it is`}>
      <div className="flex flex-col gap-2">
        <button onClick={onAdd} className={cx(row, 'border-slate-200 bg-white hover:border-brand dark:border-night-line dark:bg-night-card dark:hover:border-accent')}>
          <span className="flex size-10 items-center justify-center rounded-xl bg-accent text-brand">
            <Plus size={18} strokeWidth={2.6} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-brand dark:text-white">Add a block</span>
            <span className="block text-xs text-slate-600 dark:text-slate-400">Any time, any category • counts toward its life area</span>
          </span>
        </button>
        <button
          onClick={() => setCopying(!copying)}
          aria-expanded={copying}
          className={cx(row, 'border-slate-200 bg-white hover:border-brand dark:border-night-line dark:bg-night-card dark:hover:border-accent')}
        >
          <span className="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-brand dark:bg-night dark:text-white">
            <Copy size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-brand dark:text-white">Copy another day</span>
            <span className="block text-xs text-slate-600 dark:text-slate-400">Use yesterday's or any recent day's blocks as this day's plan</span>
          </span>
          <ChevronDown size={16} className={cx('shrink-0 text-slate-500 transition-transform', copying && 'rotate-180')} aria-hidden />
        </button>
        {copying && (
          <ul aria-label="Copy from" className="-mt-1 flex flex-col divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white dark:divide-night-line dark:border-night-line dark:bg-night-card">
            {sources.length === 0 && <li className="px-3 py-3 text-xs text-slate-600 dark:text-slate-400">No recent days with blocks</li>}
            {sources.map((x) => {
              const sure = armed === x.key
              const first = x.blocks[0]
              const last = x.blocks[x.blocks.length - 1]
              return (
                <li key={x.key}>
                  <button
                    onClick={() => {
                      if (ticked && !sure) return setArmed(x.key)
                      onChanged(`Copied ${name(x.key)}`)
                      copyDayBlocks(x.key, date)
                      notify(`${name(x.key)}'s ${x.blocks.length} blocks copied • All still to do`)
                      onClose()
                    }}
                    aria-label={sure ? `Confirm copy ${fmtLong(x.key)}` : `Copy ${fmtLong(x.key)}`}
                    className={cx('flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left', sure ? 'bg-floor/10' : 'hover:bg-slate-50 dark:hover:bg-night')}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-ink dark:text-white">{sure ? `Tap again • replaces this day's ${count} blocks and ${ticked} ticks` : name(x.key)}</span>
                      <span className="block truncate text-xs text-slate-600 dark:text-slate-400">
                        {x.blocks.length} blocks • {fmt12(first.start)}–{fmt12(last.end, true)} • {x.own ? 'Own plan' : 'Routine'}
                        {x.off ? " • Didn't count" : ''}
                      </span>
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <button
          disabled={count === 0}
          onClick={() => {
            if (armed !== 'clear') return setArmed('clear')
            onChanged('All blocks cleared')
            clearDayBlocks(date)
            notify('All blocks cleared • Add your own')
            onClose()
          }}
          aria-label={armed === 'clear' ? 'Confirm clear all blocks' : 'Clear all blocks'}
          className={cx(row, 'disabled:opacity-40', armed === 'clear' ? 'border-miss-solid bg-miss/10' : 'border-slate-200 bg-white dark:border-night-line dark:bg-night-card')}
        >
          <span className="flex size-10 items-center justify-center rounded-xl bg-miss/10 text-miss-ink">
            <Eraser size={18} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-miss-ink">{armed === 'clear' ? `Tap again to delete all ${count} blocks` : 'Clear all blocks'}</span>
            <span className="block text-xs text-slate-600 dark:text-slate-400">Start this day from scratch • Undo right after</span>
          </span>
        </button>
        {custom && (
          <button
            onClick={() => {
              if (armed !== 'reset') return setArmed('reset')
              onChanged('Back to your routine')
              resetDayToRoutine(date)
              notify('Back to your routine for this day')
              onClose()
            }}
            aria-label={armed === 'reset' ? 'Confirm back to routine' : 'Back to routine'}
            className={cx(row, armed === 'reset' ? 'border-floor bg-floor/10' : 'border-slate-200 bg-white dark:border-night-line dark:bg-night-card')}
          >
            <span className="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-brand dark:bg-night dark:text-white">
              <RotateCcw size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-brand dark:text-white">{armed === 'reset' ? 'Tap again • your changes for this day go' : 'Back to routine'}</span>
              <span className="block text-xs text-slate-600 dark:text-slate-400">Drop this day's edits and use your routine blocks</span>
            </span>
          </button>
        )}
        <p className="mt-1 px-1 text-xs text-slate-600 dark:text-slate-400">Tip • tap any block on the timeline to delay, bring forward, extend, edit or delete it</p>
      </div>
    </BottomSheet>
  )
}
