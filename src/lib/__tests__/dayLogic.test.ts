import { describe, expect, it } from 'vitest'
import { ensureSnapshot, setBlockDone, setDayOff, setDayPass, setDayResult } from '../dayLogic'
import { MON, SAT, fresh } from './helpers'

describe('routine snapshot', () => {
  it('snapshots the usual template; blocks start unticked (nothing assumed done)', () => {
    const d = fresh()
    const day = ensureSnapshot(d, MON)
    expect(day.template).toBe('weekday')
    expect(day.blocks).toHaveLength(13)
    expect(day.statuses).toEqual({})
  })
  it('protects history: editing a template later does not change logged days', () => {
    const d = fresh()
    ensureSnapshot(d, MON)
    d.templates.weekday[0].title = 'Changed'
    d.templates.weekday.pop()
    expect(d.days[MON].blocks[0].title).toBe('Morning Reset')
    expect(d.days[MON].blocks).toHaveLength(13)
  })
})

describe('one routine per day type', () => {
  it('weekdays use Weekday, weekends use Weekend', () => {
    const d = fresh()
    expect(ensureSnapshot(d, MON).template).toBe('weekday')
    expect(ensureSnapshot(d, SAT).template).toBe('weekend')
    expect(d.days[SAT].blocks).toHaveLength(d.templates.weekend.length)
  })
  it('a light pass keeps the usual routine', () => {
    const d = fresh()
    ensureSnapshot(d, SAT)
    setDayPass(d, SAT, 'light')
    expect(d.days[SAT]).toMatchObject({ pass: 'light', template: 'weekend' })
    expect(d.days[SAT].light).toBeUndefined()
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
  it('a light pass can be spent and given back', () => {
    const d = fresh()
    setDayPass(d, SAT, 'light')
    expect(d.days[SAT]).toMatchObject({ pass: 'light' })
    setDayPass(d, SAT, undefined)
    expect(d.days[SAT].pass).toBeUndefined()
    expect(d.days[SAT].light).toBeUndefined()
  })
  it("a day that doesn't count replaces a pass", () => {
    const d = fresh()
    setDayPass(d, SAT, 'break')
    setDayOff(d, SAT, 'off')
    expect(d.days[SAT]).toMatchObject({ off: 'off' })
    expect(d.days[SAT].pass).toBeUndefined()
  })
})
