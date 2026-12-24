import { useMemo, useState } from 'react'
import { sleepMinutes, tipFor, usualSleep } from '../../supabase/functions/_shared/coach.ts'
import { addDays, blocksOf, endMin, startMin, type Clock } from '../../supabase/functions/_shared/rules.ts'
import type { AppData, Block } from '../types'
import { hhmm, setSleep } from '../lib/dayLogic'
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

export function Tip({ data, date }: { data: AppData; date: string }) {
  const tip = useMemo(() => tipFor(data, date), [data, date])
  return tip && (
    <section className="tip" aria-label="Tip for today">
      <small>Tip for today</small>
      <p>{tip.text}</p>
    </section>
  )
}
