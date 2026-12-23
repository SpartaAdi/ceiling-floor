import { describe, expect, it } from 'vitest'
import { balanceText, causeParts, clockLabel, dayTitle, detailText, dur, headline, weekLabel } from '../format'
import { evaluate } from '../../../supabase/functions/_shared/rules.ts'
import { FRI, MON, SAT, TUE, fresh, logDay } from './helpers'

describe('words on screen', () => {
  it('time', () => {
    expect([dur(105), dur(120), dur(45), dur(0)]).toEqual(['1h 45m', '2h', '45m', '0m'])
    expect([clockLabel('05:00'), clockLabel('12:30'), clockLabel('00:00'), clockLabel('23:59', true)]).toEqual(['5:00 am', '12:30 pm', '12:00 am', '12:00 am'])
    expect(detailText('Jal neti • Warm water\nWalk')).toBe('Jal neti, Warm water, Walk')
  })
  it('days', () => {
    expect(dayTitle(FRI, FRI)).toBe('Today')
    expect(dayTitle(SAT, FRI)).toBe('Tomorrow')
    expect(dayTitle(MON, TUE)).toBe('Yesterday')
    expect(dayTitle(MON, FRI)).toBe('Monday 16 November')
  })
  it('verdicts always name the cause', () => {
    const d = fresh()
    logDay(d, MON)
    const e = evaluate(d, MON, { date: TUE, minutes: 0 })
    expect(balanceText(e.balance!)).toBe('Balanced, 80%')
    expect(balanceText({ pct: 27, ok: false, off: [] })).toBe('Unbalanced by 27%')
    expect(causeParts(d, e.balance!)).toEqual([{ label: 'Body & Mind', text: '1h 15m over' }, { label: 'Family & Rest', text: '30m under' }])
  })
  it('one headline per kind of day', () => {
    const d = fresh()
    const at = { date: FRI, minutes: 600 }
    logDay(d, MON)
    expect(headline(evaluate(d, MON, at))).toEqual({ title: 'Balanced, 80%' })
    expect(headline(evaluate(d, FRI, at))).toEqual({ small: 'Heading for', title: 'Balanced, 80%' })
    expect(headline(evaluate(d, TUE, at)).title).toBe('Missed')
    d.templates.weekend = []
    expect(headline(evaluate(d, SAT, at)).title).toBe('Nothing planned yet')
    d.days[FRI] = { ...d.days[MON], date: FRI, off: 'off' }
    expect(headline(evaluate(d, FRI, at)).title).toBe('Day off')
    expect(headline(evaluate(fresh(), MON, at)).title).toBe('Nothing logged')
  })
})

it('a week by its dates', () => {
  expect(weekLabel('2026-12-14')).toBe('14 to 20 December')
  expect(weekLabel('2026-11-30')).toBe('30 November to 6 December')
})
