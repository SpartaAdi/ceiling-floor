import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import type { Block } from '../types'
import { blockMinutes } from '../lib/facets'
import { fmtMin } from '../lib/score'
import { useStore } from '../store/AppStore'
import { BottomSheet, cx } from './ui'

/** Blocks at least this long ask how much you got done. */
export const PARTIAL_FROM = 45

type Ask = (date: string, block: Block) => void
const Ctx = createContext<Ask | null>(null)

/**
 * Mark a block done. Long blocks (45 min+) ask "How much did you get done?"
 * so a 2h-of-3h evening counts as 2h toward its life area.
 */
export function useMarkDone(): Ask {
  const ask = useContext(Ctx)
  const { setBlockStatus } = useStore()
  return useCallback<Ask>((date, block) => (ask ? ask(date, block) : setBlockStatus(date, block.id, 'completed')), [ask, setBlockStatus])
}

export function DoneSheetProvider({ children }: { children: ReactNode }) {
  const { setBlockStatus } = useStore()
  const [open, setOpen] = useState<{ date: string; block: Block } | null>(null)
  const ask = useCallback<Ask>(
    (date, block) => {
      if (blockMinutes(block) < PARTIAL_FROM) setBlockStatus(date, block.id, 'completed')
      else setOpen({ date, block })
    },
    [setBlockStatus],
  )
  const value = useMemo(() => ask, [ask])
  return (
    <Ctx.Provider value={value}>
      {children}
      {open && <AmountSheet key={open.block.id} date={open.date} block={open.block} onClose={() => setOpen(null)} />}
    </Ctx.Provider>
  )
}

/** Steps of 30 min below the full length (at most five), e.g. 3h → 2h 30m, 2h, 1h 30m, 1h, 30m. */
export const amountChoices = (full: number) => {
  const out: number[] = []
  for (let m = Math.floor((full - 1) / 30) * 30; m >= 15 && out.length < 5; m -= 30) out.push(m)
  if (!out.length && full > 15) out.push(Math.round(full / 2 / 5) * 5)
  return out
}

function AmountSheet({ date, block, onClose }: { date: string; block: Block; onClose: () => void }) {
  const { data, setBlockStatus, notify } = useStore()
  const full = blockMinutes(block)
  const current = data.days[date]?.minutes?.[block.id]
  const [other, setOther] = useState(false)
  const [typed, setTyped] = useState(String(current ?? ''))
  const save = (mins: number) => {
    const m = Math.max(0, Math.min(full, Math.round(mins)))
    if (m === 0) setBlockStatus(date, block.id, 'missed')
    else setBlockStatus(date, block.id, 'completed', m >= full ? undefined : m)
    notify(m === 0 ? `${block.title} • missed` : m >= full ? `${block.title} • done` : `${block.title} • ${fmtMin(m)} of ${fmtMin(full)}`)
    onClose()
  }
  const typedMins = Number(typed)
  return (
    <BottomSheet open onClose={onClose} title="How much did you get done?" sub={`${block.title} • planned ${fmtMin(full)}`}>
      <div className="flex flex-col gap-3">
        <button
          onClick={() => save(full)}
          className="flex h-12 items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-white hover:bg-brand-2 dark:bg-accent dark:text-brand"
        >
          <Check size={16} strokeWidth={2.5} /> All of it • {fmtMin(full)}
        </button>
        <div role="group" aria-label="Part of it" className="grid grid-cols-3 gap-2">
          {amountChoices(full).map((m) => (
            <button
              key={m}
              onClick={() => save(m)}
              className={cx(
                'h-11 rounded-xl border text-sm font-medium tabular-nums',
                current === m
                  ? 'border-brand bg-brand/5 text-brand dark:border-accent dark:bg-accent/10 dark:text-accent'
                  : 'border-slate-200 bg-white text-ink hover:border-slate-400 dark:border-night-line dark:bg-night-card dark:text-slate-100',
              )}
            >
              {fmtMin(m)}
            </button>
          ))}
          <button
            onClick={() => setOther(true)}
            aria-expanded={other}
            className="h-11 rounded-xl border border-slate-200 bg-white text-sm font-medium text-ink hover:border-slate-400 dark:border-night-line dark:bg-night-card dark:text-slate-100"
          >
            Other
          </button>
        </div>
        {other && (
          <form
            className="flex items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (typedMins > 0) save(typedMins)
            }}
          >
            <label className="block flex-1">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">Minutes done</span>
              <input
                autoFocus
                inputMode="numeric"
                value={typed}
                onChange={(e) => setTyped(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder={`Up to ${full}`}
                aria-label="Minutes done"
                className="h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-ink outline-none placeholder:text-slate-500 focus:border-brand dark:border-night-line dark:bg-night-card dark:text-white dark:placeholder:text-slate-400 dark:focus:border-accent"
              />
            </label>
            <button disabled={!(typedMins > 0)} className="h-11 rounded-xl bg-brand px-4 text-sm font-semibold text-white disabled:opacity-40 dark:bg-accent dark:text-brand">
              Save time
            </button>
          </form>
        )}
        <p className="text-xs text-slate-600 dark:text-slate-400">The time you did is what counts toward its life area and your day score.</p>
      </div>
    </BottomSheet>
  )
}
