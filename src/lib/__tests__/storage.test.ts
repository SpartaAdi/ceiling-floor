import { describe, expect, it, vi } from 'vitest'
import { LocalStorageAdapter, normalize } from '../../services/storageService'
import { evaluate } from '../../../supabase/functions/_shared/rules.ts'
import { areaColor, areaList, areaLabel, categoryFor } from '../areas'
import { MON, SAT, TUE, fresh, logDay } from './helpers'

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v))

/** A document as the previous version saved it. */
const before = () => ({
  version: 2,
  mealPlan: { slots: [{ id: 's1', time: '05:00', title: 'x', options: [] }], waterGlasses: 9, eatOutPerWeek: 2 },
  myFoods: [{ id: 'f1', name: 'mine' }],
  goals: [{ id: 'g', facet: 'deep', title: 'G', kind: 'hours', target: 5, period: 'week', createdAt: '2026-11-01' }],
  weeks: { [MON]: { weekStart: MON, care: {}, review: { rating: 4, wentWell: 'text' }, plan: { priorities: [{ facet: 'deep', note: 'n' }] } } },
  templates: { weekday: [{ id: 'a', start: '09:00', end: '10:00', title: 'Course', details: '', category: 'cat-1' }], weekend: [] },
  habits: [{ id: 'meds', label: 'Meds', kind: 'daily', facet: 'fitness', times: ['09:00', '21:00'] }],
  days: {
    [MON]: {
      date: MON, blocks: [{ id: 'a', start: '09:00', end: '10:00', title: 'Course', details: '', category: 'cat-1' }, { id: 'b', start: '11:00', end: '12:00', title: 'Old', details: '', category: 'cat-gone' }],
      statuses: { a: 'completed', b: 'completed' }, habits: { meds: true }, meals: { s1: { status: 'done', optionIds: ['z'] } }, foodLog: [{ id: 'q', time: '10:00', name: 'n', qty: 1 }],
      water: 5, energy: 4, reflection: { win: 'w' }, confirmed: true, updatedAt: 111,
    },
    [TUE]: { date: TUE, blocks: [], statuses: {}, habits: {}, pass: 'break', updatedAt: 112 },
  },
  settings: {
    theme: 'dark', targets: { ceiling: 5, floor: 2, miss: 0 }, facetTargets: { deep: 9 }, addedHabits: ['exercise', 'sleep'], areasVersion: 2, dashboard: { v: 2 },
    categories: [{ id: 'cat-1', label: 'Course', color: '#111111', facet: 'deep' }], hiddenCategories: ['mind'],
    lifeAreas: [
      { id: 'deep', label: 'Work & Growth', metric: 'hours', categories: ['deep', 'learning'], color: '#2563EB', growth: true, icon: 'brain', weight: 45, goal: { weekday: 60, weekend: 240 } },
      { id: 'fitness', label: 'Fitness & Care', metric: 'hours', categories: ['fitness', 'mind', 'health', 'care'], color: '#0D9488', growth: true, icon: 'dumbbell', weight: 35 },
      { id: 'family', label: 'Family & Chill', metric: 'hours', categories: ['family', 'relax'], color: '#DB2777', growth: false, icon: 'heart', weight: 20 },
      { id: 'office', label: 'Office', metric: 'hours', categories: ['work'], color: '#64748B', growth: false, icon: 'briefcase', weight: 0 },
    ],
  },
  meta: { sections: { settings: 50 }, tombstones: { 'day:2026-11-01': 5 } },
})

describe('opening data from the previous version', () => {
  it('keeps everything the new screens no longer show, untouched', () => {
    const src = before()
    const d = normalize(copy(src))
    expect(d.mealPlan).toEqual(src.mealPlan)
    expect(d.myFoods).toEqual(src.myFoods)
    expect(d.goals).toEqual(src.goals)
    expect(d.weeks).toEqual(src.weeks)
    expect(d.days).toEqual(src.days)
    expect(d.habits).toEqual(src.habits)
    expect(d.meta).toEqual(src.meta)
    expect(d.settings).toMatchObject({ dashboard: { v: 2 }, facetTargets: { deep: 9 }, categories: src.settings.categories, areasVersion: 3 })
    expect(d.settings.lifeAreas!.find((a) => a.id === 'deep')).toMatchObject({ weight: 45, goal: { weekday: 60, weekend: 240 } })
  })
  it('gives the same result every time, on every device', () => {
    const once = normalize(copy(before()))
    expect(normalize(copy(once))).toEqual(once)
    expect(normalize(copy(before()))).toEqual(once)
  })
  it('own categories count toward their area; an empty weekend has nothing to judge', () => {
    const d = normalize(copy(before()))
    const e = evaluate(d, MON, { date: TUE, minutes: 600 })
    expect(e.done).toEqual({ deep: 60, fitness: 0, family: 0 })
    expect(evaluate(d, TUE, { date: SAT, minutes: 600 }).result).toBe('off')
    expect(evaluate(d, SAT, { date: SAT, minutes: 600 }).balance).toBeNull()
    expect(areaList(d).map((a) => a.label)).toEqual(['Work & Growth', 'Body & Mind', 'Family & Rest'])
  })
  it('data without a meal plan does not get one', () => {
    expect('mealPlan' in normalize(copy(fresh()))).toBe(false)
  })
  it('very old data still opens: hand-picked modes, four routines, weekly care', () => {
    const d = normalize({
      version: 1,
      settings: { theme: 'dark' },
      habits: [{ id: 'meds', label: 'Meds', kind: 'daily', nudgeAfter: '19:30' }, { id: 'old', label: 'Old care', kind: 'weekly' }],
      templates: { 'weekday-ceiling': [{ id: 'r', start: '21:30', end: '22:00', title: 'Reading', details: '', category: 'mind' }] },
      days: { [MON]: { date: MON, mode: 'miss', blocks: [], statuses: {}, habits: {}, updatedAt: 0 } },
      weeks: { [MON]: { weekStart: MON, care: { old: TUE } } },
    })
    expect(d.version).toBe(2)
    expect(d.templates.weekday[0].category).toBe('learning')
    expect(d.habits.find((h) => h.id === 'meds')!.times).toEqual(['19:30'])
    expect(d.habits.find((h) => h.id === 'old')).toMatchObject({ kind: 'daily', perWeek: 1 })
    expect(d.days[TUE].habits.old).toBe(true)
    expect(d.days[MON].result).toBe('missed')
    expect(d.settings.theme).toBe('dark')
  })
  it('rejects anything that is not a backup', () => {
    expect(() => normalize('nope')).toThrow()
    expect(() => normalize([1, 2])).toThrow()
  })
  it('new data survives a save and load unchanged', () => {
    const d = fresh()
    logDay(d, MON, { Gym: 60 })
    expect(normalize(copy(d))).toEqual(copy(d))
  })
})

describe('areas on screen', () => {
  it('names, colours for light and dark, and the category a block gets', () => {
    const d = fresh()
    expect(areaLabel(d, 'family')).toBe('Family & Rest')
    expect(areaLabel(d, null)).toBe('Everything else')
    expect(areaColor('#3b74e6')).toEqual({ light: '#3b74e6', dark: '#7aa5ff' })
    expect(areaColor('#112233').light).toBe('#112233')
    expect(categoryFor(d, 'fitness')).toBe('fitness')
    expect(categoryFor(d, null)).toBe('other')
  })
})

describe('saved data that cannot be read', () => {
  it('is set aside, never lost under a fresh start', async () => {
    const box = new Map<string, string>([['k', '{"days": broken']])
    vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) })
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    const s = new LocalStorageAdapter('k')
    expect(await s.load()).toBeNull()
    await s.save(fresh())
    expect(box.get('k:unreadable')).toBe('{"days": broken')
    err.mockRestore()
    vi.unstubAllGlobals()
  })
})
