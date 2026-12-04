import { describe, expect, it } from 'vitest'
import { autoFacetTargets, facetOfCategory, facetTargets, fmtH } from '../facets'
import { buildInsights, computeFacets, growthHours, lifeScore, previousRange, weekdayProfile } from '../insights'
import { FRI, MON, THU, TUE, WED, fresh, logDay } from './helpers'
import { addDays } from '../time'

describe('facet mapping + targets', () => {
  it('maps categories to life areas', () => {
    expect(facetOfCategory('learning')).toBe('deep')
    expect(facetOfCategory('care')).toBe('fitness')
    expect(facetOfCategory('mind')).toBe('fitness')
    expect(facetOfCategory('relax')).toBe('family')
    // Neutral areas: tracked, never scored
    expect(facetOfCategory('work')).toBe('office')
    expect(facetOfCategory('meal')).toBe('chores')
  })
  it('derives weekly targets from the daily goals (5 weekdays + 2 weekend days)', () => {
    const d = fresh()
    expect(autoFacetTargets(d).deep).toBe(18.5) // 5 × 2h + 2 × 4.25h
    d.settings.facetTargets.deep = 15
    expect(facetTargets(d).deep).toBe(15)
  })
  it('formats hours', () => {
    expect(fmtH(2.5)).toBe('2.5h')
    expect(fmtH(3)).toBe('3h')
    expect(fmtH(1.04)).toBe('1h')
  })
})

describe('computeFacets', () => {
  it('credits done minutes per area and respects red ticks', () => {
    const d = fresh()
    logDay(d, MON, 'usual', { set: { Reading: 'missed', 'Evening Sitting': 'missed' }, habits: ['meds', 'brush', 'eatright'] })
    const f = computeFacets(d, Object.values(d.days))
    expect(f.deep.hours).toBe(1) // Morning Sitting only (Evening Sitting + Reading missed)
    expect(f.deep.blockPct).toBe(33) // 60 of 180 min
    expect(f.fitness.hours).toBe(6) // body, mind and care blocks
    expect(f.fitness.habitDone).toBe(3) // meds, brush, eat right
    expect(f.fitness.habitPossible).toBe(7)
    expect(f.office.hours).toBe(6)
    expect(growthHours(f)).toBeCloseTo(1 + 6)
  })
  it('credits green-ticked blocks even on a day marked missed', () => {
    const d = fresh()
    logDay(d, MON, 'miss')
    d.days[MON].statuses[d.days[MON].blocks.find((b) => b.title === 'Gym')!.id] = 'completed'
    const f = computeFacets(d, Object.values(d.days))
    expect(f.fitness.hours).toBe(2)
  })
  it('life score averages areas that have data', () => {
    const d = fresh()
    logDay(d, MON, 'usual')
    const s = lifeScore(computeFacets(d, Object.values(d.days)))
    expect(s).toBeGreaterThan(0)
    expect(s).toBeLessThanOrEqual(100)
  })
})

describe('previousRange', () => {
  it('shifts week by 7 days', () => expect(previousRange('week', [MON, WED])).toEqual([addDays(MON, -7), addDays(WED, -7)]))
  it('clamps month to previous month length', () => expect(previousRange('month', ['2026-03-01', '2026-03-31'])).toEqual(['2026-02-01', '2026-02-28']))
  it('shifts 30 days by its length', () => expect(previousRange('30d', ['2026-10-23', '2026-11-21'])).toEqual(['2026-09-23', '2026-10-22']))
  it('has none for all time', () => expect(previousRange('all', [MON, WED])).toBeNull())
})

describe('insights', () => {
  it('spots area gains and bottlenecks, and leaves neutral areas out', () => {
    const d = fresh()
    // previous week: lots of misses on deep work
    for (let i = 0; i < 5; i++) logDay(d, addDays(MON, -7 + i), 'light', { set: { 'Morning Sitting': 'missed', 'Evening Sitting': 'missed' } })
    // this week: ceiling days, reading often missed
    logDay(d, MON, 'usual', { set: { Reading: 'missed' }, energy: 5 })
    logDay(d, TUE, 'usual', { set: { Reading: 'missed' }, energy: 4 })
    logDay(d, WED, 'light', { energy: 2 })
    logDay(d, THU, 'light', { energy: 3 })
    logDay(d, FRI, 'usual', { energy: 4 })
    const cur = Object.values(d.days).filter((x) => x.date >= MON)
    const prev = Object.values(d.days).filter((x) => x.date < MON)
    const out = buildInsights({ data: d, days: cur, prevDays: prev, rangeDays: 5 })
    const titles = out.map((i) => i.title)
    expect(titles.some((t) => t.startsWith('Work & Growth up'))).toBe(true)
    expect(titles).toContain('Bottleneck • Reading')
    expect(titles.some((t) => t.startsWith('Office') || t.startsWith('Routine & Chores'))).toBe(false)
  })
  it('asks for more data when fewer than 3 days are logged', () => {
    const d = fresh()
    logDay(d, MON, 'usual')
    expect(buildInsights({ data: d, days: Object.values(d.days), prevDays: null, rangeDays: 1 })[0].title).toBe('Log a few more days')
  })
  it('weekday profile excludes sleep and averages completion', () => {
    const d = fresh()
    logDay(d, MON, 'usual', { set: { Office: 'missed' } })
    const p = weekdayProfile(Object.values(d.days))
    expect(p[0].pct).toBeLessThan(100)
    expect(p[1].pct).toBeNull()
  })
})
