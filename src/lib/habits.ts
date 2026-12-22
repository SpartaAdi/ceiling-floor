import type { AppData, Habit } from '../types'
import { addDays, dow, habitState, isOff, weekStartOf, weekTicks } from '../../supabase/functions/_shared/rules.ts'
import { DOW_SHORT } from './time'

export function freqLabel(h: Habit) {
  if (h.perWeek) return h.perWeek === 1 ? 'Once a week' : `${h.perWeek} times a week`
  if (h.days?.length && h.days.length < 7) {
    const d = [...h.days].sort()
    if (d.join() === '0,1,2,3,4') return 'Weekdays'
    if (d.join() === '5,6') return 'Weekends'
    return d.map((i) => DOW_SHORT[i]).join(', ')
  }
  return 'Every day'
}

/**
 * Days in a row (rest days and days off are skipped) or, for "times a week",
 * weeks in a row that hit the target. Not yet ticked today doesn't break it.
 */
export function habitStreak(data: AppData, h: Habit, today: string): { n: number; unit: 'day' | 'week' } {
  let n = 0
  if (h.perWeek) {
    if (weekTicks(data, h.id, today) >= h.perWeek) n++
    for (let ws = addDays(weekStartOf(today), -7); n < 520 && weekTicks(data, h.id, ws) >= h.perWeek; ws = addDays(ws, -7)) n++
    return { n, unit: 'week' }
  }
  for (let key = data.days[today]?.habits[h.id] ? today : addDays(today, -1), i = 0; i < 1000; key = addDays(key, -1), i++) {
    const day = data.days[key]
    if (day?.habits[h.id]) n++
    else if (!isOff(day) && habitState(data, h, key) !== 'rest') break
  }
  return { n, unit: 'day' }
}

/** This week so far: times done, out of how many it was meant to be. */
export function habitTally(data: AppData, h: Habit, ws: string, today: string) {
  const keys = Array.from({ length: 7 }, (_, i) => addDays(ws, i))
  const done = keys.filter((k) => data.days[k]?.habits[h.id]).length
  if (h.perWeek) return { done, of: h.perWeek }
  return { done, of: keys.filter((k) => k <= today && !isOff(data.days[k]) && (!h.days?.length || h.days.includes(dow(k)))).length }
}
