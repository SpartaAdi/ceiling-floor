import { Check, Flame, ListTodo } from 'lucide-react'
import { essentialsOf, habitState, habitStreak, weekTicks } from '../lib/habits'
import type { Habit } from '../types'
import { useStore } from '../store/AppStore'
import { fmt12, nowMin, toMin } from '../lib/time'
import { SectionHead, cx } from './ui'

export function HabitPill({
  label,
  done,
  nudge,
  onToggle,
  sub,
  streak,
  streakUnit = 'day',
}: {
  label: string
  done: boolean
  nudge?: boolean
  onToggle: () => void
  sub?: string
  compact?: boolean
  /** Days (or weeks) in a row (shown from 2) */
  streak?: number
  streakUnit?: 'day' | 'week'
}) {
  return (
    <button
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
      aria-pressed={done}
      className={cx(
        'relative flex items-center justify-center gap-1.5 rounded-xl border-2 px-3 text-[13px] font-semibold transition-all active:scale-95',
        'min-h-11',
        done
          ? 'border-ceiling-solid bg-ceiling-solid text-white'
          : nudge
            ? 'border-floor bg-floor/10 text-floor-ink'
            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400 hover:text-brand dark:border-night-line dark:bg-night dark:text-slate-300 dark:hover:border-slate-500',
      )}
    >
      {done ? <Check size={14} strokeWidth={3} className="animate-pop" /> : <span className="size-3.5 rounded-full border-2 border-current opacity-50" />}
      <span className="min-w-0 text-center leading-tight [overflow-wrap:break-word] hyphens-auto">{label}</span>
      {sub && !done && <span className="text-[11px] font-medium opacity-70">{sub}</span>}
      {!!streak && streak >= 2 && (
        <span className={cx('inline-flex shrink-0 items-center gap-0.5 text-xs font-bold tabular-nums', done ? 'text-white/90' : 'text-floor-ink')} title={`${streak} ${streakUnit}s in a row`}>
          <Flame size={11} aria-hidden />
          {streak}
          <span className="sr-only"> {streakUnit} streak</span>
        </span>
      )}
      {nudge && !done && <span className="absolute -right-1 -top-1 size-2.5 animate-pulse rounded-full bg-floor" aria-hidden />}
    </button>
  )
}

/**
 * Essentials for this day: every habit meant for today (its schedule), plus
 * weekly ones with their count. Habits resting today stay out of the way.
 * `live` enables time-aware nudges (today only).
 */
export function EssentialsStrip({ date, now, live }: { date: string; now: Date; live: boolean }) {
  const { data, toggleHabit } = useStore()
  const day = data.days[date]
  const all = essentialsOf(data)
  const habits = all.filter((h) => habitState(data, h, date) !== 'rest' || day?.habits[h.id])
  if (!habits.length) return null
  const m = nowMin(now)
  // A habit with reminder times shows the next one today
  const nextTime = (h: Habit) => (live ? (h.times ?? []).filter((t) => toMin(t) >= m).sort()[0] : undefined)
  // The count is what's meant for today: scheduled, or a weekly one that's due / done
  const due = habits.filter((h) => habitState(data, h, date) === 'due')
  const done = due.filter((h) => day?.habits[h.id]).length
  const resting = all.length - habits.length
  const sub = (h: Habit) => {
    if (h.perWeek && !day?.habits[h.id]) return `${weekTicks(data, h.id, date)}/${h.perWeek} wk`
    const next = !day?.habits[h.id] && nextTime(h)
    if (next) return fmt12(next)
    if ((h.id === 'eatright' && day?.meals && Object.keys(day.meals).length) || (h.id === 'exercise' && day?.blocks.length)) return 'auto'
    return undefined
  }
  return (
    <div className="@container">
      <SectionHead
        icon={<ListTodo size={17} />}
        title="Daily essentials"
        sub={`Tap when done • 🔥 in a row${resting ? ` • ${resting} resting today` : ''}`}
        right={
          <span className={cx('text-sm font-bold tabular-nums', done === due.length ? 'text-ceiling-ink' : 'text-slate-600 dark:text-slate-400')}>
            {done}/{due.length}
          </span>
        }
      />
      <div role="group" aria-label="Daily essentials" className="grid grid-cols-2 gap-2 @lg:grid-cols-3">
        {habits.map((h) => {
          const st = habitStreak(data, h, date)
          return <HabitPill key={h.id} label={h.label} done={!!day?.habits[h.id]} streak={st.n} streakUnit={st.unit} sub={sub(h)} onToggle={() => toggleHabit(date, h.id)} />
        })}
      </div>
    </div>
  )
}
