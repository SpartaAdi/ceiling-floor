import { describe, expect, it } from 'vitest'
import { ensureSnapshot, setBlockDone, setDayOff, setDayPass, setDayResult } from '../dayLogic'
import { BONUS_XP, computeProgress, canUsePass, dayBonus, levelOf, streakXp, todayXp, xpFor } from '../progress'
import { dayOutcome, scoreDay } from '../score'
import { normalize } from '../../services/storageService'
import { amountChoices } from '../../components/DoneSheet'
import { addDays } from '../time'
import { FRI, MON, SAT, SUN, THU, TUE, WED, fresh, logDay } from './helpers'
import type { AppData } from '../../types'

const essentials = (d: AppData) => d.habits.filter((h) => h.kind === 'daily' && h.facet).map((h) => h.id)
const LATER = '2026-12-20'

describe('day score', () => {
  it('a fully ticked day with every essential scores 100 and is Productive', () => {
    const d = fresh()
    logDay(d, MON, 'usual', { habits: essentials(d) }).water = d.mealPlan.waterGlasses
    const s = scoreDay(d, MON, LATER)
    expect(s.score).toBe(100)
    expect(s.areas.reduce((a, x) => a + x.points, 0)).toBe(100)
    expect(s.result).toBe('productive')
    expect(s.areas.map((a) => a.id)).toEqual(['deep', 'fitness', 'family']) // Office and Chores are not scored
  })
  it('an empty past day is Missed; today stays open until something is ticked', () => {
    const d = fresh()
    expect(scoreDay(d, MON, TUE).result).toBe('missed')
    expect(dayOutcome(d, TUE, TUE)).toBeUndefined()
    expect(dayOutcome(d, WED, TUE)).toBeUndefined()
  })
  it('a good score is not Productive when one area falls below a third of its goal', () => {
    const d = fresh()
    logDay(d, MON, 'usual', { habits: essentials(d), set: { 'Bunny Time': 'missed' } })
    const s = scoreDay(d, MON, LATER)
    expect(s.score).toBeGreaterThanOrEqual(70)
    expect(s.short.map((a) => a.id)).toEqual(['family'])
    expect(s.result).toBe('unproductive')
    // Turn the minimum off and it counts
    d.settings.scoring = { threshold: 70, minShare: 0 }
    expect(scoreDay(d, MON, LATER).result).toBe('productive')
  })
  it('the bar is yours to set', () => {
    const d = fresh()
    logDay(d, MON, 'usual')
    expect(scoreDay(d, MON, LATER).result).toBe('productive') // 91
    d.settings.scoring = { threshold: 95, minShare: 1 / 3 }
    expect(scoreDay(d, MON, LATER).result).toBe('unproductive')
  })
  it('partly done blocks count only the minutes you did', () => {
    const d = fresh()
    const day = ensureSnapshot(d, MON)
    const sitting = day.blocks.find((b) => b.title === 'Evening Sitting')!
    setBlockDone(d, MON, sitting.id, 'completed', 30)
    expect(scoreDay(d, MON, LATER).areas.find((a) => a.id === 'deep')!.done).toBe(30)
    setBlockDone(d, MON, sitting.id, 'completed')
    expect(scoreDay(d, MON, LATER).areas.find((a) => a.id === 'deep')!.done).toBe(90)
  })
  it('your verdict overrides the numbers and is flagged as yours', () => {
    const d = fresh()
    logDay(d, MON, 'usual', { untick: true, habits: ['meds'] })
    setDayResult(d, MON, 'productive')
    const s = scoreDay(d, MON, LATER)
    expect(s).toMatchObject({ auto: 'unproductive', result: 'productive', overridden: true })
  })
  it('travel, sick, light-pass and break days are neutral; a cheat day keeps Eat right', () => {
    const d = fresh()
    setDayOff(d, MON, 'off')
    setDayPass(d, TUE, 'light')
    setDayPass(d, WED, 'break')
    for (const k of [MON, TUE, WED]) expect(dayOutcome(d, k, LATER)).toBe('neutral')
    logDay(d, THU, 'usual')
    const before = scoreDay(d, THU, LATER).score
    setDayPass(d, THU, 'cheat')
    expect(scoreDay(d, THU, LATER).score).toBeGreaterThan(before)
    expect(dayOutcome(d, THU, LATER)).toBe('productive') // cheat days still count
  })
})

describe('levels and ranks', () => {
  it('levels need 0, 40, 120, 240… XP', () => {
    expect([1, 2, 3, 4].map(xpFor)).toEqual([0, 40, 120, 240])
    expect(levelOf(0)).toBe(1)
    expect(levelOf(39)).toBe(1)
    expect(levelOf(40)).toBe(2)
    expect(levelOf(240)).toBe(4)
  })
  it('a streak multiplies XP: 10, 12, 15, 18, then 20 a day', () => {
    expect([1, 2, 3, 4, 5, 6, 30].map(streakXp)).toEqual([10, 12, 15, 18, 20, 20, 20])
  })
})

describe('progress', () => {
  it('each Productive day in a streak is worth more', () => {
    const d = fresh()
    for (let i = 0; i < 6; i++) logDay(d, addDays(MON, i), 'usual')
    const p = computeProgress(d, addDays(MON, 6))
    expect(p.streak).toBe(6)
    expect(p.daily.map((x) => x.xp).reverse()).toEqual([10, 12, 15, 18, 20, 20])
    expect(p.xp).toBe(95)
    expect(todayXp(d, addDays(MON, 6), p.streak)).toBe(0) // nothing ticked today yet
  })
  it('today is never counted yet; todayXp shows what it would add', () => {
    const d = fresh()
    logDay(d, MON, 'usual')
    expect(computeProgress(d, MON).xp).toBe(0)
    expect(todayXp(d, MON)).toBe(10)
  })
  it('Not productive gives +2 and resets the streak; the month\'s first miss is graced, the next costs 10', () => {
    const d = fresh()
    for (const k of [MON, TUE, WED]) logDay(d, k, 'usual')
    logDay(d, THU, 'usual', { untick: true, habits: ['meds'] })
    expect(computeProgress(d, FRI)).toMatchObject({ xp: 39, streak: 0, best: 3, level: 1 })
    // Fri and Sat left empty: Fri is covered by the grace miss, Sat costs 10
    logDay(d, SUN, 'usual')
    const p = computeProgress(d, addDays(SUN, 1))
    expect(p.daily.map((x) => x.xp)).toEqual([10, -10, 0, 2, 15, 12, 10])
    expect(p.xp).toBe(39)
    expect(p.events.some((e) => e.kind === 'grace')).toBe(true)
    expect(p.graceLeft).toBe(0)
  })
  it('neutral days keep the streak and cost nothing', () => {
    const d = fresh()
    logDay(d, MON, 'usual')
    setDayOff(d, TUE, 'off')
    logDay(d, WED, 'usual')
    expect(computeProgress(d, THU)).toMatchObject({ xp: 22, streak: 2 })
  })
  it('4 Productive days in a row earn a light pass; spending it ahead reserves it', () => {
    const d = fresh()
    for (const k of [MON, TUE, WED]) logDay(d, k, 'usual')
    expect(computeProgress(d, THU).light).toBe(0)
    logDay(d, THU, 'usual')
    const p = computeProgress(d, FRI)
    expect(p.light).toBe(1)
    expect(p.events.find((e) => e.kind === 'light')).toMatchObject({ date: THU })
    expect(canUsePass(p, 'light', SUN, FRI)).toBe(true)
    expect(canUsePass(p, 'light', addDays(MON, -7), FRI)).toBe(false) // too far back
    setDayPass(d, SUN, 'light')
    expect(computeProgress(d, FRI).light).toBe(0)
  })
  it('a light pass day keeps the streak going', () => {
    const d = fresh()
    for (const k of [MON, TUE, WED, THU]) logDay(d, k, 'usual')
    setDayPass(d, FRI, 'light')
    logDay(d, SAT, 'usual')
    expect(computeProgress(d, SUN)).toMatchObject({ streak: 5, light: 0 })
  })
  it('Eat right on 6 of 7 days unlocks a cheat day for the next 3 days', () => {
    const d = fresh()
    for (let i = 0; i < 6; i++) logDay(d, addDays(MON, i), 'usual', { habits: ['eatright'] })
    const p = computeProgress(d, addDays(MON, 6))
    expect(p.cheatUntil).toBe(addDays(MON, 8))
    expect(canUsePass(p, 'cheat', addDays(MON, 6), addDays(MON, 6))).toBe(true)
    // Expired after 3 days
    expect(computeProgress(d, addDays(MON, 9)).cheatUntil).toBeUndefined()
  })
  it('3 green weeks in a row earn a 2-day break', () => {
    const d = fresh()
    for (let w = 0; w < 3; w++) for (let i = 0; i < 7; i++) logDay(d, addDays(MON, w * 7 + i), 'usual')
    const p = computeProgress(d, addDays(SUN, 15))
    expect(p.breakDays).toBe(2)
    expect(p.breakUntil).toBe(addDays(SUN, 14 + 30))
  })
  it('a week with an uncovered miss is not green, so it breaks the run', () => {
    const d = fresh()
    for (let w = 0; w < 3; w++) for (let i = 0; i < 7; i++) if (!(w === 1 && i >= 5)) logDay(d, addDays(MON, w * 7 + i), 'usual')
    expect(computeProgress(d, addDays(SUN, 15)).breakDays).toBe(0) // week 2: Sat graced, Sun missed
  })
  it('one grace miss a month keeps your streak', () => {
    const d = fresh()
    for (let i = 0; i < 9; i++) logDay(d, addDays('2026-11-01', i), 'usual')
    // 2026-11-10 left empty → covered by grace
    logDay(d, '2026-11-11', 'usual')
    const p = computeProgress(d, '2026-11-12')
    expect(p.daily[1]).toMatchObject({ date: '2026-11-10', xp: 0, result: 'missed' })
    expect(p.graceLeft).toBe(0)
  })
})

describe('partial amounts', () => {
  it('offers half-hour steps below the full length, at most five', () => {
    expect(amountChoices(120)).toEqual([90, 60, 30])
    expect(amountChoices(90)).toEqual([60, 30])
    expect(amountChoices(60)).toEqual([30])
    expect(amountChoices(45)).toEqual([30])
    expect(amountChoices(360)).toEqual([330, 300, 270, 240, 210])
  })
})

describe('upgrading saved data', () => {
  const old = () => {
    const raw = JSON.parse(JSON.stringify(fresh()))
    delete raw.settings.areasVersion
    raw.days = {
      [MON]: { date: MON, mode: 'ceiling', blocks: [], statuses: {}, habits: {}, updatedAt: 1 },
      [TUE]: { date: TUE, mode: 'floor', blocks: [], statuses: {}, habits: {}, updatedAt: 1 },
      [WED]: { date: WED, mode: 'miss', blocks: [], statuses: {}, habits: {}, updatedAt: 1 },
      [SAT]: { date: SAT, plan: 'floor', blocks: [], statuses: {}, habits: {}, updatedAt: 1 },
    }
    raw.habits[0].facet = 'health'
    raw.goals = [{ id: 'g', facet: 'learning', title: 'Read', kind: 'hours', target: 3, period: 'week', createdAt: MON }]
    raw.settings.lifeAreas = [{ id: 'side', label: 'Side project', metric: 'hours', categories: ['relax'], color: '#22C55E', growth: true, icon: 'code' }]
    return raw
  }
  it('turns Ceiling / Floor / Miss days into the new model, keeping them as seen', () => {
    const d = normalize(old())
    expect(d.days[MON]).toMatchObject({ confirmed: true })
    expect(d.days[MON].mode).toBeUndefined()
    expect(d.days[TUE]).toMatchObject({ confirmed: true })
    expect(d.days[TUE].light).toBeUndefined() // the Light routine is gone
    expect(d.days[WED]).toMatchObject({ result: 'missed', confirmed: true })
    expect(d.days[SAT].light).toBeUndefined()
    expect(d.days[SAT].plan).toBeUndefined()
  })
  it('folds the old eight areas into the scored three; your own areas stay, unscored', () => {
    const d = normalize(old())
    expect(d.settings.areasVersion).toBe(2)
    expect(d.habits[0].facet).toBe('fitness')
    expect(d.goals[0].facet).toBe('deep')
    const areas = d.settings.lifeAreas!
    expect(areas.find((a) => a.id === 'side')).toMatchObject({ weight: 0, categories: ['relax'] })
    expect(areas.find((a) => a.id === 'family')!.categories).not.toContain('relax')
  })
  it('runs once: loading upgraded data again changes nothing', () => {
    const once = normalize(old())
    expect(normalize(JSON.parse(JSON.stringify(once)))).toEqual(JSON.parse(JSON.stringify(once)))
  })
})

describe('agreeing with a day', () => {
  it('an empty day you agree with (or change and change back) stays Missed', () => {
    const d = fresh()
    logDay(d, MON, 'usual') // tracking started
    setDayResult(d, TUE, undefined) // "Agree" on the morning card
    expect(scoreDay(d, TUE, WED)).toMatchObject({ auto: 'missed', result: 'missed' })
    setDayResult(d, TUE, 'productive')
    setDayResult(d, TUE, undefined)
    expect(scoreDay(d, TUE, WED).result).toBe('missed')
    expect(computeProgress(d, WED).daily[0]).toMatchObject({ date: TUE, xp: 0, result: 'missed' }) // the month's grace miss
  })
})

describe('before you started', () => {
  it('days before your first logged day have no result', () => {
    const d = fresh()
    expect(dayOutcome(d, MON, WED)).toBeUndefined() // nothing logged at all
    logDay(d, TUE, 'usual')
    expect(dayOutcome(d, MON, WED)).toBeUndefined()
    expect(dayOutcome(d, TUE, WED)).toBe('productive')
  })
})

describe('diet and water in the score', () => {
  it('each glass and each meal on plan adds a little; points add up to the score', () => {
    const d = fresh()
    logDay(d, MON, 'usual', { untick: true })
    const before = scoreDay(d, MON, LATER).score
    d.days[MON].water = 6
    const half = scoreDay(d, MON, LATER)
    const fit = half.areas.find((a) => a.id === 'fitness')!
    expect(fit.items.find((x) => x.id === 'water')!.credit).toBe(0.5)
    expect(half.score).toBeGreaterThan(before)
    const slot = d.mealPlan.slots[0]
    d.days[MON].meals = { [slot.id]: { status: 'done', optionIds: [slot.options[0].id] } }
    const meal = scoreDay(d, MON, LATER)
    expect(meal.areas.find((a) => a.id === 'fitness')!.items.find((x) => x.id === 'eatright')!.credit).toBeCloseTo(1 / d.mealPlan.slots.length)
    expect(meal.score).toBeGreaterThanOrEqual(half.score)
    expect(meal.areas.reduce((a, x) => a + x.points, 0)).toBe(meal.score)
    for (const a of meal.areas) expect(a.timePoints + a.essPoints).toBe(a.points)
  })
})


describe('completion bonuses (XP)', () => {
  it('every essential, the whole diet and the water target each add bonus XP', () => {
    const d = fresh()
    const day = logDay(d, MON, 'usual', { habits: essentials(d) })
    expect(dayBonus(d, MON).parts.map((x) => x.label)).toEqual(['Every essential'])
    day.water = d.mealPlan.waterGlasses
    day.meals = Object.fromEntries(d.mealPlan.slots.map((s) => [s.id, { status: 'done' as const, optionIds: [s.options[0].id] }]))
    expect(dayBonus(d, MON).xp).toBe(BONUS_XP.essentials + BONUS_XP.diet + BONUS_XP.water)
    const p = computeProgress(d, TUE)
    expect(p.daily[0].xp).toBe(streakXp(1) + 13)
  })
  it('a Missed day earns no bonus', () => {
    const d = fresh()
    const day = logDay(d, MON, 'miss')
    day.water = 12
    expect(todayXp(d, MON, 0)).toBe(0)
  })
})
