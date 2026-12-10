import { describe, expect, it } from 'vitest'
import { fresh, logDay, MON, TUE, WED } from './helpers'
import { addDayBlock, copyMeals, ensureSnapshot, removeDayBlock, setDayOff, setDayResult } from '../dayLogic'
import { effectiveStatus, summarizeWeek } from '../stats'
import { habitStreak as streakOf } from '../habits'
import type { AppData } from '../../types'

const habitStreak = (d: AppData, id: string, date: string) => streakOf(d, d.habits.find((h) => h.id === id)!, date).n
import { computeProgress } from '../progress'
import { computeFacets } from '../insights'
import { mealState } from '../diet'
import { addDays } from '../time'

describe('travel and sick days', () => {
  it("don't count against the week: target scales, they aren't open days", () => {
    const d = fresh()
    setDayOff(d, MON, 'off')
    setDayOff(d, TUE, 'off')
    const s = summarizeWeek(d, MON, WED)
    expect(s.offDays).toBe(2)
    expect(s.target).toBe(Math.round((d.settings.targets.ceiling * 5) / 7))
    expect(s.remaining).toBe(5) // Wed–Sun
    expect(s.days[0].off).toBe('off')
  })
  it('unticked blocks are not misses, and areas skip the day', () => {
    const d = fresh()
    logDay(d, MON, 'usual', { untick: true })
    setDayOff(d, MON, 'off')
    const day = d.days[MON]
    expect(effectiveStatus(day, day.blocks[0].id)).toBeUndefined()
    expect(computeFacets(d, [day]).deep.plannedMin).toBe(0)
    expect(summarizeWeek(d, MON, TUE).days[0].result).toBe('neutral')
  })
  it('pause streaks instead of breaking them', () => {
    const d = fresh()
    logDay(d, MON, 'usual', { habits: ['meds'] })
    setDayOff(d, TUE, 'off')
    logDay(d, WED, 'light', { habits: ['meds'] })
    expect(computeProgress(d, addDays(WED, 1)).streak).toBe(2)
    expect(habitStreak(d, 'meds', WED)).toBe(2)
  })
  it("a missing meal log isn't 'skipped' on an off day", () => {
    const d = fresh()
    d.days[addDays(MON, -1)] = { date: addDays(MON, -1), blocks: [], statuses: {}, habits: {}, meals: { [d.mealPlan.slots[0].id]: { status: 'done' } }, updatedAt: 1 }
    setDayOff(d, MON, 'off')
    expect(mealState(d, MON, d.mealPlan.slots[0])).toBe('open')
  })
})

describe('habit streaks', () => {
  it('count days in a row; today only once ticked', () => {
    const d = fresh()
    for (const k of [MON, TUE]) logDay(d, k, 'light', { habits: ['steam'] })
    expect(habitStreak(d, 'steam', WED)).toBe(2) // not ticked yet today: still 2
    logDay(d, WED, 'light', { habits: ['steam'] })
    expect(habitStreak(d, 'steam', WED)).toBe(3)
    expect(habitStreak(d, 'brush', WED)).toBe(0)
  })
})

describe('quick-add blocks', () => {
  const walk = { id: 'adhoc-1', start: '18:00', end: '18:30', title: 'Walk', details: '', category: 'fitness' }
  it('add to this day only, sorted, ticked, and survive a verdict', () => {
    const d = fresh()
    addDayBlock(d, MON, walk, 'completed')
    const day = d.days[MON]
    expect(day.blocks.find((b) => b.id === 'adhoc-1')?.adhoc).toBe(true)
    expect(d.templates.weekday.some((b) => b.id === 'adhoc-1')).toBe(false)
    const starts = day.blocks.map((b) => b.start)
    expect([...starts].sort()).toEqual(starts)
    setDayResult(d, MON, 'missed')
    expect(d.days[MON].blocks.some((b) => b.id === 'adhoc-1')).toBe(true)
    expect(d.days[MON].statuses['adhoc-1']).toBe('completed')
    expect(computeFacets(d, [d.days[MON]]).fitness.doneMin).toBe(30)
    removeDayBlock(d, MON, 'adhoc-1')
    expect(d.days[MON].blocks.some((b) => b.id === 'adhoc-1')).toBe(false)
  })
})

describe('repeat yesterday', () => {
  it("copies yesterday's meal choices without overwriting today's", () => {
    const d = fresh()
    const [a, b] = d.mealPlan.slots
    d.days[MON] = { date: MON, blocks: [], statuses: {}, habits: {}, meals: { [a.id]: { status: 'done' }, [b.id]: { status: 'done' } }, updatedAt: 1 }
    d.days[TUE] = { date: TUE, blocks: [], statuses: {}, habits: {}, meals: { [b.id]: { status: 'skipped' } }, updatedAt: 1 }
    copyMeals(d, MON, TUE)
    expect(d.days[TUE].meals![a.id].status).toBe('done')
    expect(d.days[TUE].meals![b.id].status).toBe('skipped')
  })
})

describe('your own plan for a day', () => {
  it('edits stay when you switch to Light; clear starts from scratch; reset goes back to the routine', async () => {
    const { editDayBlock, clearDayBlocks, resetDayToRoutine, setDayBlocks } = await import('../dayLogic')
    const d = fresh()
    ensureSnapshot(d, MON)
    const office = d.days[MON].blocks.find((b) => b.title === 'Office')!
    editDayBlock(d, MON, { ...office, end: '18:00' })
    expect(d.days[MON].custom).toBe(true)
    expect(d.templates.weekday.find((b) => b.title === 'Office')!.end).toBe('17:00')
    ensureSnapshot(d, MON) // your plan for the day stays
    expect(d.days[MON].blocks.find((b) => b.title === 'Office')!.end).toBe('18:00')

    clearDayBlocks(d, MON)
    expect(d.days[MON].blocks).toEqual([])
    addDayBlock(d, MON, { id: 'a1', start: '09:00', end: '10:00', title: 'Hospital', details: '', category: 'health' })
    expect(d.days[MON].blocks.map((b) => b.title)).toEqual(['Hospital'])

    setDayBlocks(d, MON, [])
    resetDayToRoutine(d, MON)
    expect(d.days[MON].custom).toBeUndefined()
    expect(d.days[MON].blocks.length).toBe(d.templates.weekday.length)
  })
})
