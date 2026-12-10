import { describe, expect, it } from 'vitest'
import type { AppData, Habit } from '../../types'
import { fresh, logDay } from './helpers'
import { dueHabits, freqLabel, habitState, habitStreak, habitWeekTally } from '../habits'
import { scoreDay, dayOutcome } from '../score'
import { dayBonus } from '../progress'
import { autoFacetTargets } from '../facets'
import { normalize } from '../../services/storageService'
import { addDays } from '../time'

const MON = '2026-12-07'
const day = (i: number) => addDays(MON, i) // 0 = Mon … 6 = Sun
const add = (d: AppData, h: Partial<Habit> & { id: string }) => {
  const full: Habit = { label: h.id, kind: 'daily', facet: 'fitness', ...h }
  d.habits.push(full)
  return full
}
const tick = (d: AppData, date: string, id: string) => {
  d.days[date] ??= { date, blocks: [], statuses: {}, habits: {}, updatedAt: 1 }
  d.days[date].habits[id] = true
}

describe('habit frequency', () => {
  it('chosen days: counts only on those days, rests otherwise', () => {
    const d = fresh()
    const gym = add(d, { id: 'gym', days: [0, 2, 4] })
    expect(freqLabel(gym)).toBe('Mon, Wed, Fri')
    expect(habitState(d, gym, day(0))).toBe('due')
    expect(habitState(d, gym, day(1))).toBe('rest')
    expect(dueHabits(d, day(1)).some((h) => h.id === 'gym')).toBe(false)
    const tue = scoreDay(d, day(1), day(6)).areas.find((a) => a.id === 'fitness')!
    expect(tue.items.some((x) => x.id === 'gym')).toBe(false)
  })

  it('times a week: never due while there is time; due once days left = ticks needed', () => {
    const d = fresh()
    const j = add(d, { id: 'journal', perWeek: 3 })
    expect(habitState(d, j, day(0))).toBe('optional')
    tick(d, day(1), 'journal')
    expect(habitState(d, j, day(1))).toBe('due') // ticked: counts
    expect(habitState(d, j, day(4))).toBe('optional') // Fri: 2 needed, 3 days left
    expect(habitState(d, j, day(5))).toBe('due') // Sat: 2 needed, 2 days left
    tick(d, day(5), 'journal')
    tick(d, day(6), 'journal')
    expect(habitState(d, j, day(4))).toBe('optional') // the week was met after all
    expect(habitWeekTally(d, j, MON, day(6))).toEqual({ done: 3, of: 3 })
  })

  it('streaks skip rest days; weekly habits count weeks', () => {
    const d = fresh()
    const gym = add(d, { id: 'gym', days: [0, 2, 4] })
    for (const i of [0, 2, 4]) tick(d, day(i), 'gym')
    expect(habitStreak(d, gym, day(6))).toEqual({ n: 3, unit: 'day' })
    const j = add(d, { id: 'journal', perWeek: 1 })
    tick(d, addDays(MON, -7), 'journal')
    tick(d, day(3), 'journal')
    expect(habitStreak(d, j, day(6))).toEqual({ n: 2, unit: 'week' })
  })

  it('every essential bonus only needs the habits meant for that day', () => {
    const d = fresh()
    d.habits = []
    add(d, { id: 'meds' })
    add(d, { id: 'gym', days: [0] })
    tick(d, day(1), 'meds') // Tue: gym rests
    expect(dayBonus(d, day(1)).parts.map((x) => x.label)).toEqual(['Every essential'])
  })

  it('old weekly care moves to once-a-week habits, with the day it was done', () => {
    const raw = JSON.parse(JSON.stringify(fresh())) as AppData
    raw.habits.push({ id: 'old', label: 'Old care', kind: 'weekly' })
    raw.weeks[MON] = { weekStart: MON, care: { old: day(5) } }
    const d = normalize(raw)
    const h = d.habits.find((x) => x.id === 'old')!
    expect(h).toMatchObject({ kind: 'daily', perWeek: 1 })
    expect(d.days[day(5)].habits.old).toBe(true)
    expect(d.weeks[MON].care.old).toBeUndefined()
    expect(normalize(JSON.parse(JSON.stringify(d))).days[day(5)].habits.old).toBe(true) // idempotent
  })
})

describe('fixes', () => {
  it('a day with only diet or water logged is not Missed', () => {
    const d = fresh()
    logDay(d, day(0), 'usual', { untick: true })
    d.days[day(0)].water = 4
    expect(dayOutcome(d, day(0), day(2))).not.toBe('missed')
  })
  it('weekly area targets ignore days planned ahead', () => {
    const d = fresh()
    d.templates = { weekday: [], weekend: [] }
    d.days[day(1)] = { date: day(1), blocks: [{ id: 'x', start: '09:00', end: '11:00', title: 'x', details: '', category: 'deep' }], statuses: {}, habits: {}, updatedAt: 1, custom: true }
    expect(autoFacetTargets(d, day(0)).deep).toBe(0)
    expect(autoFacetTargets(d, day(1)).deep).toBeGreaterThan(0)
  })
})
