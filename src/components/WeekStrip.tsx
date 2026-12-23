import { addDays, evaluate, weekStartOf, type Clock } from '../../supabase/functions/_shared/rules.ts'
import type { AppData } from '../types'
import { longDate, RESULT_TEXT, stripDate, weekLabel } from '../lib/format'
import { linkTo, type View } from '../lib/view'
import { Mark, useSwipe } from './ui'

/** The week is the navigation. */
export function WeekStrip({ data, clock, view, go }: { data: AppData; clock: Clock; view: View; go: (name: View['name'], date?: string) => void }) {
  const ws = weekStartOf(view.date)
  const name = view.name === 'plan' ? 'day' : view.name
  const swipe = useSwipe((dir) => go(name, addDays(view.date, dir === 'left' ? 7 : -7)))
  const arrow = (n: number, label: string, text: string) => (
    <a className="arrow" href={linkTo(name, addDays(view.date, n), clock.date)} aria-label={label}>{text}</a>
  )
  if (view.name === 'week')
    return (
      <nav className="days span" aria-label="Week" {...swipe.props}>
        {arrow(-7, 'Earlier week', '‹')}
        <strong>{weekLabel(ws)}</strong>
        {arrow(7, 'Later week', '›')}
        {ws !== weekStartOf(clock.date) && <a className="back" href={linkTo('week', clock.date, clock.date)}>This week</a>}
      </nav>
    )
  return (
    <nav className="days" aria-label="Days" {...swipe.props}>
      {arrow(-7, 'Earlier week', '‹')}
      {Array.from({ length: 7 }, (_, i) => addDays(ws, i)).map((date) => {
        const e = evaluate(data, date, clock)
        const state = e.off ? 'day off' : e.phase === 'future' ? 'planned' : RESULT_TEXT[e.result].toLowerCase()
        return (
          <a
            key={date}
            draggable={false}
            href={linkTo('day', date, clock.date)}
            className={date === clock.date ? 'today' : ''}
            aria-current={view.name === 'day' && view.date === date ? 'page' : undefined}
            aria-label={`${longDate(date)}, ${state}`}
          >
            <span>{stripDate(date)}</span>
            <Mark e={e} />
          </a>
        )
      })}
      {arrow(7, 'Later week', '›')}
    </nav>
  )
}
