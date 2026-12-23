import { describe, expect, it } from 'vitest'
import { addDays } from '../../../supabase/functions/_shared/rules.ts'
import { closeDay, toggleHabit } from '../dayLogic'
import { blockSlipping, habitsSlipping, oneThing, timeSplit, trend, weekSummary } from '../week'
import { FRI, MON, SUN, THU, TUE, WED, fresh, idOf, logDay } from './helpers'
import type { AppData } from '../../types'

const now = { date: FRI, minutes: 600 }
/** Close a weekday giving family this many minutes (planned 90) */
const familyDay = (d: AppData, date: string, family: number) => {
  logDay(d, date)
  closeDay(d, date, { minutes: { [idOf(d, date, 'Bunny Time')]: family }, habits: d.habits.map((h) => h.id) })
}
const week = (d: AppData, ws: string, family: number, days = 5) => {
  for (let i = 0; i < days; i++) familyDay(d, addDays(ws, i), family)
}

describe('one week', () => {
  it('counts closed days only and averages over them', () => {
    const d = fresh()
    familyDay(d, MON, 90)
    familyDay(d, TUE, 150)
    familyDay(d, WED, 60)
    const w = weekSummary(d, MON, now)
    expect(w.days).toHaveLength(7)
    expect(w).toMatchObject({ counted: 4, logged: 3, productive: 3, balanced: 2 }) // Thursday was missed
    expect(w.areas.family).toMatchObject({ avg: 100, gap: -20, floor: 120, ceiling: 240 })
  })
  it('an unfinished today does not pull the averages down', () => {
    const d = fresh()
    familyDay(d, MON, 120)
    const before = weekSummary(d, MON, now).areas.family.avg
    logDay(d, FRI, {}, [])
    d.days[FRI].confirmed = undefined
    d.days[FRI].statuses = {}
    expect(weekSummary(d, MON, now).areas.family.avg).toBe(before)
  })
  it('days off never count', () => {
    const d = fresh()
    familyDay(d, MON, 120)
    logDay(d, TUE)
    d.days[TUE].off = 'off'
    expect(weekSummary(d, MON, { date: WED, minutes: 0 })).toMatchObject({ counted: 1, logged: 1 })
  })
  it('an empty week has no averages', () => {
    const w = weekSummary(fresh(), MON, now)
    expect(w).toMatchObject({ counted: 0, logged: 0 })
    expect(w.areas).toEqual({})
  })
})

describe('five weeks', () => {
  const weeks = [-28, -21, -14, -7].map((n) => addDays(MON, n))
  it('improving, with the area that got closer named', () => {
    const d = fresh()
    weeks.forEach((ws) => week(d, ws, 30))
    week(d, MON, 120, 4)
    const t = trend(d, MON, now)
    expect(t.weeks).toHaveLength(5)
    expect(t.overall).toBe('improving')
    expect(t.areas.find((a) => a.id === 'family')).toMatchObject({ state: 'on target' })
    expect(t.areas.find((a) => a.id === 'fitness')).toMatchObject({ state: 'steady' }) // always over by the same
  })
  it('slipping when an area moves 15m or more away', () => {
    const d = fresh()
    weeks.forEach((ws) => week(d, ws, 120))
    week(d, MON, 30, 4)
    const t = trend(d, MON, now)
    expect(t.overall).toBe('slipping')
    expect(t.areas.find((a) => a.id === 'family')).toMatchObject({ state: 'slipping', now: { avg: 30, gap: -90 } })
  })
  it('says there is nothing to compare yet instead of guessing', () => {
    const d = fresh()
    week(d, MON, 90, 4)
    expect(trend(d, MON, now).overall).toBeNull()
    expect(trend(d, MON, now).areas.every((a) => a.state === null || a.state === 'on target')).toBe(true)
    // one earlier day is not a baseline either
    familyDay(d, addDays(MON, -7), 90)
    expect(trend(d, MON, now).overall).toBeNull()
  })
  it('blank weeks in between are skipped', () => {
    const d = fresh()
    week(d, weeks[0], 30)
    week(d, MON, 120, 4)
    expect(trend(d, MON, now).overall).toBe('improving')
  })
})

describe('what to do about it', () => {
  it('one thing: the largest gap', () => {
    const d = fresh()
    week(d, MON, 30, 4)
    expect(oneThing(weekSummary(d, MON, now))).toEqual({ id: 'family', gap: -90 })
    expect(oneThing(weekSummary(fresh(), MON, now))).toBeNull()
  })
  it('habits under 60% this week, lowest first, at most three', () => {
    const d = fresh()
    for (const [i, date] of [MON, TUE, WED, THU].entries()) logDay(d, date, {}, i < 1 ? ['meds', 'steam', 'brush'] : i < 2 ? ['meds', 'steam'] : ['meds'])
    const s = habitsSlipping(d, MON, { date: SUN, minutes: 0 })
    expect(s).toHaveLength(3)
    expect(s.map((x) => x.habit.id)).not.toContain('meds')
    expect(s[0]).toMatchObject({ done: 0 })
    expect(habitsSlipping(fresh(), MON, now)).toEqual([])
  })
})

describe('days with nothing planned', () => {
  it('an untouched past day with no blocks is not a miss', () => {
    const d = fresh()
    d.templates.weekend = []
    week(d, MON, 120)
    const w = weekSummary(d, MON, { date: addDays(MON, 7), minutes: 0 })
    expect(w.days.slice(5).map((e) => e.result)).toEqual(['none', 'none'])
    expect(w.counted).toBe(5)
  })
})

describe('only closed days with a balance count toward the averages', () => {
  const later = { date: addDays(MON, 7), minutes: 0 }
  it('an empty weekend with a habit ticked does not drag the week down', () => {
    const d = fresh()
    d.templates.weekend = []
    week(d, MON, 90)
    const before = weekSummary(d, MON, later)
    for (const n of [5, 6]) toggleHabit(d, addDays(MON, n), 'meds')
    const w = weekSummary(d, MON, later)
    expect(w.areas).toEqual(before.areas)
    expect(w).toMatchObject({ logged: 5, judged: 5, balanced: before.balanced })
  })
  it('nor does a day left open, or one where everything was missed', () => {
    const d = fresh()
    week(d, MON, 90, 3)
    const before = weekSummary(d, MON, later).areas
    toggleHabit(d, THU, 'meds')
    logDay(d, FRI)
    closeDay(d, FRI, { minutes: Object.fromEntries(d.days[FRI].blocks.map((b) => [b.id, 0])), habits: [] })
    const w = weekSummary(d, MON, later)
    expect(w.areas).toEqual(before)
    expect(w.logged).toBe(3)
    expect(w.counted).toBeGreaterThan(3) // they still count as days that were not balanced
    expect(w.judged).toBe(w.counted)
  })
})

describe('a block you keep skipping', () => {
  const skips = (missedOf: number, total: number) => {
    const d = fresh()
    for (let i = 0; i < total; i++) logDay(d, addDays(MON, -7 + i), i < missedOf ? { Reading: 0 } : undefined)
    return d
  }
  it('is named with how often you kept it, so you can move, shorten or drop it', () => {
    expect(blockSlipping(skips(4, 5), now)).toMatchObject({ title: 'Reading', kept: 1, of: 5 })
  })
  it('is not raised on little history, or when you keep it often enough', () => {
    expect(blockSlipping(skips(4, 4), now)).toBeNull()
    expect(blockSlipping(skips(2, 5), now)).toBeNull()
  })
  it('is not raised once it has left the routine', () => {
    const d = skips(4, 5)
    d.templates.weekday = d.templates.weekday.filter((b) => b.title !== 'Reading')
    d.templates.weekend = d.templates.weekend.filter((b) => b.title !== 'Reading')
    expect(blockSlipping(d, now)).toBeNull()
  })
})

describe('where the time went', () => {
  it('an average closed day, areas first, then the biggest other block by name', () => {
    const d = fresh()
    familyDay(d, MON, 90)
    familyDay(d, TUE, 150)
    logDay(d, WED, {}, [])
    d.days[WED].confirmed = undefined // still open: not counted
    d.days[WED].draft = true
    const split = timeSplit(d, MON, now)
    expect(split.slice(0, 3).map((p) => p.area)).toEqual(d.settings.lifeAreas!.slice(0, 3).map((a) => a.id))
    expect(split.find((p) => p.area === 'family')).toEqual({ area: 'family', minutes: 120 })
    expect(split[3]).toEqual({ area: null, title: 'Office', minutes: 360 })
    expect(split[4]).toMatchObject({ area: null, minutes: expect.any(Number) })
    expect(split[4].title).toBeUndefined()
    expect(split).toHaveLength(5)
  })
  it('leaves out what got no time, and is empty without a closed day', () => {
    const d = fresh()
    logDay(d, MON, { 'Bunny Time': 0, Office: 0 })
    const split = timeSplit(d, MON, now)
    expect(split.map((p) => p.area)).not.toContain('family')
    expect(split.map((p) => p.title)).not.toContain('Office')
    expect(timeSplit(fresh(), MON, now)).toEqual([])
  })
})
