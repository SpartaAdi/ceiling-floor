import { describe, expect, it } from 'vitest'
import { arrange, defaultLayout, move, resolveLayout, toggleHidden, togglePin } from '../dashboardLayout'
import type { DashboardLayout } from '../../types'

const ids = (l: DashboardLayout, s = {}) => arrange(l, s).map((p) => p.id)

describe('dashboard layout', () => {
  it('defaults to headline numbers pinned and four reports shown', () => {
    const l = defaultLayout()
    expect(ids(l)).toEqual(['kpis', 'facets', 'calendar', 'insights'])
    expect(l.order).toHaveLength(12)
  })
  it('a layout saved before the minimal dashboard keeps its pins and tucks the rest away once', () => {
    const old = resolveLayout({ order: [], pinned: ['kpis', 'wins'], hidden: [], smart: true })
    expect(ids(old)).toEqual(['kpis', 'wins', 'facets', 'calendar', 'insights'])
    expect(old.v).toBe(3)
    // After that, what you show stays shown
    const again = resolveLayout(toggleHidden(old, 'trend'))
    expect(ids(again)).toContain('trend')
  })
  it('pinning the calendar puts it right under the other pins', () => {
    const l = togglePin(defaultLayout(), 'calendar')
    expect(ids(l).slice(0, 2)).toEqual(['kpis', 'calendar'])
    expect(arrange(l, {})[1].pinned).toBe(true)
  })
  it('smart order lifts urgent widgets below pins, with a reason, and sinks empty ones', () => {
    const l = defaultLayout()
    const placed = arrange(l, { insights: { score: 1, reason: '2 things need attention' }, facets: { score: -2 } })
    expect(placed.map((p) => p.id).slice(0, 2)).toEqual(['kpis', 'insights'])
    expect(placed[1].reason).toBe('2 things need attention')
    expect(placed.at(-1)!.id).toBe('facets')
    // Pins never move, and smart off keeps your order
    expect(ids({ ...l, smart: false }, { insights: { score: 9 } }).at(-1)).toBe('insights')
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
    expect(fixed.order).toHaveLength(12)
  })
})
