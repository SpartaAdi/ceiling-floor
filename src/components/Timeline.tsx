import { useEffect, useRef, type ReactNode } from 'react'
import { Check, X } from 'lucide-react'
import type { Block, BlockStatus, DayLog } from '../types'
import { CATEGORY_META } from '../data/defaults'
import { durationLabel, endMin, nowMin, overnight, toMin } from '../lib/time'
import { effectiveStatus } from '../lib/stats'
import { useStore } from '../store/AppStore'
import { HabitPill } from './HabitStrips'
import { Time12, cx } from './ui'

function TickButton({ kind, active, onClick, label, disabled }: { kind: 'done' | 'miss'; active: boolean; onClick: () => void; label: string; disabled?: boolean }) {
  const done = kind === 'done'
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      disabled={disabled}
      title={disabled ? 'Tick blocks on the day' : done ? 'Done' : 'Missed'}
      className={cx(
        'flex size-10 shrink-0 items-center justify-center rounded-xl border-2 transition-all active:scale-90 disabled:pointer-events-none disabled:opacity-30',
        done
          ? active
            ? 'animate-pop border-ceiling-solid bg-ceiling-solid text-white shadow-md shadow-ceiling/30'
            : 'border-transparent bg-ceiling/[0.08] text-ceiling-ink/75 hover:bg-ceiling/15 hover:text-ceiling-ink dark:bg-ceiling/10'
          : active
            ? 'animate-pop border-miss-solid bg-miss-solid text-white shadow-md shadow-miss/30'
            : 'border-transparent bg-miss/[0.07] text-miss-ink/70 hover:bg-miss/15 hover:text-miss-ink dark:bg-miss/10',
      )}
    >
      {done ? <Check size={18} strokeWidth={3} /> : <X size={18} strokeWidth={3} />}
    </button>
  )
}

function BlockRow({
  block,
  status,
  isNow,
  progress,
  isPast,
  onSet,
  extra,
  readOnly,
}: {
  readOnly?: boolean
  block: Block
  status?: BlockStatus
  isNow: boolean
  progress: number
  isPast: boolean
  onSet: (s: BlockStatus) => void
  extra?: ReactNode
}) {
  const cat = CATEGORY_META[block.category] ?? CATEGORY_META.work
  return (
    <li data-now={isNow || undefined} className="scroll-mt-24">
      <div
        className={cx(
          'relative flex min-h-[68px] items-center gap-2 overflow-hidden rounded-2xl border bg-white px-3 py-2.5 transition-colors sm:gap-3 sm:px-4 dark:bg-night-card',
          isNow
            ? 'border-brand ring-4 ring-brand/10 dark:border-accent dark:ring-accent/15'
            : status === 'missed'
              ? 'border-miss/25'
              : 'border-slate-200/80 dark:border-night-line',
          isPast && !status && !isNow && 'opacity-70',
        )}
      >
        <div className="w-[62px] shrink-0 font-mono sm:w-[76px]">
          <Time12 hhmm={block.start} className="block text-[13px] font-semibold text-brand sm:text-sm dark:text-white" />
          <Time12 hhmm={block.end} end className="block text-xs text-slate-600 dark:text-slate-400" />
          {overnight(block.start, block.end) && <span className="sr-only">next morning</span>}
        </div>
        <span className={cx('h-10 w-1 shrink-0 rounded-full', cat.dot)} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3
              className={cx(
                'truncate text-[15px] font-semibold',
                status === 'missed' ? 'text-slate-600 dark:text-slate-400 line-through decoration-miss/60' : 'text-brand dark:text-white',
              )}
            >
              {block.title}
            </h3>
            {isNow && (
              <span className="shrink-0 rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold tracking-wider text-accent dark:bg-accent dark:text-brand">
                NOW
              </span>
            )}
          </div>
          <p className="truncate text-xs text-slate-600 dark:text-slate-400">{block.details}</p>
        </div>
        <div className="hidden shrink-0 flex-col items-end gap-0.5 sm:flex">
          <span className="rounded-lg bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-night dark:text-slate-400">
            {cat.label}
          </span>
          <span className="text-[11px] tabular-nums text-slate-600 dark:text-slate-400">{durationLabel(block.start, block.end)}</span>
        </div>
        <div className="flex shrink-0 gap-1.5">
          <TickButton kind="done" disabled={readOnly} active={status === 'completed'} onClick={() => onSet('completed')} label={`${block.title} done`} />
          <TickButton kind="miss" disabled={readOnly} active={status === 'missed'} onClick={() => onSet('missed')} label={`${block.title} missed`} />
        </div>
        {isNow && (
          <span className="absolute inset-x-0 bottom-0 h-1 bg-brand/10 dark:bg-accent/10" aria-hidden>
            <span className="block h-full bg-brand dark:bg-accent" style={{ width: `${progress}%` }} />
          </span>
        )}
      </div>
      {extra}
    </li>
  )
}

/**
 * Block list for a day. When `live` (today), the block matching the current
 * time gets a NOW badge + progress bar and is scrolled into view on open.
 */
export function Timeline({ date, day, blocks, now, live, readOnly }: { date: string; day?: DayLog; blocks: Block[]; now?: Date; live?: boolean; readOnly?: boolean }) {
  const { data, setBlockStatus, clearBlockStatus, toggleHabit } = useStore()
  const listRef = useRef<HTMLOListElement>(null)
  const m = now ? nowMin(now) : -1
  const current = live ? blocks.find((b) => m >= toMin(b.start) && m < endMin(b.start, b.end)) : undefined

  useEffect(() => {
    // Phones show the Now card at the top already — don't yank the page past Welcome/mode
    if (!live || !window.matchMedia?.('(min-width: 1024px)').matches) return
    const t = window.setTimeout(() => {
      listRef.current?.querySelector('[data-now]')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 250)
    return () => window.clearTimeout(t)
  }, [live, date])

  const partOf = (b: Block) => {
    const h = toMin(b.start) / 60
    return h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night'
  }
  const parts = new Map<string, { total: number; done: number }>()
  for (const b of blocks) {
    const p = parts.get(partOf(b)) ?? { total: 0, done: 0 }
    p.total++
    if (day && effectiveStatus(day, b.id) === 'completed') p.done++
    parts.set(partOf(b), p)
  }

  const eveningOpen = data.habits.filter((h) => h.kind === 'daily' && h.evening && !day?.habits[h.id])

  return (
    <ol ref={listRef} aria-label="Timeline" className="flex flex-col gap-2">
      {blocks.map((b, i) => {
        const part = partOf(b)
        const header = (i === 0 || partOf(blocks[i - 1]) !== part) && blocks.length > 4 && (
          <li key={`h-${part}`} className="flex items-baseline justify-between px-1 pb-0.5 pt-2 first:pt-0" aria-label={`${part} • ${parts.get(part)!.done} of ${parts.get(part)!.total} done`}>
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">{part}</span>
            <span className="text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
              {parts.get(part)!.done}/{parts.get(part)!.total} done
            </span>
          </li>
        )
        const status = day ? effectiveStatus(day, b.id) : undefined
        const isNow = b.id === current?.id
        const start = toMin(b.start)
        const end = endMin(b.start, b.end)
        const showCare = live && b.category === 'care' && m >= start && eveningOpen.length > 0
        return [
          header,
          <BlockRow
            key={b.id}
            block={b}
            readOnly={readOnly}
            status={status}
            isNow={isNow}
            progress={isNow ? Math.round(((m - start) / (end - start)) * 100) : 0}
            isPast={live ? end <= m : false}
            onSet={(s) => {
              // Re-clicking the active state clears it only on days without a mode
              if (status === s && !day?.mode && day?.statuses[b.id]) clearBlockStatus(date, b.id)
              else if (status !== s) setBlockStatus(date, b.id, s)
            }}
            extra={
              showCare && (
                <div role="group" aria-label="Still open habits" className="mx-4 flex flex-wrap items-center gap-2 rounded-b-2xl border border-t-0 border-slate-200/80 bg-slate-50 px-3 py-2 dark:border-night-line dark:bg-night">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-floor-ink">Still open</span>
                  {eveningOpen.map((h) => (
                    <HabitPill key={h.id} label={h.label} done={false} nudge compact onToggle={() => toggleHabit(date, h.id)} />
                  ))}
                </div>
              )
            }
          />,
        ]
      })}
    </ol>
  )
}
