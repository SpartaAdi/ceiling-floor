import { useEffect, useMemo, useRef, useState } from 'react'
import { feedbackQuestion, sleepMinutes, tipFor, usualSleep } from '../../supabase/functions/_shared/coach.ts'
import { addDays, blocksOf, endMin, startMin, type Clock } from '../../supabase/functions/_shared/rules.ts'
import type { AppData, Block } from '../types'
import { hhmm, setNote, setSleep } from '../lib/dayLogic'
import { dur } from '../lib/format'
import { toMin } from '../lib/time'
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
