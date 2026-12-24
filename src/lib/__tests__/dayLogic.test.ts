import { describe, expect, it } from 'vitest'
import { blocksOf, evaluate, isLogged, suggestMove } from '../../../supabase/functions/_shared/rules.ts'
import { addDayBlock, applyMove, closeDay, closeMarks, copyBlocks, editDayBlock, ensureSnapshot, removeDayBlock, resetDayToRoutine, setDayOff, setDayResult, setMinutes, setSleep, toggleHabit } from '../dayLogic'
import { FRI, MON, SAT, TUE, fresh, idOf, logDay } from './helpers'

const clock = (date: string, minutes = 720) => ({ date, minutes })
const block = (id: string, start: string, end: string, category = 'deep') => ({ id, start, end, title: id, details: '', category })

describe('a day keeps its own copy of the routine', () => {
  it('editing the routine later does not change logged days', () => {
    const d = fresh()
    ensureSnapshot(d, MON)
    expect(d.days[MON].blocks).toHaveLength(13)
    d.templates.weekday[0].title = 'Changed'
    d.templates.weekday.pop()
    expect(d.days[MON].blocks[0].title).toBe('Morning Reset')
    expect(d.days[MON].blocks).toHaveLength(13)
    expect(ensureSnapshot(d, SAT).template).toBe('weekend')
  })
})

describe('marking blocks', () => {
  it('full time, part of it, more than planned, missed, and cleared', () => {
    const d = fresh()
    const id = ensureSnapshot(d, MON).blocks.find((b) => b.title === 'Gym')!.id
    setMinutes(d, MON, id, 120)
    expect(d.days[MON]).toMatchObject({ statuses: { [id]: 'completed' }, draft: true })
    expect(d.days[MON].minutes).toBeUndefined()
    setMinutes(d, MON, id, 150)
    expect(d.days[MON].minutes).toEqual({ [id]: 150 })
    setMinutes(d, MON, id, 999)
    expect(d.days[MON].minutes).toEqual({ [id]: 300 }) // 3h more at most
    setMinutes(d, MON, id, null)
    expect(d.days[MON].statuses[id]).toBe('missed')
    expect(d.days[MON].minutes).toBeUndefined()
    setMinutes(d, MON, id, undefined)
    expect(d.days[MON].statuses[id]).toBeUndefined()
  })
  it('fixing a day from before this version does not reopen it', () => {
    const d = fresh()
    d.days[MON] = { date: MON, blocks: [block('a', '09:00', '10:00')], statuses: { a: 'completed' }, habits: {}, updatedAt: 1 }
    setMinutes(d, MON, 'a', 30)
    toggleHabit(d, MON, 'meds')
    expect(d.days[MON].draft).toBeUndefined()
    expect(d.days[MON].habits.meds).toBe(true)
    expect(d.days[MON].updatedAt).toBeGreaterThan(1)
  })
})

describe('close the day', () => {
  it('everything done except the exceptions; the day is final', () => {
    const d = fresh()
    const blocks = ensureSnapshot(d, MON).blocks
    const id = (t: string) => blocks.find((b) => b.title === t)!.id
    closeDay(d, MON, { minutes: { [id('Bunny Time')]: 60, [id('Gym')]: 150, [id('Reading')]: 0 }, habits: ['meds'] })
    const day = d.days[MON]
    expect(day.confirmed).toBe(true)
    expect(day.draft).toBeUndefined()
    expect(day.minutes).toEqual({ [id('Bunny Time')]: 60, [id('Gym')]: 150 })
    expect(day.statuses[id('Reading')]).toBe('missed')
    expect(Object.keys(day.statuses)).toHaveLength(13)
    expect(day.habits).toEqual({ meds: true })
    expect(evaluate(d, MON, clock(MON)).closed).toBe(true)
  })
  it('closing again can take a habit back', () => {
    const d = fresh()
    logDay(d, MON)
    closeDay(d, MON, { minutes: {}, habits: ['meds'] })
    expect(Object.keys(d.days[MON].habits)).toEqual(['meds'])
  })
  it('ticks of a habit you deleted since stay in history', () => {
    const d = fresh()
    logDay(d, MON)
    d.days[MON].habits.gone = true
    closeDay(d, MON, { minutes: {}, habits: ['meds'] })
    expect(d.days[MON].habits).toEqual({ gone: true, meds: true })
  })
})

describe('copy a day', () => {
  it('chosen blocks arrive unticked, marked ones stay, overlaps are skipped', () => {
    const d = fresh()
    logDay(d, MON)
    ensureSnapshot(d, TUE)
    setMinutes(d, TUE, idOf(d, TUE, 'Gym'), 60)
    const ids = d.days[MON].blocks.filter((b) => ['Gym Prep', 'Gym', 'Morning Sitting'].includes(b.title)).map((b) => b.id)
    expect(copyBlocks(d, MON, TUE, ids)).toBe(2)
    expect(d.days[TUE].blocks.map((b) => b.title)).toEqual(['Gym Prep', 'Gym', 'Morning Sitting'])
    expect(Object.values(d.days[TUE].statuses)).toEqual(['completed'])
    expect(Object.values(d.days[TUE].minutes!)).toEqual([60])
    expect(ids).not.toContain(d.days[TUE].blocks[0].id) // copies are new blocks
  })
  it('fills an empty weekend, and never changes the day it came from', () => {
    const d = fresh()
    d.templates.weekend = []
    logDay(d, FRI)
    const before = structuredClone(d.days[FRI])
    expect(copyBlocks(d, FRI, SAT, before.blocks.map((b) => b.id))).toBe(13)
    expect(d.days[SAT].statuses).toEqual({})
    expect(d.days[FRI]).toEqual(before)
  })
  it('a day never opened copies its routine', () => {
    const d = fresh()
    expect(copyBlocks(d, MON, SAT, d.templates.weekday.slice(0, 2).map((b) => b.id))).toBe(2)
  })
})

describe('rebalance', () => {
  it('shifts the block next door', () => {
    const d = fresh()
    const [into, from] = ['Bunny Time', 'Evening Sitting'].map((t) => ensureSnapshot(d, MON).blocks.find((b) => b.title === t)!)
    applyMove(d, MON, { to: 'family', from, into, minutes: 30 })
    expect(d.days[MON].blocks.find((b) => b.title === 'Bunny Time')).toMatchObject({ start: '18:00', end: '20:00' })
    expect(d.days[MON].blocks.find((b) => b.title === 'Evening Sitting')).toMatchObject({ start: '20:00', end: '21:00' })
    expect(d.days[MON].custom).toBe(true)
  })
  it('pulls a later neighbour earlier, or adds a block when there is none', () => {
    const d = fresh()
    d.days[MON] = { date: MON, custom: true, blocks: [block('w', '20:00', '22:00'), block('f', '22:00', '23:59', 'family')], statuses: {}, habits: {}, updatedAt: 1 }
    const [w, f] = structuredClone(d.days[MON].blocks)
    applyMove(d, MON, { to: 'family', from: w, into: f, minutes: 15 })
    expect(d.days[MON].blocks).toMatchObject([{ end: '21:45' }, { start: '21:45', end: '23:59' }])
    applyMove(d, MON, { to: 'fitness', from: structuredClone(d.days[MON].blocks[0]), minutes: 30 })
    expect(d.days[MON].blocks).toMatchObject([{ id: 'w', end: '21:15' }, { title: 'Time for Body & Mind', start: '21:15', end: '21:45', category: 'fitness' }, { id: 'f' }])
  })
})

describe('rebalance with a block that runs past midnight', () => {
  /** Follows the suggestion for a day with these blocks, seen at 5 pm */
  const follow = (...blocks: ReturnType<typeof block>[]) => {
    const d = fresh()
    d.days[MON] = { date: MON, custom: true, blocks, statuses: {}, habits: {}, updatedAt: 1 }
    const move = suggestMove(d, MON, { date: MON, minutes: 1020 })
    if (move) applyMove(d, MON, structuredClone(move))
    return { move, blocks: d.days[MON].blocks }
  }
  it('gives the start of it, so the new block is this evening and not last night', () => {
    const { move, blocks } = follow(block('w', '21:00', '02:00'), block('x', '08:00', '10:00', 'fitness'))
    expect(move).toMatchObject({ to: 'family', minutes: 120 })
    expect(blocks).toMatchObject([{ id: 'x' }, { category: 'family', start: '21:00', end: '23:00' }, { id: 'w', start: '23:00', end: '02:00' }])
  })
  it('never pushes what is left of it past midnight', () => {
    const { move, blocks } = follow(block('f', '22:00', '23:00', 'family'), block('w', '23:00', '03:00'), block('x', '08:00', '10:00', 'fitness'))
    expect(move).toMatchObject({ to: 'family', minutes: 45 })
    expect(blocks).toMatchObject([{ id: 'x' }, { id: 'f', end: '23:45' }, { id: 'w', start: '23:45', end: '03:00' }])
  })
  it('keeps the end of it when that is still today', () => {
    const { blocks } = follow(block('w', '20:00', '00:30'), block('x', '08:00', '10:00', 'fitness'))
    expect(blocks).toMatchObject([{ id: 'x' }, { id: 'w', start: '20:00', end: '22:30' }, { category: 'family', start: '22:30', end: '00:30' }])
  })
})

describe('day edits', () => {
  it('add, change, remove, and back to the routine; habits stay', () => {
    const d = fresh()
    addDayBlock(d, MON, block('mine', '05:05', '05:10'))
    expect(d.days[MON].blocks[1].id).toBe('mine')
    editDayBlock(d, MON, block('mine', '23:00', '23:30'))
    expect(d.days[MON].blocks.at(-1)!.id).toBe('mine')
    setMinutes(d, MON, 'mine', 30)
    removeDayBlock(d, MON, 'mine')
    expect(d.days[MON].blocks).toHaveLength(13)
    expect(d.days[MON].statuses.mine).toBeUndefined()
    for (const b of [...d.days[MON].blocks]) removeDayBlock(d, MON, b.id)
    expect(ensureSnapshot(d, MON).blocks).toEqual([]) // cleared by you: stays empty
    toggleHabit(d, MON, 'meds')
    resetDayToRoutine(d, MON)
    expect(d.days[MON].blocks).toHaveLength(13)
    expect(d.days[MON].habits.meds).toBe(true)
  })
  it('a day off, and back, also for old light and break passes', () => {
    const d = fresh()
    setDayOff(d, MON, true)
    expect(evaluate(d, MON, clock(TUE)).result).toBe('off')
    d.days[MON].pass = 'light'
    setDayOff(d, MON, false)
    expect(evaluate(d, MON, clock(TUE)).off).toBe(false)
  })
  it('your own verdict, and back to automatic; it does not close the day', () => {
    const d = fresh()
    setDayResult(d, MON, 'productive')
    expect(evaluate(d, MON, clock(MON))).toMatchObject({ result: 'productive', changed: true, closed: false })
    setDayResult(d, MON, undefined)
    expect(d.days[MON].result).toBeUndefined()
  })
})

describe('what Close the day starts from', () => {
  const now = { date: FRI, minutes: 1290 }
  const touched = { minutes: {}, habits: {} }
  it('an open day starts as all done, keeping what was marked', () => {
    const d = fresh()
    ensureSnapshot(d, FRI)
    setMinutes(d, FRI, idOf(d, FRI, 'Gym'), null)
    setMinutes(d, FRI, idOf(d, FRI, 'Bunny Time'), 60)
    const m = closeMarks(d, FRI, now, touched)
    expect(m.minutes[idOf(d, FRI, 'Gym')]).toBe(0)
    expect(m.minutes[idOf(d, FRI, 'Bunny Time')]).toBe(60)
    expect(m.minutes[idOf(d, FRI, 'Reading')]).toBe(30)
    expect(m.habits).toContain('meds')
  })
  it('a closed day starts as it is: what was never ticked stays not done', () => {
    const d = fresh()
    ensureSnapshot(d, MON)
    setMinutes(d, MON, idOf(d, MON, 'Reading'), 30)
    delete d.days[MON].draft // as the previous version saved it
    const before = evaluate(d, MON, now)
    const m = closeMarks(d, MON, now, touched)
    expect(m.minutes[idOf(d, MON, 'Gym')]).toBe(0)
    expect(m.habits).toEqual([])
    closeDay(d, MON, m)
    expect(evaluate(d, MON, now)).toMatchObject({ score: before.score, result: before.result, use: before.use })
  })
  it('your changes sit on top of whatever the day holds now', () => {
    const d = fresh()
    ensureSnapshot(d, FRI)
    const mine = { minutes: { [idOf(d, FRI, 'Reading')]: 0 }, habits: { meds: false } }
    setMinutes(d, FRI, idOf(d, FRI, 'Gym'), null) // arrives from the other device afterwards
    addDayBlock(d, FRI, { id: 'call', start: '22:00', end: '22:30', title: 'Call mum', details: '', category: 'family' })
    const m = closeMarks(d, FRI, now, mine)
    expect(m.minutes).toMatchObject({ [idOf(d, FRI, 'Gym')]: 0, [idOf(d, FRI, 'Reading')]: 0, call: 30 })
    expect(m.habits).not.toContain('meds')
  })
})

it('back to routine opens a closed day again', () => {
  const d = fresh()
  logDay(d, FRI)
  resetDayToRoutine(d, FRI)
  expect(evaluate(d, FRI, { date: FRI, minutes: 600 })).toMatchObject({ closed: false, result: 'open' })
})

describe('what happened, in your words', () => {
  const now = { date: FRI, minutes: 1300 }
  it('a reason belongs to a missed block, and goes when the block was done after all', () => {
    const d = fresh()
    const [gym, reading] = ['Gym', 'Reading'].map((t) => blocksOf(d, FRI).find((b) => b.title === t)!.id)
    closeDay(d, FRI, closeMarks(d, FRI, now, { minutes: { [gym]: 0 }, habits: {}, why: { [gym]: 'late', [reading]: 'tired' }, note: '  Client call ran over  ' }))
    expect(d.days[FRI]).toMatchObject({ why: { [gym]: 'late' }, note: 'Client call ran over' })
    // Opened again: both are still there until you change them
    const again = closeMarks(d, FRI, now, { minutes: {}, habits: {} })
    expect(again).toMatchObject({ why: { [gym]: 'late' }, note: 'Client call ran over' })
    closeDay(d, FRI, closeMarks(d, FRI, now, { minutes: { [gym]: 60 }, habits: {}, note: '' }))
    expect(d.days[FRI].why).toBeUndefined()
    expect(d.days[FRI].note).toBeUndefined()
  })
  it('a reason can be taken back', () => {
    const d = fresh()
    const gym = blocksOf(d, FRI).find((b) => b.title === 'Gym')!.id
    closeDay(d, FRI, { minutes: { [gym]: 0 }, habits: [], why: { [gym]: 'late' } })
    closeDay(d, FRI, closeMarks(d, FRI, now, { minutes: {}, habits: {}, why: { [gym]: undefined } }))
    expect(d.days[FRI].why).toBeUndefined()
  })
  it('fills in the reason it can see, which you can change or take back for good', () => {
    const d = fresh()
    setSleep(d, FRI, { bed: '01:30', wake: '09:00' })
    const gym = blocksOf(d, FRI).find((b) => b.title === 'Gym')!.id
    expect(closeMarks(d, FRI, now, { minutes: {}, habits: {} }).why).toEqual({}) // nothing missed, nothing to explain
    expect(closeMarks(d, FRI, now, { minutes: { [gym]: 0 }, habits: {} }).why).toEqual({ [gym]: 'woke' })
    expect(closeMarks(d, FRI, now, { minutes: { [gym]: 0 }, habits: {}, why: { [gym]: 'tired' } }).why).toEqual({ [gym]: 'tired' })
    closeDay(d, FRI, closeMarks(d, FRI, now, { minutes: { [gym]: 0 }, habits: {}, why: { [gym]: undefined } }))
    expect(d.days[FRI].why).toBeUndefined()
    expect(closeMarks(d, FRI, now, { minutes: {}, habits: {} }).why).toEqual({})
  })
  it('telling when you slept is not logging the day', () => {
    const d = fresh()
    logDay(d, MON)
    setSleep(d, TUE, { bed: '23:10', wake: '06:40' })
    expect(isLogged(d.days[TUE])).toBe(false)
    expect(evaluate(d, TUE, { date: FRI, minutes: 600 }).result).toBe('missed')
    expect(evaluate(d, TUE, { date: TUE, minutes: 600 })).toMatchObject({ result: 'open', hasPlan: true })
  })
})
