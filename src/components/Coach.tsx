import { useEffect, useMemo, useRef, useState } from 'react'
import { feedbackQuestion, notTrue, patternsOf, sleepMinutes, tipFor, track, usualSleep } from '../../supabase/functions/_shared/coach.ts'
import { addDays, blocksOf, endMin, startMin, type Clock } from '../../supabase/functions/_shared/rules.ts'
import type { AppData, Block, Pattern } from '../types'
import { hhmm, setKnows, setNote, setSleep } from '../lib/dayLogic'
import { dur, shortDate } from '../lib/format'
import { toMin } from '../lib/time'
import { useAskCoach } from '../hooks/useAskCoach'
import { useStore } from '../store/AppStore'

/** The usual night, or what the plan suggests; never a wake-up that is still to come. */
function lastNight(data: AppData, clock: Clock) {
  const saved = data.days[clock.date]?.sleep
  if (saved) return saved
  const usual = usualSleep(data, clock.date)
  const evening = (blocksOf(data, addDays(clock.date, -1)) as Block[]).filter((b) => endMin(b) <= 1440)
  const morning = blocksOf(data, clock.date) as Block[]
  const bed = usual?.bed ?? (evening.length ? hhmm(Math.max(...evening.map(endMin))) : '23:00')
  const wake = usual?.wake ?? (morning.length ? hhmm(Math.min(...morning.map(startMin))) : '07:00')
  return { bed, wake: toMin(wake) > clock.minutes ? hhmm(Math.floor(clock.minutes / 5) * 5) : wake }
}

/** Asked once a morning, answered in one tap. */
export function LastNight({ clock, onDone }: { clock: Clock; onDone: () => void }) {
  const { data, change } = useStore()
  const [mine, setMine] = useState<{ bed?: string; wake?: string }>({})
  const night = { ...lastNight(data, clock), ...mine }
  const minutes = sleepMinutes(night)
  const field = (key: 'bed' | 'wake', label: string) => (
    <label>
      {label}
      <input type="time" className="time" value={night[key]} onChange={(e) => e.target.value && setMine({ ...mine, [key]: e.target.value })} />
    </label>
  )
  return (
    <section className="night" aria-label="Last night">
      {field('bed', 'Slept at')}
      {field('wake', 'Woke at')}
      <button
        type="button"
        className="btn quiet"
        disabled={!minutes || minutes > 960}
        onClick={() => {
          change((d) => setSleep(d, clock.date, night), `Slept ${dur(minutes)}`)
          onDone()
        }}
      >
        Save
      </button>
    </section>
  )
}

export function Tip({ data, date, reading }: { data: AppData; date: string; reading: boolean }) {
  const tip = useMemo(() => tipFor(data, date), [data, date])
  return tip && (
    <section className="tip" aria-label="Tip for today">
      <small aria-live="polite">{reading ? 'Your coach is reading your feedback' : 'Tip for today'}</small>
      <p>{tip.text}</p>
    </section>
  )
}

export const NOTE_MAX = 1000

/** Your own words about a day, on the page itself. Kept when you leave the box; the coach reads it when you send it. */
export function Feedback({ date, open, toCoach, onSend }: { date: string; open: boolean; toCoach: boolean; onSend: () => void }) {
  const { data, changeQuietly, notify } = useStore()
  const saved = data.days[date]?.note ?? ''
  const [draft, setDraft] = useState<string>()
  const [unsent, setUnsent] = useState(false)
  const text = draft ?? saved
  const keep = useRef(() => {})
  keep.current = () => {
    if (draft === undefined) return
    if (draft.trim() !== saved) changeQuietly((d) => setNote(d, date, draft))
    setDraft(undefined)
  }
  useEffect(() => () => keep.current(), []) // the page closed under it
  return (
    <section className="feedback" aria-label="Your feedback">
      <label>
        <b>Your feedback</b>
        <small>{feedbackQuestion(data, date)}</small>
        <textarea
          rows={2}
          maxLength={NOTE_MAX}
          placeholder={`${toCoach ? 'Tell your coach' : 'Write down'} how it ${open ? 'is going' : 'went'}`}
          value={text}
          onChange={(e) => {
            setDraft(e.target.value)
            setUnsent(true)
          }}
          onBlur={() => keep.current()}
        />
      </label>
      {unsent && text.trim() && (
        <button
          type="button"
          className="btn"
          onClick={() => {
            keep.current()
            setUnsent(false)
            if (toCoach) onSend()
            else notify('Feedback saved')
          }}
        >
          {toCoach ? 'Send to your coach' : 'Save'}
        </button>
      )}
    </section>
  )
}

const KINDS: [Pattern['kind'], string][] = [['trap', 'What trips you up'], ['helps', 'What helps you'], ['about', 'Good to know']]
const seenOn = ({ days }: Pattern) => (days.length > 1 ? `Seen on ${days.length} days, last on ${shortDate(days[days.length - 1])}` : `Seen once, on ${shortDate(days[0])}`)

/** Your profile: what the app counted, and what Gemini noticed in your feedback. You have the last word on it. */
export function Knows({ clock }: { clock: Clock }) {
  const { data, change } = useStore()
  const { canAsk } = useAskCoach()
  const t = track(data, clock)
  const [onTime, top] = [t.nights - t.lateNights, t.reasons[0]]
  const patterns = patternsOf(data, clock.date)
  const counted = [
    t.nights >= 4 && t.lateNights > 0 && onTime > 0 && `In bed late on ${t.lateNights} of ${t.nights} nights. After those, ${t.productiveAfterLate} of ${t.lateNights} days went well; after the others, ${t.productiveAfterOnTime} of ${onTime}.`,
    top?.days > 1 && `Most common reason for a missed block: ${top.why.toLowerCase()}, on ${top.days} of ${t.days} days.`,
  ].filter(Boolean)
  if (!patterns.length && !counted.length && !(canAsk && data.settings.coach?.tips !== false)) return null
  return (
    <section className="knows" aria-labelledby="knows">
      <h2 id="knows">What your coach knows about you</h2>
      {counted.map((text) => <p key={String(text)}>{text}</p>)}
      {!patterns.length && canAsk && <p className="hint">{counted.length ? 'The rest comes' : 'Nothing yet. This comes'} from your feedback: what trips you up, and what helps.</p>}
      {KINDS.map(([kind, title]) => {
        const list = patterns.filter((p) => p.kind === kind)
        return list.length > 0 && (
          <div key={kind}>
            <h3>{title}</h3>
            {list.map((p) => (
              <div className="row" key={p.id}>
                <span>{p.text}<small>{seenOn(p)}</small></span>
                <button type="button" className="link" aria-label={`Not true: ${p.text}`} onClick={() => change((d) => setKnows(d, clock.date, notTrue(d, p.id)), 'Removed. Your coach will not say it again')}>Not true</button>
              </div>
            ))}
          </div>
        )
      })}
    </section>
  )
}
