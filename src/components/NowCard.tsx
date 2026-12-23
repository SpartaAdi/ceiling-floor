import { useRef } from 'react'
import type { AppData } from '../types'
import { areaOf, blockLen, type Clock } from '../../supabase/functions/_shared/rules.ts'
import { setMinutes } from '../lib/dayLogic'
import { clockLabel, dur } from '../lib/format'
import { runLate, type NowCard as Card } from '../lib/now'
import { linkTo } from '../lib/view'
import { useStore } from '../store/AppStore'
import { colorVars, Menu } from './ui'

/** What matters this minute, first thing on the page. */
export function NowCard({ card, clock, onCloseDay }: { card: Card; clock: Clock; onCloseDay: () => void }) {
  const { data, change } = useStore()
  const b = card.block
  // Done takes its own button away; the keyboard stays on the card
  const self = useRef<HTMLElement>(null)
  const tint = colorVars(data, b ? areaOf(data.settings, b.category) : null)

  if (card.kind === 'close')
    return (
      <section ref={self} tabIndex={-1} className="now-card" aria-label="Right now">
        <div>
          {b && <p>{b.title} until {clockLabel(b.end, true)}</p>}
          <h2>How did today go?</h2>
          <p>Everything starts as done. Change only what was different.</p>
        </div>
        <div className="actions">
          <button type="button" className="btn" onClick={onCloseDay}>Close the day</button>
        </div>
      </section>
    )
  if (card.kind === 'tomorrow')
    return (
      <section ref={self} tabIndex={-1} className="now-card" aria-label="Right now" style={tint}>
        <div>
          <p>Day closed{card.off ? '' : b ? '. Tomorrow starts with' : '. Tomorrow is still empty'}</p>
          <h2>{card.off ? 'Tomorrow is a day off' : b ? `${b.title} at ${clockLabel(b.start)}` : 'Plan it in one tap'}</h2>
        </div>
        <div className="actions">
          <a className="btn quiet" href={linkTo('day', card.date, clock.date)}>{b || card.off ? 'See tomorrow' : 'Plan tomorrow'}</a>
        </div>
      </section>
    )

  const now = card.kind === 'now'
  // Tried out on a copy of just this day, so only what still fits is offered
  const today = data.days[clock.date]
  const fits = (by: number | 'now') => runLate(structuredClone<AppData>({ ...data, days: today ? { [clock.date]: today } : {} }), clock, by)
  const late = (['now', 15, 30, 60] as const).filter(fits).map((by): [string, () => void] => [
    by === 'now' ? 'Start it now' : `${dur(by)} ${now ? 'more' : 'later'}`,
    () => change((d) => void runLate(d, clock, by), 'The rest of today moved'),
  ])
  return (
    <section ref={self} tabIndex={-1} className="now-card" aria-label="Right now" style={tint}>
      <div>
        <p>{now ? `Now, ${dur(card.left)} left` : `Next, in ${dur(card.wait)}`}</p>
        <h2>{card.block.title}</h2>
        <p>{!now ? `At ${clockLabel(card.block.start)}` : card.next ? `Next is ${card.next.title} at ${clockLabel(card.next.start)}` : 'The last one today'}</p>
        {now && <div className="gone"><i style={{ width: `${card.done * 100}%` }} /></div>}
      </div>
      <div className="actions">
        {now && (
          <button
            type="button"
            className="btn"
            onClick={() => {
              change((d) => setMinutes(d, clock.date, card.block.id, blockLen(card.block)), `${card.block.title} done`)
              self.current?.focus()
            }}
          >
            Done
          </button>
        )}
        {late.length > 0 && <Menu label="Running late" items={late} />}
      </div>
    </section>
  )
}
