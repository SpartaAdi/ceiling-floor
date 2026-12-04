import { afterEach, describe, expect, it } from 'vitest'
import { categoryMeta, pickerCategories, setCategorySettings } from '../categories'
import { facetOfCategory } from '../facets'

afterEach(() => setCategorySettings(undefined, undefined))

describe('block categories', () => {
  it('has Relax built in, counted toward Family & Chill', () => {
    expect(categoryMeta('relax').label).toBe('Relax')
    expect(facetOfCategory('relax')).toBe('family')
  })
  it('your own categories show in the picker and can count toward an area', () => {
    setCategorySettings([{ id: 'cat-x', label: 'Chores', color: '#F97316', facet: 'family' }], ['work'])
    const ids = pickerCategories().map((c) => c.id)
    expect(ids).toContain('cat-x')
    expect(ids).not.toContain('work')
    expect(facetOfCategory('cat-x')).toBe('family')
    // A removed built-in still renders on old blocks
    expect(categoryMeta('work').label).toBe('Office')
  })
  it('a deleted custom category shows as Other on old blocks', () => {
    expect(categoryMeta('cat-gone')).toEqual({ label: 'Other', color: '#94A3B8' })
    expect(facetOfCategory('cat-gone')).toBeUndefined()
  })
})
