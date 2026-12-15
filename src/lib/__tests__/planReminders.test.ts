import { describe, expect, it } from 'vitest'
import { plannedReminders, reminderDetail, type PlanState } from '../../../supabase/functions/_shared/reminders.ts'
import { fresh } from './helpers'
import { categoriesForAreas, reminderLabels } from '../facets'
import { normalize } from '../../services/storageService'
import { deviceName } from '../../services/push'
import { detailItems } from '../details'

const MON = '2026-12-14'
const block = (id: string, start: string, category: string) => ({ id, start, end: '23:00', title: id, details: '', category })
const at = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

const state = (): PlanState => ({
  templates: { weekday: [block('Gym', '06:02', 'fitness'), block('Deep', '10:00', 'deep'), block('Family', '19:00', 'family')], weekend: [] },
  habits: [
    { id: 'meds', label: 'Meds', kind: 'daily', facet: 'fitness', times: ['09:00', '14:00', '21:00'] },
    { id: 'tri', label: 'Triphala', kind: 'daily', times: ['19:30'] },
    { id: 'gymdays', label: 'Gym check', kind: 'daily', days: [1], times: ['06:00'] },
  ],
  settings: { reminders: { blockCats: ['fitness', 'deep'], labels: { fitness: 'Fitness & Care', deep: 'Work & Growth' } } },
  days: {},
})

describe('block and habit reminders', () => {
  it('blocks in the chosen areas, 5 minutes early: title, then category and start', () => {
    const s = state()
    expect(plannedReminders(s, MON, at('09:55'))).toMatchObject([{ title: 'Deep', body: 'Work & Growth • 10:00 AM' }])
    expect(plannedReminders(s, MON, at('10:00'))).toEqual([]) // sent once, already
    expect(plannedReminders(s, MON, at('05:55')).map((x) => x.title)).toEqual(['Gym']) // 6:02 start → 5:57, in the 5:55 run
    expect(plannedReminders(s, MON, at('18:55'))).toEqual([]) // Family & Chill not picked
  })
  it('a block with details: what to do sits under the title, then category and time', () => {
    const s = state()
    s.templates!.weekday[1].details = 'Outline report\nDraft intro'
    expect(plannedReminders(s, MON, at('09:55'))).toMatchObject([{ title: 'Deep', body: 'Outline report • Draft intro\nWork & Growth • 10:00 AM' }])
    expect(reminderDetail('a'.repeat(200)).length).toBe(110)
    expect(detailItems('Focus • No phone\n\nReview')).toEqual(['Focus', 'No phone', 'Review'])
  })
  it('you choose how long before: 15 minutes, or at the start', () => {
    const s = state()
    s.settings!.reminders!.blockLead = 15
    expect(plannedReminders(s, MON, at('09:45')).map((x) => x.title)).toEqual(['Deep'])
    expect(plannedReminders(s, MON, at('09:55'))).toEqual([])
    s.settings!.reminders!.blockLead = 0
    expect(plannedReminders(s, MON, at('10:00')).map((x) => x.title)).toEqual(['Deep'])
  })
  it('skips ticked blocks and days that don’t count', () => {
    const s = state()
    s.days![MON] = { blocks: [], statuses: { Deep: 'completed' } }
    expect(plannedReminders(s, MON, at('09:55'))).toEqual([])
    s.days![MON] = { off: 'off' }
    expect(plannedReminders(s, MON, at('05:55'))).toEqual([])
  })
  it('habits at their time: name, then area; every dose for multi-dose habits; rest days off', () => {
    const s = state()
    s.days![MON] = { habits: { meds: true, tri: true } }
    expect(plannedReminders(s, MON, at('14:00'))).toMatchObject([{ title: 'Meds', body: 'Fitness & Care' }])
    expect(plannedReminders(s, MON, at('19:30'))).toEqual([])
    expect(plannedReminders(s, MON, at('06:00')).some((x) => x.title === 'Time for Gym check')).toBe(false) // Tuesday only
  })
})

describe('reminder settings in the app', () => {
  it('areas resolve to their block categories, custom ones included', () => {
    const d = fresh()
    d.settings.categories = [{ id: 'cat-x', label: 'Work & Growth', color: '#000', facet: 'deep' }]
    const cats = categoriesForAreas(d, ['deep'])
    expect(cats).toContain('cat-x')
    expect(cats).toContain('deep')
    expect(cats).not.toContain('family')
    d.habits = [{ id: 'm', label: 'Meds', kind: 'daily', facet: 'fitness', times: ['09:00'] }]
    expect(reminderLabels(d, cats)).toMatchObject({ 'cat-x': 'Work & Growth', fitness: 'Fitness & Care' })
  })
  it('an old nudge time becomes a reminder; the Night pill goes', () => {
    const raw = JSON.parse(JSON.stringify(fresh()))
    raw.habits = [{ id: 'a', label: 'A', kind: 'daily', nudgeAfter: '19:30', evening: true }]
    const h = normalize(raw).habits.find((x) => x.id === 'a')!
    expect(h.times).toEqual(['19:30'])
    expect(h.evening).toBeUndefined()
    expect(h.nudgeAfter).toBeUndefined()
  })
})

describe('device names', () => {
  it('reads the device and browser from a user agent', () => {
    expect(deviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1')).toBe('iPhone • Home Screen app')
    expect(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')).toBe('Mac • Chrome')
    expect(deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15')).toBe('Mac • Safari')
    expect(deviceName(null)).toBe('Unknown device')
  })
})

