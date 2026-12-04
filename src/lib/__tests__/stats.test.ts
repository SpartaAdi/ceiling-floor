import { describe, expect, it } from 'vitest'
import { blockReport, blockScore, breakdown, classifyWeek, effectiveStatus, monthGrid, rangeFor, strongest, summarizeWeek, weakest } from '../stats'
import { FRI, MON, SAT, SUN, THU, TUE, WED, fresh, logDay } from './helpers'
import { setDayLight, setDayPass, setDayResult } from '../dayLogic'
import { addDays, toKey } from '../time'

const T = { ceiling: 5, floor: 2, miss: 0 }

describe('classifyWeek (spec rules)', () => {
  it.each([
    [5, 0, 'green'],
    [7, 0, 'green'],
    [4, 0, 'amber'],
    [3, 1, 'amber'],
    [5, 1, 'amber'],
    [3, 0, 'amber'],
    [2, 0, 'red'],
    [0, 0, 'red'],
    [4, 2, 'red'],
    [6, 2, 'red'],
  ] as const)('%i productive + %i missed → %s', (c, m, want) => {
    expect(classifyWeek(c, m, T)).toBe(want)
  })
})

describe('summarizeWeek: productive days + forecast', () => {
  it('starts the week on track for Green', () => {
    const d = fresh()
    logDay(d, addDays(MON, -1), 'usual') // tracking started before this week
    const s = summarizeWeek(d, MON, MON)
    expect(s.remaining).toBe(7)
    expect(s.projected).toBe('green')
    expect(s.forecast).toBe('5 more productive days for Green')
  })
  it('a fully ticked usual day is Productive; an empty past day is Missed', () => {
    const d = fresh()
    logDay(d, MON, 'usual')
    const s = summarizeWeek(d, MON, WED)
    expect(s.days[0].result).toBe('productive')
    expect(s.days[0].score).toBe(91) // all time done, essentials not ticked (25% of Fitness & Care)
    expect(s.days[1].result).toBe('missed') // Tue: nothing ticked
    expect(s).toMatchObject({ productive: 1, missed: 1 })
  })
  it('today only counts once the day is over', () => {
    const d = fresh()
    logDay(d, MON, 'usual')
    const s = summarizeWeek(d, MON, MON)
    expect(s.days[0].result).toBeUndefined()
    expect(s.productive).toBe(0)
    expect(s.remaining).toBe(7)
  })
  it('one Miss makes Green impossible and points to Amber', () => {
    const d = fresh()
    logDay(d, MON, 'miss')
    const s = summarizeWeek(d, MON, TUE)
    expect(s.projected).toBe('amber')
    expect(s.forecast).toBe('3 more productive days for Amber')
    for (const k of [TUE, WED, THU]) logDay(d, k, 'usual')
    expect(summarizeWeek(d, MON, FRI).forecast).toBe('Amber secured • No more misses')
  })
  it('two Misses lock Red', () => {
    const d = fresh()
    logDay(d, MON, 'miss')
    logDay(d, TUE, 'miss')
    expect(summarizeWeek(d, MON, WED).forecast).toBe('Red locked • Finish strong')
  })
  it('reports a closed Green week; weekend passes are neutral and shrink the target', () => {
    const d = fresh()
    for (const k of [MON, TUE, WED, THU, FRI]) logDay(d, k, 'usual')
    setDayPass(d, SAT, 'light')
    setDayPass(d, SUN, 'break')
    const s = summarizeWeek(d, MON, addDays(SUN, 1))
    expect(s.offDays).toBe(2)
    expect(s.remaining).toBe(0)
    expect(s.actual).toBe('green')
    expect(s.forecast).toBe('Week closed • Green week')
  })
  it('says Green is secured after 5 productive days', () => {
    const d = fresh()
    for (const k of [MON, TUE, WED, THU, FRI]) logDay(d, k, 'usual')
    expect(summarizeWeek(d, MON, SAT).forecast).toBe('Green secured • Keep it going')
  })
  it('your own verdict wins over the automatic one', () => {
    const d = fresh()
    logDay(d, MON, 'usual', { untick: true, habits: ['meds'] })
    expect(summarizeWeek(d, MON, TUE).days[0].result).toBe('unproductive')
    setDayResult(d, MON, 'productive')
    expect(summarizeWeek(d, MON, TUE).days[0].result).toBe('productive')
  })
})

describe('block status + scores', () => {
  it('ticked blocks count; unticked ones are never assumed done', () => {
    const d = fresh()
    const day = logDay(d, MON, 'usual', { set: { Reading: 'missed', Gym: 'missed' } })
    expect(blockScore(day)).toEqual({ done: 11, total: 13 })
    delete day.statuses[day.blocks[0].id]
    // MON is in the past → an unticked block shows as missed and isn't counted
    expect(effectiveStatus(day, day.blocks[0].id)).toBe('missed')
    expect(blockScore(day)).toEqual({ done: 10, total: 13 })
    // today: still open (no status), and not counted as done either
    const today = toKey(new Date())
    const t = logDay(d, today, 'usual', { untick: true })
    expect(effectiveStatus(t, t.blocks[0].id)).toBeUndefined()
    expect(blockScore(t).done).toBe(0)
  })
  it('breakdown percentages', () => {
    const d = fresh()
    logDay(d, MON, 'usual')
    logDay(d, TUE, 'usual')
    logDay(d, WED, 'light')
    logDay(d, THU, 'miss')
    logDay(d, FRI, 'usual', { untick: true, habits: ['meds'] })
    // A fully ticked Light weekday still reaches 80 → productive
    expect(breakdown(d, [MON, FRI], SAT)).toMatchObject({ total: 5, productive: 3, unproductive: 1, missed: 1, pProductive: 60, pMissed: 20 })
  })
})

describe('block report', () => {
  it('counts red ticks and ignores days marked missed', () => {
    const d = fresh()
    logDay(d, MON, 'usual', { set: { Reading: 'missed' } })
    logDay(d, TUE, 'usual', { set: { Reading: 'missed' } })
    logDay(d, WED, 'usual')
    logDay(d, THU, 'miss')
    const rep = blockReport(Object.values(d.days))
    const reading = rep.find((r) => r.title === 'Reading')!
    expect(reading).toMatchObject({ done: 1, total: 3, pct: 33 })
    expect(weakest(rep)[0].title).toBe('Reading')
    expect(strongest(rep).every((r) => r.pct === 100)).toBe(true)
  })
  it('ignores one-off blocks once there is enough history', () => {
    const d = fresh()
    logDay(d, MON, 'usual')
    logDay(d, TUE, 'usual')
    logDay(d, WED, 'usual')
    logDay(d, SAT, 'light', { set: { 'Outing / Rest': 'missed' } }) // seen once
    expect(weakest(blockReport(Object.values(d.days))).map((r) => r.title)).not.toContain('Outing / Rest')
  })
})

describe('streaks and ranges', () => {
  it('builds ranges for timeframes', () => {
    const d = fresh()
    expect(rangeFor('week', d, WED)).toEqual([MON, WED])
    expect(rangeFor('month', d, WED)).toEqual(['2026-11-01', WED])
    expect(rangeFor('30d', d, WED)).toEqual([addDays(WED, -29), WED])
  })
  it('month grid starts on Monday and fills whole weeks', () => {
    const g = monthGrid('2026-11-05')
    expect(g.length % 7).toBe(0)
    expect(g.indexOf('2026-11-01')).toBe(6) // 1 Nov 2026 is a Sunday
    expect(g.filter(Boolean)).toHaveLength(30)
  })
})

describe('light days planned ahead', () => {
  it('show on the week bar without counting as logged', () => {
    const d = fresh()
    for (const k of [MON, TUE, WED]) logDay(d, k, 'usual')
    setDayLight(d, SAT, true)
    const s = summarizeWeek(d, MON, THU)
    expect(s.productive).toBe(3)
    expect(s.days.find((x) => x.key === SAT)).toMatchObject({ light: true, future: true, result: undefined })
  })
})
