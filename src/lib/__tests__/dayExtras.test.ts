import { describe, expect, it } from 'vitest'
import { fresh, logDay, MON, TUE, WED } from './helpers'
import { addDayBlock, applyDayMode, copyMeals, removeDayBlock, setDayOff } from '../dayLogic'
import { effectiveStatus, habitStreak, nonMissStreak, summarizeWeek } from '../stats'
import { computeFacets } from '../insights'
import { mealState } from '../diet'
import { addDays } from '../time'

describe('travel and sick days', () => {
  it("don't count against the week: target scales, they aren't open days", () => {
    const d = fresh()
    setDayOff(d, MON, 'travel')
    setDayOff(d, TUE, 'sick')
    const s = summarizeWeek(d, MON, WED)
    expect(s.offDays).toBe(2)
    expect(s.target).toBe(Math.round((d.settings.targets.ceiling * 5) / 7))
    expect(s.remaining).toBe(5) // Wed–Sun
    expect(s.days[0].off).toBe('travel')
  })
  it('clear the mode, unticked blocks are not misses, and areas skip the day', () => {
    const d = fresh()
    logDay(d, MON, 'ceiling', { untick: true })
    setDayOff(d, MON, 'sick')
    const day = d.days[MON]
    expect(day.mode).toBeUndefined()
    expect(effectiveStatus(day, day.blocks[0].id)).toBeUndefined()
    expect(computeFacets(d, [day]).deep.plannedMin).toBe(0)
    // Picking a mode again clears the off day
    applyDayMode(d, MON, 'floor')
    expect(d.days[MON].off).toBeUndefined()
  })
  it('pause streaks instead of breaking them', () => {
    const d = fresh()
    logDay(d, MON, 'ceiling', { habits: ['meds'] })
    setDayOff(d, TUE, 'travel')
    logDay(d, WED, 'floor', { habits: ['meds'] })
    expect(nonMissStreak(d, WED).current).toBe(2)
    expect(habitStreak(d, 'meds', WED)).toBe(2)
  })
  it("a missing meal log isn't 'skipped' on an off day", () => {
    const d = fresh()
    d.days[addDays(MON, -1)] = { date: addDays(MON, -1), blocks: [], statuses: {}, habits: {}, meals: { [d.mealPlan.slots[0].id]: { status: 'done' } }, updatedAt: 1 }
    setDayOff(d, MON, 'sick')
    expect(mealState(d, MON, d.mealPlan.slots[0])).toBe('open')
  })
})

describe('habit streaks', () => {
  it('count days in a row; today only once ticked', () => {
    const d = fresh()
    for (const k of [MON, TUE]) logDay(d, k, 'floor', { habits: ['steam'] })
    expect(habitStreak(d, 'steam', WED)).toBe(2) // not ticked yet today: still 2
    logDay(d, WED, 'floor', { habits: ['steam'] })
    expect(habitStreak(d, 'steam', WED)).toBe(3)
    expect(habitStreak(d, 'brush', WED)).toBe(0)
  })
})

describe('quick-add blocks', () => {
  const walk = { id: 'adhoc-1', start: '18:00', end: '18:30', title: 'Walk', details: '', category: 'fitness' }
  it('add to this day only, sorted, ticked, and survive a mode change', () => {
    const d = fresh()
    addDayBlock(d, MON, walk, 'completed')
    const day = d.days[MON]
    expect(day.blocks.find((b) => b.id === 'adhoc-1')?.adhoc).toBe(true)
    expect(d.templates['weekday-ceiling'].some((b) => b.id === 'adhoc-1')).toBe(false)
    const starts = day.blocks.map((b) => b.start)
    expect([...starts].sort()).toEqual(starts)
    applyDayMode(d, MON, 'miss')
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
  it('edits stay when you pick a mode; clear starts from scratch; reset goes back to the routine', async () => {
    const { editDayBlock, clearDayBlocks, resetDayToRoutine, setDayBlocks } = await import('../dayLogic')
    const d = fresh()
    applyDayMode(d, MON, 'ceiling')
    const office = d.days[MON].blocks.find((b) => b.title === 'Office')!
    editDayBlock(d, MON, { ...office, end: '18:00' })
    expect(d.days[MON].custom).toBe(true)
    expect(d.templates['weekday-ceiling'].find((b) => b.title === 'Office')!.end).toBe('17:00')
    applyDayMode(d, MON, 'floor') // your plan for the day stays
    expect(d.days[MON].blocks.find((b) => b.title === 'Office')!.end).toBe('18:00')
    expect(d.days[MON].mode).toBe('floor')

    clearDayBlocks(d, MON)
    expect(d.days[MON].blocks).toEqual([])
    addDayBlock(d, MON, { id: 'a1', start: '09:00', end: '10:00', title: 'Hospital', details: '', category: 'health' })
    expect(d.days[MON].blocks.map((b) => b.title)).toEqual(['Hospital'])

    setDayBlocks(d, MON, [])
    resetDayToRoutine(d, MON)
    expect(d.days[MON].custom).toBeUndefined()
    expect(d.days[MON].blocks.length).toBe(d.templates['weekday-floor'].length)
  })
})
