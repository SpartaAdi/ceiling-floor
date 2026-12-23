import { describe, expect, it } from 'vitest'
import type { Block } from '../../types'
import { columns, firstClash, gaps, pushLater } from '../now'
import { dropIn, LAST, slide, type Span } from '../slide'

const s = (a: string, b: string): Span => {
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
  return { start: m(a), end: m(b) }
}
const block = (id: string, start: string, end: string): Block => ({ id, start, end, title: id, details: '', category: 'other' })

describe('sliding a block', () => {
  const span = s('19:30', '20:30')
  it('the middle moves it and keeps its length, in steps of 15 minutes', () => {
    expect(slide('move', 1177, span, [])).toEqual(s('19:30', '20:30'))
    expect(slide('move', 1178, span, [])).toEqual(s('19:45', '20:45'))
  })
  it('an edge makes it longer or shorter, never under 15 minutes', () => {
    expect(slide('end', 1290, span, [])).toEqual(s('19:30', '21:30'))
    expect(slide('start', 1140, span, [])).toEqual(s('19:00', '20:30'))
    expect(slide('end', 1000, span, [])).toEqual(s('19:30', '19:45'))
    expect(slide('start', 2000, span, [])).toEqual(s('20:15', '20:30'))
  })
  it('meets a neighbour exactly, also one off the 15-minute grid', () => {
    const others = [s('17:00', '18:40'), s('21:10', '22:00')]
    expect(slide('move', 1121, span, others)).toEqual(s('18:40', '19:40'))
    expect(slide('move', 1211, span, others)).toEqual(s('20:10', '21:10'))
    expect(slide('start', 1119, span, others)).toEqual(s('18:40', '20:30'))
    expect(slide('end', 1271, span, others)).toEqual(s('19:30', '21:10'))
  })
  it('an exact length you typed stays when you move it', () => {
    expect(slide('move', 600, s('07:05', '07:45'), [])).toEqual(s('10:00', '10:40'))
  })
  it('stays inside the day it starts on; only the end can reach the next morning', () => {
    expect(slide('move', -90, span, [])).toEqual(s('00:00', '01:00'))
    expect(slide('move', 5000, span, [])).toEqual({ start: 1425, end: 1485 })
    expect(slide('end', 5000, s('22:00', '23:00'), [])).toEqual({ start: 1320, end: LAST })
    expect(slide('end', 5000, s('06:00', '07:00'), []).end).toBe(360 + 1425)
    expect(slide('start', 0, { start: 1320, end: 1740 }, []).start).toBe(1740 - 1425)
  })
})

describe('the day as a timeline', () => {
  const day = [block('lunch', '13:30', '14:00'), block('office', '14:00', '17:00'), block('party', '17:00', '20:00'), block('deep', '21:00', '22:00'), block('read', '22:10', '22:30')]
  it('free time between blocks, a quarter of an hour or more', () => {
    expect(gaps(day)).toEqual([s('20:00', '21:00')])
    expect(gaps([block('long', '09:00', '12:00'), block('in', '10:00', '10:30'), block('b', '13:00', '14:00')])).toEqual([s('12:00', '13:00')])
    expect(gaps([])).toEqual([])
    // Time that has passed is not free any more
    expect(gaps(day, 1215)).toEqual([s('20:15', '21:00')])
    expect(gaps(day, 1250)).toEqual([])
  })
  it('an overlap names the block that is in the way and what would move', () => {
    expect(firstClash(day)).toBeNull()
    const longer = day.map((b) => (b.id === 'party' ? { ...b, end: '21:30' } : b))
    expect(firstClash(longer)).toMatchObject({ first: { id: 'party' }, second: { id: 'deep' }, moved: [{ id: 'deep', start: '21:30', end: '22:30' }, { id: 'read', start: '22:30', end: '22:50' }] })
    // Dropped into the middle of a long one: it goes after that one
    expect(firstClash([...day.slice(0, 3), block('call', '15:00', '15:30')])).toMatchObject({ first: { id: 'office' }, second: { id: 'call' }, moved: [{ id: 'call', start: '17:00' }, { id: 'party', start: '17:30' }] })
    // Nothing to offer when it is ticked, or there is no room before midnight
    expect(firstClash(longer, ['deep'])).toMatchObject({ second: { id: 'deep' }, moved: [] })
    expect(firstClash([block('a', '20:00', '23:00'), block('b', '22:00', '23:45')])).toMatchObject({ second: { id: 'b' }, moved: [] })
  })
  it('an overlap that is over or already marked does not hide the next one', () => {
    const d = [block('gym', '07:00', '08:00'), block('call', '07:30', '08:30'), block('party', '17:00', '20:00'), block('deep', '19:30', '20:30')]
    expect(firstClash(d)).toMatchObject({ second: { id: 'call' } })
    expect(firstClash(d, ['gym', 'call'])).toMatchObject({ second: { id: 'deep' }, moved: [{ id: 'deep', start: '20:00' }] })
    expect(firstClash(d, [], 1060)).toMatchObject({ second: { id: 'deep' }, moved: [{ id: 'deep', start: '20:00' }] })
    expect(firstClash(d.slice(0, 2), ['gym', 'call'])).toBeNull()
    // What is over stays where it was, also inside a long block that is still going
    const long = [block('office', '14:00', '18:00'), block('chat', '15:00', '15:30'), block('walk', '17:30', '18:30')]
    expect(firstClash(long, [], 1000)).toMatchObject({ second: { id: 'walk' }, moved: [{ id: 'walk', start: '18:00', end: '19:00' }] })
  })
  it('blocks at the same time stand side by side', () => {
    const c = columns([block('a', '09:00', '12:00'), block('b', '10:00', '11:00'), block('c', '11:00', '12:30'), block('d', '12:30', '13:00')])
    expect([...c]).toEqual([['a', { at: 0, of: 2 }], ['b', { at: 1, of: 2 }], ['c', { at: 1, of: 2 }], ['d', { at: 0, of: 1 }]])
  })
  it('never slides above the first hour shown', () => {
    expect(slide('move', 700, s('14:00', '15:00'), [], 780)).toEqual(s('13:00', '14:00'))
    expect(slide('start', 700, s('14:00', '15:00'), [], 780)).toEqual(s('13:00', '15:00'))
    // nor past midnight, when the timeline ends there
    expect(slide('move', 1435, s('14:00', '15:00'), [], 0, 1440)).toEqual({ start: 1380, end: 1440 })
    expect(slide('end', 1500, s('22:00', '23:00'), [], 0, 1440)).toEqual({ start: 1320, end: 1440 })
    // A block shorter than a quarter of an hour is never made longer by accident
    expect(slide('end', 1450, { start: 1430, end: 1440 }, [], 0, 1440)).toEqual({ start: 1430, end: 1440 })
    expect(slide('start', 1431, { start: 1430, end: 1440 }, [{ start: 1440, end: 1430 }], 0, 1440)).toEqual({ start: 1430, end: 1440 })
  })
})

describe('tapping a free spot', () => {
  const others = [s('17:00', '18:40'), s('20:00', '21:00')]
  it('puts the block there, no longer than the gap', () => {
    expect(dropIn(1390, s('09:00', '10:00'), others)).toEqual({ start: 1380, end: 1440 })
    expect(dropIn(1145, s('09:00', '10:00'), others)).toEqual(s('19:00', '20:00'))
    expect(dropIn(1175, s('09:00', '10:00'), others)).toEqual(s('19:30', '20:00'))
  })
  it('ends where the next block starts, also off the 15-minute grid', () => {
    const odd = [s('17:00', '18:40'), s('19:40', '21:10')]
    expect(dropIn(1175, s('09:00', '10:00'), odd)).toEqual(s('19:25', '19:40'))
    expect(dropIn(1165, s('09:00', '10:00'), odd)).toEqual(s('19:15', '19:40'))
    expect(dropIn(1125, s('09:00', '10:00'), [s('17:00', '18:40'), s('18:50', '20:00')])).toEqual(s('18:40', '18:50'))
  })
  it('starts where the block before ends, not inside it', () => {
    expect(dropIn(1124, s('09:00', '09:30'), others)).toEqual(s('18:40', '19:10'))
  })
})

describe('push the rest later', () => {
  const rest = [block('a', '17:00', '18:00'), block('b', '20:00', '20:30'), block('c', '20:30', '21:00'), block('d', '21:30', '22:00'), block('sleep', '22:30', '05:00')]
  const times = (all: Block[] | null) => all?.map((b) => [b.id, b.start, b.end])
  it('moves only what is in the way; a free gap takes up the delay', () => {
    expect(times(pushLater(rest, block('me', '19:00', '20:15')))).toEqual([['b', '20:15', '20:45'], ['c', '20:45', '21:15']])
    expect(times(pushLater(rest, block('me', '19:00', '20:00')))).toEqual([])
  })
  it('sleep starts later but you still get up at the same time', () => {
    expect(times(pushLater(rest, block('me', '19:00', '22:00')))).toEqual([['b', '22:00', '22:30'], ['c', '22:30', '23:00'], ['d', '23:00', '23:30'], ['sleep', '23:30', '05:00']])
  })
  it('not possible when something would pass midnight', () => {
    expect(pushLater([block('late', '22:00', '23:30')], block('me', '21:00', '23:00'))).toBeNull()
  })
  it('jumps past what is already marked instead of landing on it', () => {
    const day = [block('breakfast', '10:30', '11:00'), block('office', '11:00', '17:00'), block('cardio', '17:00', '18:00')]
    expect(times(pushLater(day, block('me', '09:30', '10:45'), ['office']))).toEqual([['breakfast', '17:00', '17:30'], ['cardio', '17:30', '18:30']])
  })
  it('a block that came after yours stays after it when you slide into it, not when you slide past it', () => {
    const day = [block('me', '18:00', '19:30'), block('sit', '19:30', '21:00'), block('care', '21:00', '21:30')]
    expect(times(pushLater(day, block('me', '19:45', '21:15')))).toEqual([['sit', '21:15', '22:45'], ['care', '22:45', '23:15']])
    expect(times(pushLater(day, block('me', '21:00', '22:30')))).toEqual([['care', '22:30', '23:00']])
  })
  it('an earlier block you run into is not pushed', () => {
    expect(times(pushLater([block('sit', '19:30', '21:00')], block('new', '20:30', '21:15')))).toEqual([])
  })
  it('blocks under 15 minutes move too', () => {
    expect(times(pushLater([block('meds', '21:00', '21:10')], block('me', '19:30', '21:15')))).toEqual([['meds', '21:15', '21:25']])
  })
  it('leaves what is already marked, and never changes the list it was given', () => {
    const before = structuredClone(rest)
    expect(times(pushLater(rest, block('me', '19:00', '20:15'), ['b']))).toEqual([])
    pushLater(rest, block('me', '19:00', '20:15'))
    expect(rest).toEqual(before)
  })
})
