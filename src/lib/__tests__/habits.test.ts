import { describe, expect, it } from 'vitest'
import type { AppData, Habit } from '../../types'
import { addDays, habitState } from '../../../supabase/functions/_shared/rules.ts'
import { freqLabel, habitStreak, habitTally } from '../habits'
import { setDayOff, toggleHabit } from '../dayLogic'
import { fresh } from './helpers'

const MON = '2026-12-07'
const day = (i: number) => addDays(MON, i) // 0 = Mon … 6 = Sun
const add = (d: AppData, h: Partial<Habit> & { id: string }) => {
  const full: Habit = { label: h.id, kind: 'daily', ...h }
  d.habits.push(full)
  return full
}
const tick = (d: AppData, i: number, id: string) => toggleHabit(d, day(i), id)

describe('habit frequency', () => {
  it('chosen days count only on those days', () => {
    const d = fresh()
    const gym = add(d, { id: 'gym', days: [0, 2, 4] })
    expect(freqLabel(gym)).toBe('Mon, Wed, Fri')
    expect(habitState(d, gym, day(0))).toBe('due')
    expect(habitState(d, gym, day(1))).toBe('rest')
  })
  it('times a week: due only once the days left equal the ticks needed', () => {
    const d = fresh()
    const j = add(d, { id: 'journal', perWeek: 3 })
    expect(freqLabel(j)).toBe('3 times a week')
    expect(habitState(d, j, day(0))).toBe('optional')
    tick(d, 1, 'journal')
    expect(habitState(d, j, day(1))).toBe('due')
    expect(habitState(d, j, day(4))).toBe('optional')
    expect(habitState(d, j, day(5))).toBe('due')
    tick(d, 5, 'journal')
    tick(d, 6, 'journal')
    expect(habitTally(d, j, MON, day(6))).toEqual({ done: 3, of: 3 })
  })
  it('streaks skip rest days and days off; weekly habits count weeks', () => {
    const d = fresh()
    const gym = add(d, { id: 'gym', days: [0, 2, 4] })
    tick(d, 0, 'gym')
    setDayOff(d, day(2), true)
    tick(d, 4, 'gym')
    expect(habitStreak(d, gym, day(6))).toEqual({ n: 2, unit: 'day' })
    const j = add(d, { id: 'journal', perWeek: 1 })
    tick(d, -7, 'journal')
    tick(d, 3, 'journal')
    expect(habitStreak(d, j, day(6))).toEqual({ n: 2, unit: 'week' })
  })
})

it('light and break days from the previous version are days off here too', () => {
  const d = fresh()
  const h = add(d, { id: 'walk' })
  for (const i of [0, 1, 4]) tick(d, i, 'walk')
  for (const [i, pass] of [[2, 'light'], [3, 'break']] as const) d.days[day(i)] = { date: day(i), blocks: [], statuses: {}, habits: {}, pass, updatedAt: 1 }
  expect(habitStreak(d, h, day(4))).toEqual({ n: 3, unit: 'day' })
  expect(habitTally(d, h, MON, day(4))).toEqual({ done: 3, of: 3 })
})
