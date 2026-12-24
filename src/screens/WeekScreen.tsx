import { usualSleep } from '../../supabase/functions/_shared/coach.ts'
import { addDays, weekStartOf, type Clock } from '../../supabase/functions/_shared/rules.ts'
import { Knows } from '../components/Coach'
import { CEILING, FLOOR, heightOf } from '../components/Room'
import { colorVars, Mark } from '../components/ui'
import { areaLabel } from '../lib/areas'
import { dur, RESULT_TEXT, shortDate, stripDate } from '../lib/format'
import { blockSlipping, habitsSlipping, oneThing, timeSplit, trend, type AreaState } from '../lib/week'
import { linkTo } from '../lib/view'
import { useStore } from '../store/AppStore'

const HEADLINE = { improving: 'You are improving', steady: 'You are holding steady', slipping: 'You are slipping' }
const SAYS: Record<AreaState, string> = { 'on target': 'is on target', improving: 'is getting closer', steady: 'is unchanged', slipping: 'is slipping' }
const TAG: Record<AreaState, string> = { 'on target': '✓ On target', improving: '↗ Improving', steady: '→ Steady', slipping: '↘ Slipping' }

export function WeekScreen({ date, clock }: { date: string; clock: Clock }) {
  const { data } = useStore()
  const start = weekStartOf(date)
  const t = trend(data, start, clock)
  const now = t.weeks[4]
  const isNow = start === weekStartOf(clock.date)
  const order = (data.settings.lifeAreas ?? []).map((a) => a.id)
  const areas = [...t.areas].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
  const told = areas.filter((a) => a.state)
  const one = oneThing(now)
  const slipping = habitsSlipping(data, start, clock)
  const short = one && one.gap < 0
  const skipped = isNow ? blockSlipping(data, clock) : null
  const went = timeSplit(data, start, clock)
  const sleep = t.weeks.map((w) => usualSleep(data, addDays(w.start, 6), 7))

  return (
    <>
      <nav className="week-days" aria-label="Days of this week">
        {now.days.map((e) => {
          const b = e.balance
          const blank = e.off || e.result === 'missed' || e.result === 'none'
          if (e.phase === 'future' && !e.off)
            return (
              <a key={e.date} className="ahead" href={linkTo('day', e.date, clock.date)}>
                <span>{stripDate(e.date)}</span>
                <Mark e={e} />
                <span className="word">{e.hasPlan ? 'Planned' : 'Empty'}</span>
              </a>
            )
          return (
            <a key={e.date} href={linkTo('day', e.date, clock.date)}>
              <span>{stripDate(e.date)}</span>
              <Mark e={e} />
              <strong className={e.result === 'none' ? 'word' : ''}>{blank ? RESULT_TEXT[e.result] : b ? `${b.ok ? 100 - b.pct : b.pct}%` : 'Open'}</strong>
              <span>{blank ? (e.result === 'missed' ? 'Nothing ticked' : '') : b ? e.phase === 'today' && !e.closed ? (b.ok ? 'on course' : 'off course') : b.ok ? 'balanced' : 'off balance' : 'Nothing planned'}</span>
            </a>
          )
        })}
      </nav>

      {went.length > 0 && (
        <section className="went" aria-label="Where your time went">
          <div className="head">
            <h2>Where your time went</h2>
            <span>An average closed day</span>
          </div>
          <div className="stack" aria-hidden>
            {went.map((p, i) => <i key={i} className={p.area || p.title ? '' : 'other'} style={{ ...colorVars(data, p.area), flexGrow: p.minutes }} />)}
          </div>
          <ul>
            {went.map((p, i) => (
              <li key={i}>
                <i className={p.area || p.title ? '' : 'other'} style={colorVars(data, p.area)} />
                {p.title ?? areaLabel(data, p.area)}
                <strong>{dur(p.minutes)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="room trend">
        <h1>{t.overall ? HEADLINE[t.overall] : 'Not enough days yet'}</h1>
        <p>
          {t.overall
            ? told.map((a, i) => (
                <span key={a.id}>
                  {i > 0 && ' '}
                  {areaLabel(data, a.id)} {a.state === 'slipping' ? <b>{SAYS[a.state]}</b> : SAYS[a.state!]}.
                </span>
              ))
            : 'Close at least two days this week, and two in an earlier week, to see where you are going.'}
        </p>
        {areas.length > 0 && (
          <div className="areas">
            {areas.map((a) => (
              <section key={a.id} aria-label={areaLabel(data, a.id)} style={colorVars(data, a.id)}>
                <h2>
                  {areaLabel(data, a.id)}
                  {a.state && <span>{TAG[a.state]}</span>}
                </h2>
                <p>{dur(a.now.avg)} a day{a.now.gap ? `, ${dur(Math.abs(a.now.gap))} ${a.now.gap > 0 ? 'over' : 'under'}` : ''}</p>
                <div className="mini">
                  <div className="line" style={{ bottom: `${CEILING}%` }} />
                  <div className="line" style={{ bottom: `${FLOOR}%` }} />
                  {t.weeks.map((w, i) => {
                    const x = w.areas[a.id]
                    const h = x ? heightOf(x.avg, x) : 0
                    const name = i === 4 ? (isNow ? 'This week' : 'Selected week') : `Week of ${shortDate(w.start)}`
                    return (
                      <a key={w.start} className="col" href={linkTo('week', w.start, clock.date)} aria-label={`${name}, ${x ? `${dur(x.avg)} a day` : 'no days'}`} title={x ? `${dur(x.avg)} a day` : 'No days'}>
                        {x && <i style={{ height: `${Math.min(h, CEILING)}%` }} />}
                        {h > CEILING && <i className="over" style={{ bottom: `${CEILING}%`, height: `${h - CEILING}%` }} />}
                      </a>
                    )
                  })}
                </div>
                <div className="weeks" aria-hidden>
                  {t.weeks.map((w, i) => <span key={w.start}>{i === 4 && isNow ? 'Now' : shortDate(w.start)}</span>)}
                </div>
              </section>
            ))}
          </div>
        )}
        {now.logged > 0 && (
          <table>
            <thead>
              <tr>
                <th>Lines mark your floor and ceiling</th>
                {t.weeks.map((w, i) => <th key={w.start} scope="col">{i === 4 && isNow ? 'Now' : shortDate(w.start)}</th>)}
              </tr>
            </thead>
            <tbody>
              {(['productive', 'balanced'] as const).map((k) => (
                <tr key={k}>
                  <th scope="row">{k === 'productive' ? 'Productive days' : 'Balanced days'}</th>
                  {t.weeks.map((w) => <td key={w.start}>{w.logged ? `${w[k]} of ${k === 'balanced' ? w.judged : w.counted}` : 'None'}</td>)}
                </tr>
              ))}
              {sleep.some(Boolean) && (
                <tr>
                  <th scope="row">Sleep a night</th>
                  {sleep.map((s, i) => <td key={t.weeks[i].start}>{s ? dur(s.minutes) : 'None'}</td>)}
                </tr>
              )}
            </tbody>
          </table>
        )}
      </section>

      {now.logged > 0 && (
        <div className="two plain">
          <section>
            <h2>One thing to change</h2>
            <div className="row">
              <p>
                {one
                  ? `${areaLabel(data, one.id)} is ${dur(Math.abs(one.gap))} a day ${short ? 'short' : 'over'}. ${short ? 'Protect' : 'Trim'} one block for it.`
                  : 'Nothing. Every area is in range.'}
              </p>
              {one && <a className="btn" href="#/plan">Adjust routine</a>}
            </div>
            {skipped && (
              <p className="hint">You kept {skipped.title} {skipped.kept} of the last {skipped.of} times. Move it, shorten it or drop it.</p>
            )}
          </section>
          {slipping.length > 0 && (
            <section>
              <h2>Habits slipping</h2>
              {slipping.map((s) => (
                <div className="row" key={s.habit.id}>
                  <span>{s.habit.label}</span>
                  <strong>{s.done} of {s.of}</strong>
                </div>
              ))}
            </section>
          )}
        </div>
      )}
      {isNow && <Knows clock={clock} />}
    </>
  )
}
