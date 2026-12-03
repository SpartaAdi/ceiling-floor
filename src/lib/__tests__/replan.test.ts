import { describe, expect, it } from 'vitest'
import { fresh, logDay } from './helpers'
import { addDays } from '../time'
import { replanDay, shiftOnly } from '../replan'

const TODAY = '2026-11-18' // Wednesday
const setup = () => {
  const d = fresh()
  // A week of full Ceiling days: Reading clearly ahead of a tiny target, Deep Work behind a huge one
  for (let i = 1; i <= 7; i++) logDay(d, addDays(TODAY, -i), 'ceiling')
  d.settings.facetTargets = { learning: 0.5, deep: 100, family: 0, fitness: 0, mind: 0 }
  const blocks = structuredClone(d.templates['weekday-ceiling'])
  return { d, blocks }
}

describe('re-plan when a block runs over', () => {
  it('Office +1h: skips Reading (ahead), trims care/family, protects Deep Work (behind)', () => {
    const { d, blocks } = setup()
    const office = blocks.find((b) => b.title === 'Office')!
    const r = replanDay(d, TODAY, undefined, blocks, { ...office, end: '18:00' })
    const by = (t: string) => r.changes.find((c) => c.title === t)
    expect(by('Reading')?.kind).toBe('skip')
    expect(by('Reading')?.reason).toContain("you're ahead")
    expect(by('Cardio & Dinner')?.to).toEqual({ start: '18:00', end: '19:00' })
    expect(by('Night Care')?.kind).toBe('trim')
    // Deep Work keeps its full 1.5h
    const sitting = r.blocks.find((b) => b.title === 'Evening Sitting')!
    expect(sitting.start < sitting.end).toBe(true)
    const mins = (b: { start: string; end: string }) => +b.end.slice(0, 2) * 60 + +b.end.slice(3) - (+b.start.slice(0, 2) * 60 + +b.start.slice(3))
    expect(mins(sitting)).toBe(90)
    expect(r.late).toBe(0)
    expect(r.blocks.some((b) => b.title === 'Reading')).toBe(false)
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
