import { useState } from 'react'
import type { Habit } from '../types'
import { DOW_SHORT } from '../lib/time'
import { Choice, Sheet, Stepper } from './ui'

type Freq = 'every' | 'days' | 'week'

export function HabitDialog({ habit, isNew, onSave, onDelete, onClose }: { habit: Habit; isNew?: boolean; onSave: (h: Habit) => void; onDelete: () => void; onClose: () => void }) {
  const [label, setLabel] = useState(habit.label)
  const [freq, setFreq] = useState<Freq>(habit.perWeek ? 'week' : habit.days?.length ? 'days' : 'every')
  const [days, setDays] = useState<number[]>(habit.days?.length ? habit.days : [0, 1, 2, 3, 4, 5, 6])
  const [perWeek, setPerWeek] = useState(habit.perWeek ?? 3)
  const [times, setTimes] = useState<string[]>(habit.times ?? [])
  const valid = label.trim() && (freq !== 'days' || days.length > 0)
  return (
    <Sheet label={isNew ? 'Add a habit' : 'Edit habit'} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          const { days: _d, perWeek: _p, times: _t, ...rest } = habit
          const on = [...new Set(times.filter(Boolean))].sort()
          onSave({
            ...rest,
            label: label.trim(),
            kind: 'daily',
            ...(freq === 'days' && days.length < 7 ? { days: [...days].sort() } : {}),
            ...(freq === 'week' ? { perWeek } : {}),
            ...(on.length ? { times: on } : {}),
          })
        }}
      >
        <h2>{isNew ? 'Add a habit' : 'Edit habit'}</h2>
        <label>Name<input required maxLength={40} value={label} onChange={(e) => setLabel(e.target.value)} autoFocus={isNew} /></label>
        <div className="done-row">
          <Choice name="How often" value={freq} onChange={setFreq} options={[['every', 'Every day'], ['days', 'Some days'], ['week', 'Times a week']]} />
          {freq === 'days' && (
            <div className="chips days-pick">
              {DOW_SHORT.map((d, i) => (
                <button key={d} type="button" aria-pressed={days.includes(i)} onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i])}>{d}</button>
              ))}
            </div>
          )}
          {freq === 'week' && <Stepper label={['Fewer times', 'More times']} value={`${perWeek} a week`} less={perWeek <= 1} more={perWeek >= 6} onLess={() => setPerWeek(perWeek - 1)} onMore={() => setPerWeek(perWeek + 1)} />}
        </div>
        {times.map((t, i) => (
          <div className="time-row" key={i}>
            <label>Reminder {i + 1}<input type="time" value={t} onChange={(e) => setTimes(times.map((x, j) => (j === i ? e.target.value : x)))} /></label>
            <button type="button" className="btn quiet" aria-label={`Remove reminder ${i + 1}`} onClick={() => setTimes(times.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        {times.length < 4 && <button type="button" className="link" onClick={() => setTimes([...times, '09:00'])}>Add a reminder</button>}
        <div className="actions">
          <button className="btn" disabled={!valid}>Save</button>
          {!isNew && <button type="button" className="btn quiet" onClick={onDelete}>Delete</button>}
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Sheet>
  )
}
