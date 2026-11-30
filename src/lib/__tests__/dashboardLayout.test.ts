import { describe, expect, it } from 'vitest'
import { arrange, defaultLayout, move, resolveLayout, toggleHidden, togglePin } from '../dashboardLayout'
import type { DashboardLayout } from '../../types'

const ids = (l: DashboardLayout, s = {}) => arrange(l, s).map((p) => p.id)

describe('dashboard layout', () => {
  it('defaults to headline numbers pinned and every widget shown', () => {
    const l = defaultLayout()
    expect(ids(l)[0]).toBe('kpis')
    expect(ids(l)).toHaveLength(11)
  })
  it('pinning the calendar puts it right under the other pins', () => {
    const l = togglePin(defaultLayout(), 'calendar')
    expect(ids(l).slice(0, 2)).toEqual(['kpis', 'calendar'])
    expect(arrange(l, {})[1].pinned).toBe(true)
  })
  it('smart order lifts urgent widgets below pins, with a reason, and sinks empty ones', () => {
    const l = defaultLayout()
    const placed = arrange(l, { blocks: { score: 1, reason: 'Gym missed most' }, wins: { score: -2 } })
    expect(placed.map((p) => p.id).slice(0, 2)).toEqual(['kpis', 'blocks'])
    expect(placed[1].reason).toBe('Gym missed most')
    expect(placed.at(-1)!.id).toBe('wins')
    // Pins never move, and smart off keeps your order
    expect(ids({ ...l, smart: false }, { blocks: { score: 9 } }).at(-1)).toBe('blocks')
  })
  it('moves within its group, hides (and unpins), and survives unknown or missing ids', () => {
    let l = togglePin(defaultLayout(), 'calendar')
    l = move(l, 'calendar', -1)
    expect(ids(l).slice(0, 2)).toEqual(['calendar', 'kpis'])
    l = toggleHidden(l, 'kpis')
    expect(ids(l)).not.toContain('kpis')
    expect(l.pinned).toEqual(['calendar'])
    const fixed = resolveLayout({ order: ['wins', 'bogus' as never], pinned: [], hidden: [], smart: true })
    expect(fixed.order[0]).toBe('wins')
    expect(fixed.order).toHaveLength(11)
  })
})
