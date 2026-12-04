import { describe, expect, it } from 'vitest'
import { ensureSnapshot, setBlockDone, setDayLight, setDayOff, setDayPass, setDayResult } from '../dayLogic'
import { MON, SAT, fresh } from './helpers'

describe('routine snapshot', () => {
  it('snapshots the usual template; blocks start unticked (nothing assumed done)', () => {
    const d = fresh()
    const day = ensureSnapshot(d, MON)
    expect(day.template).toBe('weekday-ceiling')
    expect(day.blocks).toHaveLength(13)
    expect(day.statuses).toEqual({})
  })
  it('protects history: editing a template later does not change logged days', () => {
    const d = fresh()
    ensureSnapshot(d, MON)
    d.templates['weekday-ceiling'][0].title = 'Changed'
    d.templates['weekday-ceiling'].pop()
    expect(d.days[MON].blocks[0].title).toBe('Morning Reset')
    expect(d.days[MON].blocks).toHaveLength(13)
  })
})

describe('light day', () => {
  it('switches to the Light routine and back', () => {
    const d = fresh()
    ensureSnapshot(d, SAT)
    setDayLight(d, SAT, true)
    expect(d.days[SAT]).toMatchObject({ light: true, template: 'weekend-floor' })
    expect(d.days[SAT].blocks).toHaveLength(9)
    setDayLight(d, SAT, false)
    expect(d.days[SAT].light).toBeUndefined()
    expect(d.days[SAT].template).toBe('weekend-ceiling')
  })
  it('only marks a day you have not opened yet (no snapshot)', () => {
    const d = fresh()
    setDayLight(d, SAT, true)
    expect(d.days[SAT]).toMatchObject({ light: true, blocks: [] })
  })
  it('keeps blocks you added yourself and their ticks; drops template ticks', () => {
    const d = fresh()
    const day = ensureSnapshot(d, MON)
    setBlockDone(d, MON, day.blocks[0].id, 'completed')
    day.blocks.push({ id: 'adhoc-1', start: '18:00', end: '18:30', title: 'Walk', details: '', category: 'fitness', adhoc: true })
    setBlockDone(d, MON, 'adhoc-1', 'completed', 20)
    setDayLight(d, MON, true)
    expect(d.days[MON].statuses).toEqual({ 'adhoc-1': 'completed' })
    expect(d.days[MON].minutes).toEqual({ 'adhoc-1': 20 })
  })
})

describe('partial blocks', () => {
  it('stores minutes only for a partly done block', () => {
    const d = fresh()
    const id = ensureSnapshot(d, MON).blocks[0].id
    setBlockDone(d, MON, id, 'completed', 30)
    expect(d.days[MON].minutes).toEqual({ [id]: 30 })
    setBlockDone(d, MON, id, 'completed')
    expect(d.days[MON].minutes).toBeUndefined()
    setBlockDone(d, MON, id, 'missed', 30)
    expect(d.days[MON].minutes).toBeUndefined()
  })
})

describe('verdicts and passes', () => {
  it('your verdict marks the day confirmed; clearing it goes back to automatic', () => {
    const d = fresh()
    setDayResult(d, MON, 'productive')
    expect(d.days[MON]).toMatchObject({ result: 'productive', confirmed: true })
    setDayResult(d, MON, undefined)
    expect(d.days[MON].result).toBeUndefined()
    expect(d.days[MON].confirmed).toBe(true)
  })
  it('a light pass turns on the Light routine; giving it back turns it off', () => {
    const d = fresh()
    setDayPass(d, SAT, 'light')
    expect(d.days[SAT]).toMatchObject({ pass: 'light', light: true })
    setDayPass(d, SAT, undefined)
    expect(d.days[SAT].pass).toBeUndefined()
    expect(d.days[SAT].light).toBeUndefined()
  })
  it('turning off the Light routine also gives back a light pass', () => {
    const d = fresh()
    setDayPass(d, SAT, 'light')
    setDayLight(d, SAT, false)
    expect(d.days[SAT].pass).toBeUndefined()
  })
  it('a travel or sick day replaces a pass', () => {
    const d = fresh()
    setDayPass(d, SAT, 'break')
    setDayOff(d, SAT, 'travel')
    expect(d.days[SAT]).toMatchObject({ off: 'travel' })
    expect(d.days[SAT].pass).toBeUndefined()
  })
})
