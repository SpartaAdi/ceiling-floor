import { ArrowRight, Check, Minus, Sun, X, Zap } from 'lucide-react'
import { essentialsOf, habitState } from '../lib/habits'
import { useStore } from '../store/AppStore'
import { effectiveStatus } from '../lib/stats'
import { dayN } from '../lib/nutrition'
import { fmtLong } from '../lib/time'
import { BottomSheet, RESULT_META, Time12, cx } from './ui'
import { isLogged, scoreDay } from '../lib/score'

/** Quick look at one day from the calendar, without leaving the Dashboard. */
export function DayPeek({ date, today, onOpen, onClose }: { date: string; today: string; onOpen: () => void; onClose: () => void }) {
  const { data } = useStore()
  const day = data.days[date]
  const blocks = day?.blocks ?? []
  const statuses = blocks.map((b) => ({ b, s: day ? effectiveStatus(day, b.id) : undefined }))
  const done = statuses.filter((x) => x.s === 'completed').length
  const missed = statuses.filter((x) => x.s === 'missed').length
  const habits = essentialsOf(data).filter((h) => habitState(data, h, date) !== 'rest' || data.days[date]?.habits[h.id])
  const n = dayN(data, date)
  const sc = scoreDay(data, date, today)
  const result = date > today || sc.neutral || (date === today && !isLogged(day)) ? undefined : sc.result
  const status = sc.neutral ? (day?.off ? "Doesn't count" : 'Pass day • Doesn\u2019t count') : result ? `${RESULT_META[result].label}${date === today ? ' so far' : ''}` : date > today ? 'Upcoming' : 'Not started'
  return (
    <BottomSheet open onClose={onClose} title={fmtLong(date)} sub={`${date === today ? 'Today • ' : ''}${status}`}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          <Stat label="Score" value={result ? `${sc.score}` : '–'} tone={result ? RESULT_META[result].text : undefined} />
          <Stat label="Blocks done" value={blocks.length ? `${done}/${blocks.length}` : '–'} />
          <Stat label="Energy" value={day?.energy ? `${day.energy}/5` : '–'} icon={<Zap size={12} />} />
        </div>

        {blocks.length > 0 && (
          <div>
            <p className="mb-1.5 text-xs font-bold text-slate-600 dark:text-slate-400">
              Blocks • {done} done{missed ? ` • ${missed} missed` : ''}
            </p>
            <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto" aria-label="Blocks that day">
              {statuses.map(({ b, s }) => (
                <li key={b.id} className="flex items-center gap-2 text-sm">
                  <span
                    className={cx(
                      'flex size-5 shrink-0 items-center justify-center rounded-md',
                      s === 'completed' ? 'bg-ceiling-solid text-white' : s === 'missed' ? 'bg-miss/15 text-miss-ink' : 'bg-slate-100 text-slate-500 dark:bg-night',
                    )}
                  >
                    {s === 'completed' ? <Check size={12} strokeWidth={3} /> : s === 'missed' ? <X size={12} strokeWidth={3} /> : <Minus size={12} />}
                  </span>
                  <Time12 hhmm={b.start} className="w-16 shrink-0 font-mono text-xs text-slate-600 dark:text-slate-400" />
                  <span className={cx('truncate', s === 'missed' ? 'text-slate-600 line-through decoration-miss/60 dark:text-slate-400' : 'text-brand dark:text-white')}>{b.title}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div>
          <p className="mb-1.5 text-xs font-bold text-slate-600 dark:text-slate-400">Daily essentials</p>
          <div className="flex flex-wrap gap-1.5">
            {habits.map((h) => (
              <span
                key={h.id}
                className={cx(
                  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold',
                  day?.habits[h.id] ? 'bg-ceiling/15 text-ceiling-ink' : 'bg-slate-100 text-slate-600 dark:bg-night dark:text-slate-400',
                )}
              >
                {day?.habits[h.id] ? <Check size={11} strokeWidth={3} /> : null}
                {h.label}
              </span>
            ))}
          </div>
        </div>

        {n.kcal > 0 && (
          <p className="text-sm text-slate-600 dark:text-slate-300">
            <span className="font-semibold text-brand dark:text-white">≈ {Math.round(n.kcal)} kcal</span> • {Math.round(n.protein)}g protein • {Math.round(n.carbs)}g carbs • {Math.round(n.fat)}g fat
          </p>
        )}

        {day?.reflection?.win && (
          <p className="flex gap-2 rounded-xl bg-accent/15 px-3 py-2 text-sm text-brand dark:text-slate-100">
            <Sun size={15} className="mt-0.5 shrink-0 text-amber-700 dark:text-accent" />
            <span className="line-clamp-3">{day.reflection.win}</span>
          </p>
        )}

        <button onClick={onOpen} className="flex h-12 items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-white hover:bg-brand-2 dark:bg-accent dark:text-brand">
          {date <= today ? 'Open this day' : 'Plan this day'} <ArrowRight size={16} />
        </button>
      </div>
    </BottomSheet>
  )
}

function Stat({ label, value, tone, icon }: { label: string; value: string; tone?: string; icon?: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-slate-50 px-2 py-2 dark:bg-night">
      <p className={cx('text-base font-semibold tabular-nums', tone ?? 'text-ink dark:text-white')}>{value}</p>
      <p className="flex items-center justify-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-400">
        {icon}
        {label}
      </p>
    </div>
  )
}
