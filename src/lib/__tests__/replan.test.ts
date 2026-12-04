import { describe, expect, it } from 'vitest'
import { fresh, logDay } from './helpers'
import { addDays } from '../time'
import { replanDay, shiftOnly } from '../replan'

const TODAY = '2026-11-18' // Wednesday
const setup = () => {
  const d = fresh()
  // A week of full days: Family & Chill clearly ahead of a tiny target, Work & Growth behind a huge one
  for (let i = 1; i <= 7; i++) logDay(d, addDays(TODAY, -i), 'usual')
  d.settings.facetTargets = { family: 0.5, deep: 100, fitness: 0 }
  const blocks = structuredClone(d.templates['weekday-ceiling'])
  return { d, blocks }
}

describe('re-plan when a block runs over', () => {
  it('Office +1h: trims Family & Chill (ahead), protects Work & Growth (behind)', () => {
    const { d, blocks } = setup()
    const office = blocks.find((b) => b.title === 'Office')!
    const r = replanDay(d, TODAY, undefined, blocks, { ...office, end: '18:00' })
    const by = (t: string) => r.changes.find((c) => c.title === t)
    expect(by('Cardio & Dinner')?.to).toEqual({ start: '18:00', end: '19:00' })
    expect(by('Bunny Time')).toMatchObject({ kind: 'trim', to: { start: '19:00', end: '19:30' } })
    expect(by('Bunny Time')?.reason).toContain("you're ahead")
    // Work & Growth keeps its full time
    const mins = (b: { start: string; end: string }) => +b.end.slice(0, 2) * 60 + +b.end.slice(3) - (+b.start.slice(0, 2) * 60 + +b.start.slice(3))
    expect(mins(r.blocks.find((b) => b.title === 'Evening Sitting')!)).toBe(90)
    expect(r.blocks.find((b) => b.title === 'Reading')).toMatchObject({ start: '21:30', end: '22:00' })
    expect(r.late).toBe(0)
    // Office and meals are never cut; blocks before the change don't move
    expect(r.blocks.find((b) => b.title === 'Gym')).toEqual(blocks.find((b) => b.title === 'Gym'))
  })
  it('a small delay is absorbed by moving only', () => {
    const { d, blocks } = setup()
    const reading = blocks.find((b) => b.title === 'Reading')!
    const r = replanDay(d, TODAY, undefined, blocks, { ...reading, start: '21:30', end: '22:00' })
    expect(r.changes).toEqual([])
  })
  it('just shift: every later block moves by the same amount', () => {
    const { blocks } = setup()
    const office = blocks.find((b) => b.title === 'Office')!
    const out = shiftOnly(blocks, { ...office, end: '18:00' })
    expect(out.find((b) => b.title === 'Reading')).toMatchObject({ start: '22:30', end: '23:00' })
    expect(out.find((b) => b.title === 'Gym')).toMatchObject({ start: '06:30' })
  })
})
