import { describe, expect, it } from 'vitest'
import { ensureSnapshot, setBlockDone, setDayOff, setDayPass, setDayResult } from '../dayLogic'
import { computeProgress, canUsePass, levelOf, rankOf, todayXp, xpFor } from '../progress'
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
    logDay(d, MON, 'usual', { habits: essentials(d) })
    const s = scoreDay(d, MON, LATER)
    expect(s.score).toBe(100)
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
    setDayOff(d, MON, 'travel')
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
  it('ranks unlock grace misses', () => {
    expect(rankOf(1)).toMatchObject({ name: 'Starter', grace: 0 })
    expect(rankOf(5)).toMatchObject({ name: 'Steady', grace: 1 })
    expect(rankOf(12)).toMatchObject({ name: 'Consistent', grace: 2 })
    expect(rankOf(40)).toMatchObject({ name: 'Elite', grace: 3 })
  })
})

describe('progress', () => {
  it('Productive days earn XP (with a bonus for a high score) and build a streak', () => {
    const d = fresh()
    logDay(d, MON, 'usual') // 91 → 10 + 3
    logDay(d, TUE, 'usual', { habits: essentials(d) }) // 100 → 10 + 5
    const p = computeProgress(d, WED)
    expect(p.xp).toBe(28)
    expect(p.streak).toBe(2)
    expect(p.daily.map((x) => x.xp)).toEqual([15, 13])
  })
  it('today is never counted yet; todayXp shows what it would add', () => {
    const d = fresh()
    logDay(d, MON, 'usual')
    expect(computeProgress(d, MON).xp).toBe(0)
    expect(todayXp(d, MON)).toBe(13)
  })
  it('Not productive gives +2 and resets the streak; Missed costs 10; the comeback earns +5', () => {
    const d = fresh()
    for (const k of [MON, TUE, WED]) logDay(d, k, 'usual')
    logDay(d, THU, 'usual', { untick: true, habits: ['meds'] })
    expect(computeProgress(d, FRI)).toMatchObject({ xp: 41, streak: 0, best: 3, level: 2 })
    // Fri left empty → Missed, then Sat is a comeback
    logDay(d, SAT, 'usual')
    const p = computeProgress(d, SUN)
    expect(p.daily.map((x) => x.xp)).toEqual([18, -10, 2, 13, 13, 13])
    expect(p.xp).toBe(49)
    expect(p.events.some((e) => e.kind === 'comeback')).toBe(true)
    expect(p.events.some((e) => e.kind === 'level-down')).toBe(true) // 41 → 31 dropped back to level 1
  })
  it('neutral days keep the streak and cost nothing', () => {
    const d = fresh()
    logDay(d, MON, 'usual')
    setDayOff(d, TUE, 'sick')
    logDay(d, WED, 'usual')
    expect(computeProgress(d, THU)).toMatchObject({ xp: 26, streak: 2 })
  })
  it('5 Productive days in a row earn a light pass; spending it ahead reserves it', () => {
    const d = fresh()
    for (const k of [MON, TUE, WED, THU, FRI]) logDay(d, k, 'usual')
    const p = computeProgress(d, SAT)
    expect(p.light).toBe(1)
    expect(p.events[0]).toMatchObject({ kind: 'light', date: FRI })
    expect(canUsePass(p, 'light', SUN, SAT)).toBe(true)
    expect(canUsePass(p, 'light', addDays(MON, -7), SAT)).toBe(false) // too far back
    setDayPass(d, SUN, 'light')
    expect(computeProgress(d, SAT).light).toBe(0)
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
  it('3 weeks in a row with 5+ Productive days earn a 2-day break', () => {
    const d = fresh()
    for (let w = 0; w < 3; w++) for (let i = 0; i < 5; i++) logDay(d, addDays(MON, w * 7 + i), 'usual')
    const p = computeProgress(d, addDays(SUN, 15))
    expect(p.breakDays).toBe(2)
    expect(p.breakUntil).toBe(addDays(SUN, 14 + 30))
  })
  it('a grace miss at Steady rank covers one Missed day a month', () => {
    const d = fresh()
    // Reach level 5 (800 XP): plenty of productive days through October and November
    for (let i = 0; i < 70; i++) logDay(d, addDays('2026-09-01', i), 'usual')
    const before = computeProgress(d, '2026-11-10')
    expect(before.rank).toBe('Steady')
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
    expect(d.days[TUE]).toMatchObject({ light: true, confirmed: true })
    expect(d.days[WED]).toMatchObject({ result: 'missed', confirmed: true })
    expect(d.days[SAT]).toMatchObject({ light: true })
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
    expect(computeProgress(d, WED).daily[0]).toMatchObject({ date: TUE, xp: -10 })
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
