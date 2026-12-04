import { afterEach, describe, expect, it } from 'vitest'
import { FACETS, FACET_BY_ID, GROWTH_FACETS, HOUR_FACETS, defaultLifeAreas, facetOfCategory, setLifeAreas } from '../facets'
import { computeFacets } from '../insights'
import { fresh, logDay } from './helpers'

afterEach(() => setLifeAreas(undefined))

describe('editable life areas', () => {
  it('defaults match the built-in areas', () => {
    setLifeAreas(undefined)
    expect(FACETS.map((f) => f.id)).toEqual(['deep', 'fitness', 'family', 'office', 'chores'])
    expect(FACETS.map((f) => f.weight)).toEqual([40, 35, 25, 0, 0])
  })
  it('rename, add an area that owns a category, and delete one', () => {
    const areas = defaultLifeAreas().map((a) => (a.id === 'deep' ? { ...a, label: 'Growth' } : a.id === 'family' ? { ...a, hidden: true } : a))
    areas.push({ id: 'area-x', label: 'Side project', metric: 'hours', categories: ['relax'], color: '#22C55E', growth: true, icon: 'code' })
    setLifeAreas(areas)
    expect(FACET_BY_ID.deep.label).toBe('Growth')
    expect(FACETS.some((f) => f.id === 'family')).toBe(false)
    expect(FACET_BY_ID.family.label).toBe('Family & Chill') // deleted areas still render on old goals
    expect(FACET_BY_ID.learning.label).toBe('Growth') // old area ids point at the area they folded into
    expect(HOUR_FACETS.map((f) => f.id)).toContain('area-x')
    expect(GROWTH_FACETS.map((f) => f.id)).toContain('area-x')
    expect(facetOfCategory('relax')).toBe('area-x')
    expect(facetOfCategory('family')).toBeUndefined()
    expect(FACET_BY_ID['area-x'].weight).toBe(0) // new areas are tracked, not scored, until you give them a weight
  })
  it('time in a custom area is counted like any other', () => {
    const d = fresh()
    d.templates['weekday-floor'].push({ id: 'x1', start: '22:00', end: '22:30', title: 'Build', details: '', category: 'relax' })
    logDay(d, '2026-11-18', 'light')
    const base = defaultLifeAreas().map((a) => ({ ...a, categories: a.categories.filter((c) => c !== 'relax') }))
    setLifeAreas([...base, { id: 'area-x', label: 'Side project', metric: 'hours', categories: ['relax'], color: '#22C55E', growth: true, icon: 'code' }])
    expect(computeFacets(d, [d.days['2026-11-18']])['area-x'].hours).toBe(0.5)
  })
})
