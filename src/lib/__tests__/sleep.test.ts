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
  it('default routines sleep 7–8 hours, not 2', () => {
    const t = createDefaultData().templates
    const hours = Object.values(t).map((blocks) => blockMinutes(blocks.find((b) => b.category === 'rest')!) / 60)
    expect(hours).toEqual([7, 8, 7, 8])
  })
  it('moves an old 23:59 Sleep end to that routine’s wake time, in templates and past days', () => {
    const base = createDefaultData()
    const raw = JSON.parse(JSON.stringify(base))
    raw.templates['weekday-ceiling'].find((b: Block) => b.category === 'rest').end = '23:59'
    raw.templates['weekday-floor'].find((b: Block) => b.category === 'rest').end = '23:59'
    raw.days['2026-11-24'] = {
      date: '2026-11-24', mode: 'floor', template: 'weekday-floor', statuses: {}, habits: {},
      blocks: [{ ...base.templates['weekday-floor'][0] }, sleep('23:59')],
    }
    const out = normalize(raw)
    expect(out.templates['weekday-ceiling'].find((b) => b.category === 'rest')!.end).toBe('05:00')
    expect(out.templates['weekday-floor'].find((b) => b.category === 'rest')!.end).toBe('06:00')
    expect(out.days['2026-11-24'].blocks[1].end).toBe('06:00')
    // Idempotent and leaves other 23:59 blocks alone
    expect(normalize(out).templates['weekday-ceiling'].find((b) => b.category === 'rest')!.end).toBe('05:00')
  })
})
