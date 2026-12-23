import { describe, expect, it } from 'vitest'
import { evaluate } from '../../../supabase/functions/_shared/rules.ts'
import type { AppData } from '../../types'
import { addDayBlock, applyRoutineMove, closeDay, ensureSnapshot, setDayOff, setMinutes, switchRoutine, tickEarlier } from '../dayLogic'
import { freeSlot, nowCard, overlapping, runLate, tabTitle } from '../now'
import { FRI, MON, SAT, fresh, idOf, logDay } from './helpers'

const at = (hhmm: string, date = MON) => ({ date, minutes: Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) })
const block = (id: string, start: string, end: string, category = 'deep') => ({ id, start, end, title: id, details: '', category })
const dayOf = (...blocks: ReturnType<typeof block>[]) => {
  const d = fresh()
  d.days[MON] = { date: MON, custom: true, blocks, statuses: {}, habits: {}, updatedAt: 1 }
  return d
}
const times = (d: AppData) => d.days[MON].blocks.map((b) => `${b.id} ${b.start}-${b.end}`)

describe('the Now card', () => {
  const card = (d: AppData, hhmm: string) => nowCard(d, at(hhmm))
  it('shows the current block, how far it is, and what is next', () => {
    expect(card(fresh(), '14:20')).toMatchObject({ kind: 'now', block: { title: 'Office' }, left: 160, done: 200 / 360, next: { title: 'Cardio & Dinner' } })
  })
  it('a ticked current block makes room for the next one', () => {
    const d = fresh()
    ensureSnapshot(d, MON)
    setMinutes(d, MON, idOf(d, MON, 'Office'), 300)
    expect(card(d, '14:20')).toMatchObject({ kind: 'next', block: { title: 'Cardio & Dinner' }, wait: 160 })
  })
  it('a gap and the early morning show what is next', () => {
    expect(card(fresh(), '04:30')).toMatchObject({ kind: 'next', block: { title: 'Morning Reset' }, wait: 30 })
    expect(card(dayOf(block('a', '09:00', '10:00'), block('b', '11:00', '12:00')), '10:15')).toMatchObject({ kind: 'next', block: { id: 'b' }, wait: 45 })
  })
  it('asks to close the day from the evening time on, or once every block is over', () => {
    const d = fresh()
    d.settings.reminders = { morning: '10:00', evening: '21:00' }
    expect(card(d, '20:59')!.kind).toBe('now')
    expect(card(d, '21:00')).toMatchObject({ kind: 'close', block: { title: 'Night Care' } })
    expect(card(dayOf(block('a', '09:00', '10:00')), '10:30')).toEqual({ kind: 'close' })
  })
  it('after closing it looks at tomorrow, also when tomorrow is empty', () => {
    const d = fresh()
    closeDay(d, MON, { minutes: {}, habits: [] })
    expect(card(d, '21:30')).toMatchObject({ kind: 'tomorrow', date: '2026-11-17', block: { title: 'Morning Reset' } })
    d.templates.weekend = []
    closeDay(d, FRI, { minutes: {}, habits: [] })
    expect(nowCard(d, at('21:30', FRI))).toEqual({ kind: 'tomorrow', date: SAT })
  })
  it('says nothing on a day off or a day with no blocks', () => {
    const d = fresh()
    d.templates.weekend = []
    expect(nowCard(d, at('10:00', SAT))).toBeNull()
    ensureSnapshot(d, MON).off = 'off'
    expect(card(d, '10:00')).toBeNull()
  })
  it('the tab title says it too', () => {
    const d = fresh()
    expect(tabTitle(d, at('14:20'))).toBe('Office, 2h 40m left')
    expect(tabTitle(d, at('04:30'))).toBe('5:00 am Morning Reset')
    expect(tabTitle(d, at('23:00'))).toBe('Ceiling Floor')
  })
})

describe('running late', () => {
  const three = () => dayOf(block('a', '09:00', '10:00'), block('b', '10:00', '11:00'), block('c', '11:30', '12:00'))
  it('more time for the current block pushes the next; a gap absorbs the rest', () => {
    const d = three()
    expect(runLate(d, at('09:40'), 15)).toBe(true)
    expect(times(d)).toEqual(['a 09:00-10:15', 'b 10:15-11:15', 'c 11:30-12:00'])
    expect(runLate(d, at('09:40'), 30)).toBe(true)
    expect(times(d)).toEqual(['a 09:00-10:45', 'b 10:45-11:45', 'c 11:45-12:15'])
  })
  it('"start it now" moves the current block to now, to the last five minutes', () => {
    const d = three()
    expect(runLate(d, at('09:22'), 'now')).toBe(true)
    expect(times(d)).toEqual(['a 09:20-10:20', 'b 10:20-11:20', 'c 11:30-12:00'])
  })
  it('in a gap the next block moves', () => {
    const d = three()
    expect(runLate(d, at('11:10'), 30)).toBe(true)
    expect(times(d)).toEqual(['a 09:00-10:00', 'b 10:00-11:00', 'c 12:00-12:30'])
  })
  it('marked blocks stay where they are', () => {
    const d = three()
    d.days[MON].statuses.b = 'completed'
    runLate(d, at('09:40'), 30)
    expect(times(d)).toEqual(['a 09:00-10:30', 'b 10:00-11:00', 'c 11:30-12:00'])
  })
  it('sleep into the next morning keeps its end', () => {
    const d = dayOf(block('a', '21:00', '22:00'), block('sleep', '22:00', '06:00'))
    expect(runLate(d, at('21:30'), 60)).toBe(true)
    expect(times(d)).toEqual(['a 21:00-23:00', 'sleep 23:00-06:00'])
  })
  it('refuses, and changes nothing, when a block would pass midnight or nothing is left', () => {
    const d = dayOf(block('a', '22:00', '23:00'), block('b', '23:00', '23:45'))
    const before = times(d)
    expect(runLate(d, at('22:30'), 30)).toBe(false)
    const short = dayOf(block('call', '17:35', '17:45'), block('b', '18:00', '19:00'))
    expect(runLate(short, at('17:40'), 15)).toBe(true)
    expect(times(short)).toEqual(['call 17:35-18:00', 'b 18:00-19:00'])
    expect(times(d)).toEqual(before)
    expect(runLate(d, at('22:30'), 15)).toBe(true)
    expect(times(d)).toEqual(['a 22:00-23:15', 'b 23:15-23:59'])
    expect(runLate(three(), at('13:00'), 15)).toBe(false)
  })
  it('works on a day nobody touched yet', () => {
    const d = fresh()
    expect(runLate(d, at('17:20'), 30)).toBe(true)
    expect(d.days[MON].blocks.slice(-5).map((b) => b.start)).toEqual(['17:00', '18:30', '20:00', '21:30', '22:00'])
    expect(d.days[MON].custom).toBe(true)
    expect(d.templates.weekday.at(-1)!.start).toBe('21:30')
  })
})

describe('catching up', () => {
  it('ticks every block that is over and not marked, nothing else', () => {
    const d = fresh()
    ensureSnapshot(d, MON)
    setMinutes(d, MON, idOf(d, MON, 'Gym'), null)
    expect(tickEarlier(d, MON, at('11:30'))).toBe(6)
    expect(d.days[MON].statuses[idOf(d, MON, 'Gym')]).toBe('missed')
    expect(d.days[MON].statuses[idOf(d, MON, 'Office')]).toBeUndefined()
    expect(Object.values(d.days[MON].statuses)).toHaveLength(7)
  })
})

describe('the other routine for one day', () => {
  it('uses its blocks and is judged by its floors and ceilings; marked blocks stay', () => {
    const d = fresh()
    ensureSnapshot(d, FRI)
    setMinutes(d, FRI, idOf(d, FRI, 'Yoga & Mind'), 60)
    switchRoutine(d, FRI)
    const titles = d.days[FRI].blocks.map((b) => b.title)
    expect(titles).toContain('Slow Morning')
    expect(titles).not.toContain('Office')
    expect(titles.filter((t) => t === 'Yoga & Mind')).toHaveLength(1)
    expect(evaluate(d, FRI, at('12:00', FRI)).ranges.family).toEqual({ floor: 180, ceiling: 420 })
    expect(evaluate(d, SAT, at('12:00', FRI)).ranges.family).toEqual({ floor: 180, ceiling: 420 })
    switchRoutine(d, FRI)
    expect(d.days[FRI].blocks.map((b) => b.title)).toContain('Office')
    expect(evaluate(d, FRI, at('12:00', FRI)).ranges.family).toEqual({ floor: 120, ceiling: 240 })
  })
})

describe('fixing the routine itself', () => {
  it('applies the move to every day of that kind, not to days already logged', () => {
    const d = fresh()
    logDay(d, MON)
    const [into, from] = ['Bunny Time', 'Evening Sitting'].map((t) => d.templates.weekday.find((b) => b.title === t)!)
    applyRoutineMove(d, 'weekday', structuredClone({ to: 'family', from, into, minutes: 30 }))
    expect(d.templates.weekday.find((b) => b.title === 'Bunny Time')).toMatchObject({ end: '20:00' })
    expect(d.days[MON].blocks.find((b) => b.title === 'Bunny Time')).toMatchObject({ end: '19:30' })
    applyRoutineMove(d, 'weekday', structuredClone({ to: 'family', from: d.templates.weekday.find((b) => b.title === 'Gym')!, minutes: 30 }))
    const added = d.templates.weekday.find((b) => b.title === 'Time for Family & Rest')!
    expect(added).toMatchObject({ start: '08:00', end: '08:30' })
    expect(added.adhoc).toBeUndefined()
  })
})

describe('adding a block', () => {
  const blocks = [block('a', '09:00', '10:00'), block('b', '10:20', '12:00'), block('n', '23:00', '02:00')]
  it('starts in the first free slot of half an hour or more', () => {
    expect(freeSlot(blocks, 550)).toEqual({ start: '12:00', end: '13:00' })
    expect(freeSlot(blocks, 480)).toEqual({ start: '08:00', end: '09:00' })
    expect(freeSlot(blocks, 1355)).toEqual({ start: '22:35', end: '23:35' }) // no slot left: from now
    expect(freeSlot([], 1430)).toEqual({ start: '23:00', end: '23:59' })
  })
  it('names the block it overlaps', () => {
    expect(overlapping(blocks, block('x', '11:30', '12:30'))?.title).toBe('b')
    expect(overlapping(blocks, block('x', '10:00', '10:20'))).toBeUndefined()
    expect(overlapping(blocks, block('b', '10:30', '11:00'))).toBeUndefined() // itself
    expect(overlapping(blocks, block('x', '23:30', '23:45'))?.title).toBe('n')
  })
})

describe('found in review', () => {
  it('running late leaves no overlap after a block inside another one', () => {
    const d = dayOf(block('a', '09:00', '12:00'), block('b', '10:00', '10:30'), block('c', '12:00', '13:00'))
    expect(runLate(d, at('09:20'), 30)).toBe(true)
    expect(times(d)).toContain('a 09:00-12:30')
    expect(times(d)).toContain('c 12:30-13:30')
  })
  it('the other routine keeps a block you added yourself', () => {
    const d = fresh()
    addDayBlock(d, FRI, block('dentist', '15:00', '16:00'))
    switchRoutine(d, FRI)
    expect(d.days[FRI].blocks.some((b) => b.id === 'dentist')).toBe(true)
    switchRoutine(d, FRI)
    expect(d.days[FRI].blocks.some((b) => b.id === 'dentist')).toBe(true)
  })
  it('after closing the day, a day off tomorrow is said, not its routine', () => {
    const d = fresh()
    closeDay(d, MON, { minutes: {}, habits: [] })
    setDayOff(d, '2026-11-17', true)
    expect(nowCard(d, at('21:30'))).toEqual({ kind: 'tomorrow', date: '2026-11-17', off: true })
  })
})
