import { afterEach, describe, expect, it } from 'vitest'
import { FACETS, FACET_BY_ID, GROWTH_FACETS, HOUR_FACETS, defaultLifeAreas, facetOfCategory, setLifeAreas } from '../facets'
import { computeFacets } from '../insights'
import { fresh, logDay } from './helpers'

afterEach(() => setLifeAreas(undefined))

describe('editable life areas', () => {
  it('defaults match the built-in areas', () => {
    setLifeAreas(undefined)
    expect(FACETS.map((f) => f.id)).toEqual(['deep', 'fitness', 'mind', 'learning', 'family', 'health', 'nutrition', 'sleep'])
  })
  it('rename, add an area that owns a category, and delete one', () => {
    const areas = defaultLifeAreas().map((a) => (a.id === 'learning' ? { ...a, label: 'Books' } : a.id === 'family' ? { ...a, hidden: true } : a))
    areas.push({ id: 'area-x', label: 'Side project', metric: 'hours', categories: ['relax'], color: '#22C55E', growth: true, icon: 'code' })
    setLifeAreas(areas)
    expect(FACET_BY_ID.learning.label).toBe('Books')
    expect(FACETS.some((f) => f.id === 'family')).toBe(false)
    expect(FACET_BY_ID.family.label).toBe('Family') // deleted areas still render on old goals
    expect(HOUR_FACETS.map((f) => f.id)).toContain('area-x')
    expect(GROWTH_FACETS.map((f) => f.id)).toContain('area-x')
    expect(facetOfCategory('relax')).toBe('area-x')
    expect(facetOfCategory('family')).toBeUndefined()
  })
  it('time in a custom area is counted like any other', () => {
    const d = fresh()
    d.templates['weekday-floor'].push({ id: 'x1', start: '22:00', end: '22:30', title: 'Build', details: '', category: 'relax' })
    logDay(d, '2026-11-18', 'floor')
    setLifeAreas([...defaultLifeAreas(), { id: 'area-x', label: 'Side project', metric: 'hours', categories: ['relax'], color: '#22C55E', growth: true, icon: 'code' }])
    expect(computeFacets(d, [d.days['2026-11-18']])['area-x'].hours).toBe(0.5)
  })
})
