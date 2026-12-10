import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, ChevronDown, Pencil, Plus, X } from 'lucide-react'
import type { Block, BlockStatus, DayLog } from '../types'
import { categoryMeta } from '../lib/categories'
import { durationLabel, endMin, nowMin, overnight, toMin } from '../lib/time'
import { effectiveStatus } from '../lib/stats'
import { fmtMin } from '../lib/score'
import { useMarkDone } from './DoneSheet'
import { useStore } from '../store/AppStore'
import { HabitPill } from './HabitStrips'
import { Time12, cx } from './ui'
import { QuickAddSheet, newAdhocBlock } from './QuickAddBlock'
import { essentialsOf, habitState } from '../lib/habits'
import { BlockSheet } from './BlockSheet'
import { DayTools } from './DayTools'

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
        'flex size-11 shrink-0 items-center justify-center rounded-xl border transition-colors active:scale-95 disabled:pointer-events-none disabled:opacity-30',
        done
          ? active
            ? 'animate-pop border-ceiling-solid bg-ceiling-solid text-white'
            : 'border-slate-200 bg-white text-slate-500 hover:border-ceiling hover:text-ceiling-ink dark:border-night-line dark:bg-night-card dark:text-slate-400'
          : active
            ? 'animate-pop border-miss-solid bg-miss-solid text-white'
            : 'border-slate-200 bg-white text-slate-500 hover:border-miss hover:text-miss-ink dark:border-night-line dark:bg-night-card dark:text-slate-400',
      )}
    >
      {done ? <Check size={18} strokeWidth={2.5} /> : <X size={18} strokeWidth={2.5} />}
    </button>
  )
}

const SWIPE_AT = 72

/** Horizontal swipe on touch screens: right = done, left = missed. Vertical scrolling is untouched. */
function useSwipe(onSwipe?: (dir: 'left' | 'right') => void) {
  const [dx, setDx] = useState(0)
  const start = useRef<{ x: number; y: number; id: number; horizontal?: boolean } | null>(null)
  const armedRef = useRef(false)
  /** True right after a swipe, so the tap that ends it doesn't also open the block */
  const swiped = useRef(false)
  const reset = () => {
    start.current = null
    armedRef.current = false
    setDx(0)
  }
  const handlers = onSwipe
    ? {
        onPointerDown: (e: React.PointerEvent) => {
          if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('button:not([data-row-tap])')) return
          start.current = { x: e.clientX, y: e.clientY, id: e.pointerId }
        },
        onPointerMove: (e: React.PointerEvent) => {
          const s0 = start.current
          if (!s0 || s0.id !== e.pointerId) return
          const x = e.clientX - s0.x
          const y = e.clientY - s0.y
          if (s0.horizontal === undefined) {
            if (Math.abs(x) < 10 && Math.abs(y) < 10) return
            s0.horizontal = Math.abs(x) > Math.abs(y) * 1.4
            if (!s0.horizontal) return reset()
            swiped.current = true
          }
          const v = Math.max(-140, Math.min(140, x))
          const armed = Math.abs(v) >= SWIPE_AT
          if (armed !== armedRef.current) {
            armedRef.current = armed
            if (armed) navigator.vibrate?.(8)
          }
          setDx(v)
        },
        onPointerUp: () => {
          const v = dx
          const armed = armedRef.current
          reset()
          if (armed) onSwipe(v > 0 ? 'right' : 'left')
        },
        onPointerCancel: reset,
      }
    : {}
  const consumeSwipe = () => {
    const was = swiped.current
    swiped.current = false
    return was
  }
  return { dx, armed: Math.abs(dx) >= SWIPE_AT, handlers, consumeSwipe }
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
  onAdjust,
  partial,
}: {
  /** Minutes done when only part of the block was done */
  partial?: number
  readOnly?: boolean
  /** Tap the block → move, extend, edit or delete it for this day */
  onAdjust?: () => void
  block: Block
  status?: BlockStatus
  isNow: boolean
  progress: number
  isPast: boolean
  onSet: (s: BlockStatus) => void
  extra?: ReactNode
}) {
  const cat = categoryMeta(block.category)
  const swipe = useSwipe(readOnly ? undefined : (dir) => onSet(dir === 'right' ? 'completed' : 'missed'))
  return (
    <li data-now={isNow || undefined} className="relative scroll-mt-24">
      {/* Revealed while swiping: right = done, left = missed */}
      {swipe.dx !== 0 && (
        <div aria-hidden className={cx('absolute inset-0 flex items-center rounded-2xl px-5 text-white', swipe.dx > 0 ? 'justify-start bg-ceiling-solid' : 'justify-end bg-miss-solid')}>
          {swipe.dx > 0 ? <Check size={22} strokeWidth={3} className={cx('transition-transform', swipe.armed && 'scale-125')} /> : <X size={22} strokeWidth={3} className={cx('transition-transform', swipe.armed && 'scale-125')} />}
        </div>
      )}
      <div
        {...swipe.handlers}
        style={swipe.dx ? { translate: `${swipe.dx}px 0` } : undefined}
        className={cx(
          'relative flex min-h-[68px] touch-pan-y items-center gap-2 overflow-hidden rounded-2xl border bg-white px-3 py-2.5 sm:gap-3 sm:px-4 dark:bg-night-card',
          swipe.dx === 0 && 'transition-[colors,translate] duration-200',
          isNow
            ? 'border-brand ring-1 ring-brand dark:border-accent dark:ring-accent'
            : 'border-slate-200 dark:border-night-line',
          isPast && !status && !isNow && 'opacity-70',
        )}
      >
        {onAdjust && (
          <button
            type="button"
            data-row-tap
            aria-label={`Adjust ${block.title}`}
            onClick={() => !swipe.consumeSwipe() && onAdjust()}
            className="absolute inset-0 z-[1] rounded-2xl focus-visible:outline-2 focus-visible:outline-brand"
          />
        )}
        <div className="w-[62px] shrink-0 font-mono sm:w-[76px]">
          <Time12 hhmm={block.start} className="block text-[13px] font-medium text-ink sm:text-sm dark:text-white" />
          <Time12 hhmm={block.end} end className="block text-xs text-slate-600 dark:text-slate-400" />
          {overnight(block.start, block.end) && <span className="sr-only">next morning</span>}
        </div>
        <span className="h-10 w-1 shrink-0 rounded-full" style={{ background: cat.color }} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3
              className={cx(
                'truncate text-[15px] font-medium',
                status === 'missed' ? 'text-slate-600 dark:text-slate-400 line-through decoration-miss/60' : 'text-ink dark:text-white',
              )}
            >
              {block.title}
            </h3>
            {isNow && (
              <span className="shrink-0 rounded-md bg-brand px-1.5 py-0.5 text-[11px] font-medium text-white dark:bg-accent dark:text-brand">
                Now
              </span>
            )}
            {block.adhoc && (
              <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] font-bold text-slate-600 dark:bg-night dark:text-slate-300">Added</span>
            )}
          </div>
          <p className="truncate text-xs text-slate-600 dark:text-slate-400">
            {partial !== undefined ? `${fmtMin(partial)} of ${durationLabel(block.start, block.end)} done${block.details ? ' • ' : ''}` : ''}
            {block.details}
          </p>
        </div>
        <div className="hidden shrink-0 flex-col items-end gap-0.5 sm:flex">
          <span className="rounded-lg bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-night dark:text-slate-400">
            {cat.label}
          </span>
          <span className="text-xs tabular-nums text-slate-600 dark:text-slate-400">{durationLabel(block.start, block.end)}</span>
        </div>
        <div className="relative z-[2] flex shrink-0 gap-1.5">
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
  const markDone = useMarkDone()
  const listRef = useRef<HTMLOListElement>(null)
  const m = now ? nowMin(now) : -1
  const current = live && !day?.off ? blocks.find((b) => m >= toMin(b.start) && m < endMin(b.start, b.end)) : undefined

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

  // Parts of the day already fully logged (and over) start folded into one line
  const logged = (part: string) => {
    const list = blocks.filter((b) => partOf(b) === part)
    return list.length > 0 && list.every((b) => day?.statuses[b.id]) && (!live || list.every((b) => endMin(b.start, b.end) <= m))
  }
  const [folded, setFolded] = useState<Set<string>>(() => new Set(blocks.length > 4 ? [...parts.keys()].filter(logged) : []))
  const toggleFold = (part: string) =>
    setFolded((f) => {
      const n = new Set(f)
      if (n.has(part)) n.delete(part)
      else n.add(part)
      return n
    })

  const [adding, setAdding] = useState<Block | null>(null)
  const [adjusting, setAdjusting] = useState<Block | null>(null)
  const [tools, setTools] = useState(false)
  const [undo, setUndo] = useState<{ blocks: Block[]; label: string } | null>(null)
  const { setDayBlocks } = useStore()
  const custom = !!day?.custom
  const nowMinutes = live && now ? nowMin(now) : null

  const eveningOpen = essentialsOf(data).filter((h) => h.evening && !day?.habits[h.id] && habitState(data, h, date) === 'due')

  return (
    <>
    <div className="mb-2 flex flex-wrap items-center gap-2 px-1">
      {custom ? (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-ink dark:text-slate-200">
          <Pencil size={11} /> Your plan for this day
        </span>
      ) : (
        <span className="text-xs text-slate-600 dark:text-slate-400">Tap a block to move, extend or edit it</span>
      )}
      <button
        onClick={() => setTools(true)}
        className="ml-auto inline-flex min-h-11 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-ink hover:border-slate-400 dark:border-night-line dark:bg-night-card dark:text-white"
      >
        <Pencil size={12} /> Edit day
      </button>
    </div>
    {undo && (
      <div role="status" className="mb-2 flex items-center gap-2 rounded-xl bg-slate-900 px-3 py-2 text-sm text-white dark:bg-slate-100 dark:text-slate-900">
        <span className="min-w-0 flex-1 truncate font-semibold">{undo.label}</span>
        <button
          onClick={() => {
            setDayBlocks(date, undo.blocks)
            setUndo(null)
          }}
          className="min-h-9 rounded-lg px-3 text-sm font-semibold underline underline-offset-2"
        >
          Undo
        </button>
        <button onClick={() => setUndo(null)} aria-label="Dismiss" className="flex size-11 items-center justify-center rounded-lg opacity-70 hover:opacity-100">
          <X size={14} />
        </button>
      </div>
    )}
    {blocks.length === 0 && (
      <div className="mb-2 rounded-2xl border-2 border-dashed border-slate-300 px-4 py-6 text-center dark:border-night-line">
        <p className="text-sm font-semibold text-brand dark:text-white">No blocks for this day</p>
        <p className="text-xs text-slate-600 dark:text-slate-400">Add your own below • or go back to your routine from Edit day</p>
      </div>
    )}
    <ol ref={listRef} aria-label="Timeline" className="flex flex-col gap-2">
      {blocks.map((b, i) => {
        const part = partOf(b)
        const p = parts.get(part)!
        const isFolded = folded.has(part)
        const header = (i === 0 || partOf(blocks[i - 1]) !== part) && blocks.length > 4 && (
          <li key={`h-${part}`} className="pt-2 first:pt-0">
            <button
              type="button"
              onClick={() => toggleFold(part)}
              aria-expanded={!isFolded}
              aria-label={`${part} • ${p.done} of ${p.total} done`}
              className={cx(
                'flex min-h-11 w-full items-center gap-2 px-1 text-left',
                isFolded && 'min-h-12 rounded-2xl border border-slate-200 bg-white px-4 dark:border-night-line dark:bg-night-card',
              )}
            >
              <span className="text-sm font-medium text-slate-600 dark:text-slate-400">{part}</span>
              <span className="ml-auto text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-400">
                {isFolded ? (
                  <>
                    <span className="text-ceiling-ink">✓ {p.done}</span>
                    {p.total - p.done > 0 && <span className="ml-2 text-miss-ink">✕ {p.total - p.done}</span>}
                  </>
                ) : (
                  `${p.done}/${p.total} done`
                )}
              </span>
              <ChevronDown size={14} className={cx('shrink-0 text-slate-500 transition-transform', isFolded && '-rotate-90')} />
            </button>
          </li>
        )
        if (isFolded) return [header]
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
            onAdjust={() => setAdjusting(b)}
            partial={day?.statuses[b.id] === 'completed' ? day.minutes?.[b.id] : undefined}
            onSet={(s) => {
              // Tapping the active state again clears it; ✓ on a long block asks how much you did
              if (status === s && day?.statuses[b.id] && !(s === 'completed' && day.minutes?.[b.id] !== undefined)) clearBlockStatus(date, b.id)
              else if (s === 'completed') markDone(date, b)
              else setBlockStatus(date, b.id, s)
            }}
            extra={
              showCare && (
                <div role="group" aria-label="Still open habits" className="mx-4 flex flex-wrap items-center gap-2 rounded-b-2xl border border-t-0 border-slate-200/80 bg-slate-50 px-3 py-2 dark:border-night-line dark:bg-night">
                  <span className="text-xs font-semibold text-floor-ink">Still open</span>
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
    {(
      <button
        onClick={() => setAdding(newAdhocBlock(nowMinutes, blocks, !!day?.custom))}
        className="mt-2 flex min-h-12 w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-slate-300 text-sm font-medium text-ink hover:border-slate-500 dark:border-night-line dark:text-white"
      >
        <Plus size={16} /> Add a block
      </button>
    )}
    {adding && <QuickAddSheet key={adding.id} date={date} initial={adding} isNew nowMinutes={nowMinutes} future={!!readOnly} onClose={() => setAdding(null)} />}
    {adjusting && (
      <BlockSheet
        key={adjusting.id}
        date={date}
        block={adjusting}
        blocks={blocks}
        onClose={() => setAdjusting(null)}
        onApplied={(before, label) => setUndo({ blocks: before, label })}
      />
    )}
    {tools && (
      <DayTools
        date={date}
        count={blocks.length}
        custom={custom}
        onClose={() => setTools(false)}
        onAdd={() => {
          setTools(false)
          setAdding(newAdhocBlock(nowMinutes, blocks, !!day?.custom))
        }}
        onChanged={(label) => setUndo({ blocks, label })}
      />
    )}
    </>
  )
}
