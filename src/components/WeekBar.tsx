import { Check, Coffee, Minus, Palmtree, Plane, Thermometer, X } from 'lucide-react'
import { HEALTH_META, type WeekSummary } from '../lib/stats'
import { DOW_SHORT, fromKey } from '../lib/time'
import { RESULT_META, cx } from './ui'

/** This week at a glance: one dot per day (icon + colour) and the week's line. Tap a day to open it. */
export function WeekBar({ week, selected, onSelect }: { week: WeekSummary; selected: string; onSelect: (key: string) => void }) {
  const health = week.remaining > 0 ? week.projected : week.actual
  const hm = HEALTH_META[health]
  return (
    <section aria-label="This week" className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-night-line dark:bg-night-card">
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-1">
        <p className="text-sm font-semibold text-ink dark:text-white">
          <span className="tabular-nums">{week.productive}</span>
          <span className="text-slate-600 dark:text-slate-400">/{week.target}</span> productive
        </p>
        <span className={cx('inline-flex items-center gap-1.5 text-xs font-medium', hm.text)}>
          <span className={cx('size-2 rounded-full', hm.dot)} aria-hidden />
          {hm.label}
          {week.remaining > 0 ? ' possible' : ''}
        </span>
        <span className="ml-auto truncate text-xs text-slate-600 dark:text-slate-400">{week.forecast}</span>
      </div>
      <div className="grid grid-cols-7 gap-1" role="list" aria-label="Days this week">
        {week.days.map((d, i) => {
          const r = d.result && d.result !== 'neutral' ? RESULT_META[d.result] : null
          const isSel = d.key === selected
          const neutralIcon = d.off === 'travel' ? Plane : d.off === 'sick' ? Thermometer : d.pass === 'break' ? Palmtree : d.pass === 'light' ? Coffee : null
          const Icon = r ? (d.result === 'productive' ? Check : d.result === 'missed' ? X : Minus) : neutralIcon
          const label = r ? r.label : neutralIcon ? (d.off ? `${d.off === 'travel' ? 'Travel' : 'Sick'} day` : d.pass === 'break' ? 'Break day' : 'Light pass') : d.isToday ? 'Today' : d.future ? (d.light ? 'Light day planned' : 'Upcoming') : 'Not tracked'
          return (
            <button
              key={d.key}
              role="listitem"
              onClick={() => onSelect(d.key)}
              aria-label={`${fromKey(d.key).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })} • ${label}${d.score !== undefined ? ` • score ${d.score}` : ''}`}
              aria-current={isSel ? 'date' : undefined}
              className={cx('flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl py-1.5 transition-colors', isSel ? 'bg-slate-100 ring-1 ring-slate-300 dark:bg-night dark:ring-night-line' : 'hover:bg-slate-50 dark:hover:bg-night')}
            >
              <span className={cx('text-xs', d.isToday ? 'font-semibold text-brand dark:text-accent' : 'text-slate-600 dark:text-slate-400')}>{d.isToday ? 'Today' : DOW_SHORT[i]}</span>
              <span
                className={cx(
                  'flex size-7 items-center justify-center rounded-full text-xs font-medium tabular-nums',
                  r ? cx(r.solid, 'text-white') : neutralIcon ? 'bg-slate-200 text-slate-700 dark:bg-night-line dark:text-slate-200' : d.light && d.future ? 'border border-dashed border-slate-400 text-slate-600 dark:text-slate-300' : 'bg-slate-100 text-slate-600 dark:bg-night dark:text-slate-300',
                )}
              >
                {Icon ? <Icon size={14} strokeWidth={2.5} aria-hidden /> : fromKey(d.key).getDate()}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
