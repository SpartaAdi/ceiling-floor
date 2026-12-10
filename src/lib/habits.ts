import type { AppData, Habit } from '../types'
import { addDays, dowIndex, weekDays, weekStartOf } from './time'

/**
 * How often a habit is meant to happen, and so when it counts:
 *  Every day       counts every day
 *  Chosen days     counts only on those days (Gym on Mon, Wed, Fri)
 *  Times a week    counts on a day you tick it, or once it's due: when the
 *                  days left in the week are just enough for the ticks still
 *                  needed. You're never marked down while there's still time.
 */
export type HabitState = 'due' | 'optional' | 'rest'

export const DOW_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

/** Habits on the essentials list (all of them, after the move from weekly care). */
export const essentialsOf = (data: AppData) => data.habits.filter((h) => h.kind === 'daily')

export function freqLabel(h: Habit) {
  if (h.perWeek) return `${h.perWeek}× a week`
  if (h.days?.length && h.days.length < 7) {
    const d = [...h.days].sort()
    if (d.join() === '0,1,2,3,4') return 'Weekdays'
    if (d.join() === '5,6') return 'Weekends'
    return d.map((i) => DOW_SHORT[i]).join(', ')
  }
  return 'Every day'
}

/** Ticks this week for a habit, leaving out one day if given. */
export function weekTicks(data: AppData, id: string, date: string, except?: string) {
  return weekDays(weekStartOf(date)).filter((k) => k !== except && data.days[k]?.habits[id]).length
}

export function habitState(data: AppData, h: Habit, date: string): HabitState {
  if (h.perWeek) {
    if (data.days[date]?.habits[h.id]) return 'due'
    const need = h.perWeek - weekTicks(data, h.id, date, date)
    if (need <= 0) return 'optional'
    const daysLeft = 7 - dowIndex(date)
    return need >= daysLeft ? 'due' : 'optional'
  }
  if (h.days?.length && !h.days.includes(dowIndex(date))) return 'rest'
  return 'due'
}

/** Habits that count toward this day's score. */
export const dueHabits = (data: AppData, date: string) => essentialsOf(data).filter((h) => habitState(data, h, date) === 'due')

/**
 * Streak: scheduled days in a row (rest days and days that don't count are
 * skipped), or for "times a week", weeks in a row that hit the target.
 * Not yet ticked today (or this week) doesn't break it.
 */
export function habitStreak(data: AppData, h: Habit, today: string): { n: number; unit: 'day' | 'week' } {
  if (h.perWeek) {
    let ws = weekStartOf(today)
    let n = weekTicks(data, h.id, ws) >= h.perWeek ? 1 : 0
    for (let guard = 0; guard < 520; guard++) {
      ws = addDays(ws, -7)
      if (weekTicks(data, h.id, ws) >= h.perWeek) n++
      else break
    }
    return { n, unit: 'week' }
  }
  let key = data.days[today]?.habits[h.id] ? today : addDays(today, -1)
  let n = 0
  for (let guard = 0; guard < 3660; guard++) {
    const day = data.days[key]
    if (day?.habits[h.id]) n++
    else if (!day?.off && habitState(data, h, key) !== 'rest') break
    key = addDays(key, -1)
  }
  return { n, unit: 'day' }
}

/** For a week view: how many times done, out of how many it was meant to be (so far). */
export function habitWeekTally(data: AppData, h: Habit, ws: string, today: string) {
  const keys = weekDays(ws)
  const done = keys.filter((k) => data.days[k]?.habits[h.id]).length
  if (h.perWeek) return { done, of: h.perWeek }
  const of = keys.filter((k) => k <= today && !data.days[k]?.off && habitState(data, h, k) !== 'rest').length
  return { done, of }
}
