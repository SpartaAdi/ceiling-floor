import { describe, expect, it } from 'vitest'
import { durationLabel, endMin, overnight } from '../time'
import { blockMinutes } from '../facets'
import { createDefaultData } from '../../data/defaults'
import { normalize } from '../../services/storageService'
import type { Block } from '../../types'

const sleep = (end: string, start = '22:00'): Block => ({ id: 's', start, end, title: 'Sleep', details: '', category: 'rest' })

describe('overnight blocks (sleep ends next morning)', () => {
  it('reads an end before the start as next morning', () => {
    expect(overnight('22:00', '06:00')).toBe(true)
    expect(overnight('09:00', '10:00')).toBe(false)
    expect(endMin('22:00', '06:00')).toBe(30 * 60)
    expect(endMin('23:00', '07:00')).toBe(31 * 60)
  })
  it('counts the real hours slept', () => {
    expect(durationLabel('22:00', '06:00')).toBe('8h')
    expect(durationLabel('23:00', '07:00')).toBe('8h')
    expect(durationLabel('22:30', '05:00')).toBe('6h 30m')
    expect(blockMinutes(sleep('05:00'))).toBe(7 * 60)
  })
  it('Sleep is a yes/no habit now: routines have no Sleep block', () => {
    const d = createDefaultData()
    expect(Object.values(d.templates).flat().some((b) => b.category === 'rest')).toBe(false)
    expect(d.habits.find((h) => h.id === 'sleep')).toMatchObject({ label: 'Slept on time', facet: 'fitness' })
  })
  it('existing users: Sleep blocks leave the routines once, lights-out goals move to the habit, history stays', () => {
    const base = createDefaultData()
    const raw = JSON.parse(JSON.stringify(base))
    raw.settings.addedHabits = ['exercise']
    raw.habits = raw.habits.filter((h: { id: string }) => h.id !== 'sleep')
    raw.templates['weekday-floor'].push(sleep('06:00'))
    raw.goals = [{ id: 'g', facet: 'sleep', title: 'Lights out 5x', kind: 'sessions', target: 5, period: 'week', createdAt: 1 }]
    raw.days['2026-11-24'] = { date: '2026-11-24', mode: 'floor', statuses: {}, habits: {}, blocks: [sleep('06:00')], updatedAt: 1 }
    const out = normalize(raw)
    expect(out.templates['weekday-floor'].some((b) => b.category === 'rest')).toBe(false)
    expect(out.habits.some((h) => h.id === 'sleep')).toBe(true)
    expect(out.goals[0]).toMatchObject({ kind: 'habit', habitId: 'sleep' })
    expect(out.days['2026-11-24'].blocks).toHaveLength(1)
  })
  it('moves an old 23:59 Sleep end to wake time on past days', () => {
    const base = createDefaultData()
    const raw = JSON.parse(JSON.stringify(base))
    raw.days['2026-11-24'] = {
      date: '2026-11-24', mode: 'floor', template: 'weekday-floor', statuses: {}, habits: {},
      blocks: [{ ...base.templates['weekday-floor'][0] }, sleep('23:59')],
    }
    const out = normalize(raw)
    expect(out.days['2026-11-24'].blocks[1].end).toBe('06:00')
    expect(normalize(out).days['2026-11-24'].blocks[1].end).toBe('06:00')
  })

})
