import { useState } from 'react'
import { DETAILS_MAX } from '../lib/details'
import { Check, Trash2 } from 'lucide-react'
import type { Block } from '../types'
import { useStore } from '../store/AppStore'
import { durationLabel, endMin, overnight, toMin } from '../lib/time'
import { pickerCategories } from '../lib/categories'
import { CategoryPicker } from './CategoryPicker'
import { BottomSheet, cx } from './ui'

const uid = () => `adhoc-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
const inputCls =
  'min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-brand outline-none placeholder:text-slate-500 focus:border-brand dark:border-night-line dark:bg-night-card dark:text-white dark:placeholder:text-slate-400 dark:focus:border-accent'
const label = 'mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400'

/**
 * A fresh block (done or still to do), an hour long, starting where the
 * previous block ends: 11:30 AM–1:00 PM is followed by 1:00–2:00 PM.
 * The previous block is the last one you added (any block on a day you
 * planned yourself); with none, today it's the routine block that ended last.
 * Otherwise: the half hour that just ended (today), or 9–10 AM on other days.
 */
export function newAdhocBlock(nowMinutes: number | null, blocks: Block[] = [], custom = false): Block {
  const mine = custom ? blocks : blocks.filter((b) => b.adhoc)
  const ends = (list: Block[]) => list.map((b) => endMin(b.start, b.end))
  const endedByNow = nowMinutes === null ? [] : ends(blocks).filter((e) => e <= nowMinutes)
  const lastEnd = mine.length ? Math.max(...ends(mine)) : endedByNow.length ? Math.max(...endedByNow) : null
  const shown = pickerCategories()
  const category = shown.some((c) => c.id === 'relax') ? 'relax' : (shown[0]?.id ?? 'relax')
  if (lastEnd !== null && lastEnd < 23 * 60) {
    return { id: uid(), start: hhmm(lastEnd), end: hhmm(Math.min(lastEnd + 60, 23 * 60 + 59)), title: '', details: '', category, adhoc: true }
  }
  const end = nowMinutes === null ? 10 * 60 : Math.max(30, Math.floor(nowMinutes / 15) * 15)
  return { id: uid(), start: hhmm(end - 30), end: hhmm(end), title: '', details: '', category, adhoc: true }
}

/**
 * Quick add: log something unplanned on this day only (a walk, a call, a
 * nap). Counts toward its category's life area; your templates stay as they are.
 */
export function QuickAddSheet({ date, initial, isNew, nowMinutes, future = false, onClose }: { date: string; initial: Block; isNew: boolean; nowMinutes: number | null; future?: boolean; onClose: () => void }) {
  const { data, addDayBlock, removeDayBlock, notify } = useStore()
  const [b, setB] = useState<Block>(initial)
  const prev = data.days[date]?.statuses[initial.id]
  const ended = !future && (nowMinutes === null || toMin(b.end, true) <= nowMinutes || overnight(b.start, b.end))
  const ahead = future || (nowMinutes !== null && toMin(b.start) >= nowMinutes)
  const ask = ended ? 'What did you do?' : ahead ? 'What will you do?' : 'What are you doing?'
  // New blocks follow the times (ended → done) until you flip the switch yourself
  const [manual, setManual] = useState<boolean | null>(isNew ? null : prev === 'completed')
  const done = manual ?? ended
  const [armed, setArmed] = useState(false)
  const set = <K extends keyof Block>(k: K, v: Block[K]) => setB((p) => ({ ...p, [k]: v }))
  const nextMorning = overnight(b.start, b.end) && b.end !== b.start && toMin(b.end) <= 12 * 60
  const timeOk = toMin(b.end, true) > toMin(b.start) || nextMorning
  const ok = b.title.trim().length > 0 && timeOk
  // Moving the start keeps the length, so the end follows (AM → PM included)
  const moveStart = (start: string) =>
    setB((p) => {
      if (!start) return { ...p, start }
      const len = Math.max(15, endMin(p.start, p.end) - toMin(p.start))
      return { ...p, start, end: hhmm(Math.min(toMin(start) + len, 23 * 60 + 59)) }
    })
  // Only your own blocks: routine blocks like a long Office stretch would flag everything
  const dayLog = data.days[date]
  const others = (dayLog?.blocks ?? []).filter((x) => x.id !== b.id && (dayLog?.custom || x.adhoc))
  const overlap = timeOk ? others.find((x) => toMin(x.start) < endMin(b.start, b.end) && toMin(b.start) < endMin(x.start, x.end)) : undefined

  return (
    <BottomSheet open onClose={onClose} title={isNew ? 'Add a block' : 'Edit added block'} sub={ahead ? 'Planned for this day only • Your routine stays as it is' : 'This day only • Your routine stays as it is'}>
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (!ok) return
          addDayBlock(date, { ...b, title: b.title.trim(), details: b.details.trim() }, done ? 'completed' : prev === 'missed' && !done ? 'missed' : undefined)
          notify(isNew ? `${b.title.trim()} added` : 'Saved')
          onClose()
        }}
      >
        <label className="block">
          <span className={label}>{ask}</span>
          <input autoFocus={isNew} value={b.title} maxLength={24} onChange={(e) => set('title', e.target.value)} placeholder="Deep work, Evening walk…" aria-label="Block title" className={inputCls} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={label}>Start</span>
            <input type="time" required value={b.start} onChange={(e) => moveStart(e.target.value)} aria-label="Start" className={inputCls} />
          </label>
          <label className="block">
            <span className={label}>End</span>
            <input type="time" required value={b.end} onChange={(e) => set('end', e.target.value)} aria-label="End" className={inputCls} />
          </label>
        </div>
        {!timeOk ? (
          <p className="-mt-1 text-xs text-miss-ink">End must be after start • or the next morning, by noon</p>
        ) : (
          <p className="-mt-1 text-xs text-slate-600 dark:text-slate-400">
            {nextMorning ? 'Ends next morning • ' : ''}
            {durationLabel(b.start, b.end)}
            {overlap && <span className="text-floor-ink"> • Overlaps {overlap.title}</span>}
          </p>
        )}
        <label className="block">
          <span className={label}>What to do • optional, one per line</span>
          <textarea
            value={b.details}
            maxLength={DETAILS_MAX}
            rows={2}
            onChange={(e) => set('details', e.target.value)}
            placeholder={'Park loop\nNo phone'}
            aria-label="Block note"
            className={`${inputCls} resize-none py-2.5 leading-snug`}
          />
        </label>
        <CategoryPicker value={b.category} onChange={(c) => set('category', c)} />
        {!future && <button
          type="button"
          role="switch"
          aria-checked={done}
          onClick={() => setManual(!done)}
          className="flex min-h-12 items-center gap-3 rounded-2xl border border-slate-200 px-3 text-left dark:border-night-line"
        >
          <span className={cx('flex size-7 items-center justify-center rounded-lg', done ? 'bg-ceiling-solid text-white' : 'bg-slate-100 text-slate-500 dark:bg-night')}>
            <Check size={15} strokeWidth={3} />
          </span>
          <span className="min-w-0 flex-1 text-sm font-semibold text-brand dark:text-white">{done ? 'Done • counts toward its life area' : ahead ? 'Planned • tick it when done' : 'Not done yet • tick it later'}</span>
        </button>}
        <div className="mt-1 flex gap-2">
          {!isNew && (
            <button
              type="button"
              aria-label={armed ? `Confirm delete ${initial.title}` : `Delete ${initial.title}`}
              onClick={() => {
                if (!armed) return setArmed(true)
                removeDayBlock(date, initial.id)
                notify(`${initial.title} removed`)
                onClose()
              }}
              className={cx('flex h-12 items-center justify-center gap-1.5 rounded-2xl px-4 text-sm font-semibold', armed ? 'bg-miss-solid text-white' : 'border-2 border-slate-200 text-miss-ink dark:border-night-line')}
            >
              <Trash2 size={15} /> {armed ? 'Tap to delete' : 'Delete'}
            </button>
          )}
          <button disabled={!ok} className="h-12 flex-1 rounded-2xl bg-brand text-sm font-bold text-white disabled:opacity-40 dark:bg-accent dark:text-brand">
            {isNew ? 'Add block' : 'Save'}
          </button>
        </div>
      </form>
    </BottomSheet>
  )
}
