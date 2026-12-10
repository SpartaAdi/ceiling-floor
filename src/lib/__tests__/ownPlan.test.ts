import { describe, expect, it } from 'vitest'
import type { Block } from '../../types'
import { fresh } from './helpers'
import { addDayBlock } from '../dayLogic'
import { scoreDay } from '../score'
import { autoFacetTargets } from '../facets'
import { newAdhocBlock } from '../../components/QuickAddBlock'

const THU = '2026-12-10'
const blk = (id: string, start: string, end: string, category: string): Block => ({ id, start, end, title: id, details: '', category, adhoc: true })

/** Someone who plans each day themselves: empty routines, blocks added per day. */
const ownPlanner = () => {
  const d = fresh()
  d.templates = { weekday: [], weekend: [] }
  addDayBlock(d, THU, blk('dw1', '11:30', '13:00', 'deep'), 'completed')
  addDayBlock(d, THU, blk('br1', '13:30', '15:30', 'family'), 'completed')
  addDayBlock(d, THU, blk('dw2', '15:45', '17:45', 'deep'), 'completed')
  addDayBlock(d, THU, blk('dw3', '19:30', '21:30', 'deep'))
  return d
}

describe('planning each day yourself (empty routine)', () => {
  it('ticked time counts: goals come from the day’s own plan', () => {
    const s = scoreDay(ownPlanner(), THU, THU)
    const work = s.areas.find((a) => a.id === 'deep')!
    expect(work).toMatchObject({ done: 210, goal: 225 }) // 3h 30m of 70% × 5h 30m planned
    expect(s.areas.find((a) => a.id === 'family')).toMatchObject({ done: 120, goal: 90 })
    expect(s.score).toBeGreaterThan(0)
  })
  it('weekly targets fall back to your planned days', () => {
    expect(autoFacetTargets(ownPlanner()).deep).toBe(26.5) // 3h 45m a day × 7
  })
})

describe('adding blocks one after another', () => {
  it('the next block starts where the last added one ends, an hour long', () => {
    const b = newAdhocBlock(20 * 60, [blk('a', '11:30', '13:00', 'deep'), blk('b', '09:00', '10:00', 'deep')])
    expect(b).toMatchObject({ start: '13:00', end: '14:00' })
  })
  it('routine blocks alone keep the old default (the half hour that just ended)', () => {
    const routine = [{ ...blk('r', '21:30', '22:00', 'learning'), adhoc: undefined }]
    expect(newAdhocBlock(14 * 60 + 10, routine)).toMatchObject({ start: '13:30', end: '14:00' })
  })
  it('on a day you planned yourself, every block counts as yours', () => {
    const plan = [{ ...blk('p', '15:00', '16:30', 'deep'), adhoc: undefined }]
    expect(newAdhocBlock(null, plan, true)).toMatchObject({ start: '16:30', end: '17:30' })
  })
})
