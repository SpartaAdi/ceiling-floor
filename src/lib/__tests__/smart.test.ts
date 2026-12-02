import { describe, expect, it } from 'vitest'
import { fresh, logDay } from './helpers'
import { addDays } from '../time'
import { energyPatterns } from '../patterns'
import { parseDay, searchAll } from '../search'
import { weekReview, weekStory } from '../review'
import { reviewWeekDue, smartMessage, usualReviewTime, dueReminders } from '../../../supabase/functions/_shared/reminders.ts'

describe('energy patterns (what lifts your energy)', () => {
  it('finds a habit that goes with higher energy, with day counts', () => {
    const d = fresh()
    for (let i = 1; i <= 8; i++) {
      const date = addDays('2026-11-29', -i)
      logDay(d, date, 'floor', { energy: i % 2 ? 4 : 2, habits: i % 2 ? ['meds'] : [] })
    }
    const p = energyPatterns(d, '2026-11-29')
    const meds = p.find((x) => x.title.includes('Meds'))!
    expect(meds.title).toBe('Energy is 2.0 points higher on days with Meds')
    expect(meds.sub).toContain('4 vs 4 days')
  })
  it('stays quiet with too few days', () => {
    const d = fresh()
    logDay(d, '2026-11-28', 'floor', { energy: 5, habits: ['meds'] })
    expect(energyPatterns(d, '2026-11-29')).toEqual([])
  })
})

describe('search', () => {
  const today = '2026-11-30' // Monday
  it('understands day words and dates', () => {
    expect(parseDay('yesterday', today)).toBe('2026-11-29')
    expect(parseDay('fri', today)).toBe('2026-11-27')
    expect(parseDay('last monday', today)).toBe('2026-11-23')
    expect(parseDay('12 nov', today)).toBe('2026-11-12')
    expect(parseDay('nov 12', today)).toBe('2026-11-12')
    expect(parseDay('gym', today)).toBeNull()
  })
  it('finds notes, routine blocks, foods and screens', () => {
    const d = fresh()
    logDay(d, '2026-11-25', 'ceiling', { win: 'Gym PR on squats' })
    const hits = searchAll(d, 'gym', today)
    expect(hits.find((h) => h.group === 'Notes')?.action).toEqual({ kind: 'day', date: '2026-11-25' })
    expect(hits.some((h) => h.group === 'Routine' && h.title === 'Gym')).toBe(true)
    expect(searchAll(d, 'dairy milk', today).some((h) => h.group === 'Foods')).toBe(true)
    expect(searchAll(d, 'dash', today)[0].action).toEqual({ kind: 'tab', tab: 'dashboard' })
  })
})

describe('week in brief', () => {
  it('writes plain sentences from the numbers', () => {
    const d = fresh()
    const ws = '2026-11-16'
    for (let i = 0; i < 5; i++) logDay(d, addDays(ws, i - 7), 'ceiling', { habits: ['meds'] })
    logDay(d, ws, 'ceiling', { habits: ['meds'] })
    logDay(d, addDays(ws, 1), 'floor', { habits: ['meds'] })
    logDay(d, addDays(ws, 2), 'miss')
    const story = weekStory(d, weekReview(d, ws, '2026-11-23'))
    expect(story[0]).toMatch(/^1 Ceiling, 1 Floor and 1 Miss days — closed as \w+ Week\.$/)
    expect(story.some((s) => / fell \d/.test(s) && s.includes('vs last week'))).toBe(true)
    expect(story.some((s) => s.startsWith('Best day Mon'))).toBe(true)
  })
})

describe('smart reminders', () => {
  const blocks = [{}, {}, {}]
  it('skips the evening nudge when the day is fully logged', () => {
    expect(smartMessage('evening', { mode: 'ceiling', blocks, statuses: { a: 'completed', b: 'completed', c: 'missed' }, reflection: { win: 'x' } })).toBeNull()
  })
  it('stays quiet on travel and sick days', () => {
    expect(smartMessage('evening', { off: 'travel' })).toBeNull()
    expect(smartMessage('morning', { off: 'sick' })).toBeNull()
  })
  it('counts what is still open, without personal details', () => {
    const m = smartMessage('evening', { mode: 'floor', blocks, statuses: { a: 'completed' } })!
    expect(m.body).toBe('2 blocks still open • Write your check-in')
    expect(smartMessage('evening', null)!.body).toBe("Pick today's mode • Write your check-in")
  })
  it('leads with the weekly review on review days', () => {
    const state = { days: { '2026-11-25': { mode: 'ceiling' as const } }, weeks: {} }
    expect(reviewWeekDue(state, '2026-11-29')).toBe('2026-11-23') // Sunday → this week
    expect(reviewWeekDue(state, '2026-11-30')).toBe('2026-11-23') // Monday → last week
    expect(reviewWeekDue(state, '2026-11-26')).toBeNull()
    expect(reviewWeekDue({ ...state, weeks: { '2026-11-23': { review: { completedAt: 1 } } } }, '2026-11-29')).toBeNull()
    const done = { mode: 'ceiling' as const, blocks: [{}], statuses: { a: 'completed' }, reflection: { win: 'x' } }
    expect(smartMessage('evening', done, true)!.title).toBe('Weekly review time 📋')
  })
  it('moves the review-day nudge to when you usually review', () => {
    const at = (iso: string) => new Date(`${iso}+05:30`).getTime()
    const state = { weeks: { a: { review: { completedAt: at('2026-11-15T19:40:00') } }, b: { review: { completedAt: at('2026-11-22T20:10:00') } }, c: { review: { completedAt: at('2026-11-08T19:50:00') } } } }
    const usual = usualReviewTime(state, 'Asia/Kolkata')
    expect(usual).toBe('19:35')
    const sub = { tz: 'Asia/Kolkata', morning: '09:30', evening: '21:00', last_morning: null, last_evening: null }
    expect(dueReminders(sub, new Date('2026-11-29T19:40:00+05:30'), { evening: usual! })).toEqual([{ kind: 'evening', date: '2026-11-29' }])
    expect(usualReviewTime({ weeks: { a: { review: { completedAt: 1 } } } }, 'Asia/Kolkata')).toBeNull()
  })
})
