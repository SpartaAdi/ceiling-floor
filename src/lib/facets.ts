import type { LucideIcon } from 'lucide-react'
import {
  BookOpen,
  Brain,
  Briefcase,
  Code,
  Coffee,
  Coins,
  Dumbbell,
  Gamepad2,
  Heart,
  HeartPulse,
  Languages,
  Leaf,
  Moon,
  Music,
  Palette,
  Plane,
  Salad,
  Sparkles,
  Sprout,
  Sun,
  Users,
} from 'lucide-react'
import type { AppData, Block, Category, FacetId, LifeArea, TemplateKey } from '../types'
import { endMin, toKey, toMin } from './time'
import { customFacet } from './categories'
import { CATEGORY_META } from '../data/defaults'

export interface FacetDef {
  id: FacetId
  label: string
  sub: string
  /** hours = time invested; adherence = % kept (blocks + linked habits) */
  metric: 'hours' | 'adherence'
  categories: Category[]
  color: string
  /** Counts toward "Growth Hours" */
  growth: boolean
  Icon: LucideIcon
  /** Share of the day score (0 = tracked, not scored) */
  weight: number
  /** Daily goal in minutes; missing = 70% of what your routine plans */
  goal?: { weekday?: number; weekend?: number }
}

/** Icons you can pick for a life area (stored by key). */
export const AREA_ICONS: Record<string, LucideIcon> = {
  brain: Brain, dumbbell: Dumbbell, leaf: Leaf, book: BookOpen, heart: Heart, pulse: HeartPulse, salad: Salad, moon: Moon,
  briefcase: Briefcase, code: Code, coins: Coins, users: Users, music: Music, palette: Palette, languages: Languages,
  coffee: Coffee, gamepad: Gamepad2, plane: Plane, sun: Sun, sprout: Sprout, sparkles: Sparkles,
}
const iconKey = (I: LucideIcon) => Object.keys(AREA_ICONS).find((k) => AREA_ICONS[k] === I) ?? 'sparkles'

/**
 * Three scored areas make up the day score (weights 40 / 35 / 25); Office and
 * Routine & Chores are tracked for time but never scored.
 */
export const DEFAULT_FACETS: FacetDef[] = [
  { id: 'deep', label: 'Work & Growth', sub: 'Deep work • Study • Reading', metric: 'hours', categories: ['deep', 'learning'], color: '#2563EB', growth: true, Icon: Brain, weight: 40 },
  { id: 'fitness', label: 'Fitness & Care', sub: 'Gym • Yoga • Self-care', metric: 'hours', categories: ['fitness', 'mind', 'health', 'care'], color: '#0D9488', growth: true, Icon: Dumbbell, weight: 35 },
  { id: 'family', label: 'Family & Chill', sub: 'Family • Play • Relax', metric: 'hours', categories: ['family', 'relax'], color: '#DB2777', growth: false, Icon: Heart, weight: 25 },
  { id: 'office', label: 'Office', sub: 'Job hours • Not scored', metric: 'hours', categories: ['work'], color: '#64748B', growth: false, Icon: Briefcase, weight: 0 },
  { id: 'chores', label: 'Routine & Chores', sub: 'Meals • Errands • Not scored', metric: 'hours', categories: ['meal', 'rest'], color: '#A16207', growth: false, Icon: Coffee, weight: 0 },
]

/** Older life areas fold into the scored ones (habits, goals and priorities follow). */
export const LEGACY_AREA_MAP: Record<string, FacetId> = {
  deep: 'deep',
  learning: 'deep',
  fitness: 'fitness',
  mind: 'fitness',
  health: 'fitness',
  nutrition: 'fitness',
  sleep: 'fitness',
  family: 'family',
}

/** Default areas as editable settings (what "Reset" goes back to). */
export const defaultLifeAreas = (): LifeArea[] =>
  DEFAULT_FACETS.map((f) => ({ id: f.id, label: f.label, sub: f.sub, metric: f.metric, categories: [...f.categories], color: f.color, growth: f.growth, icon: iconKey(f.Icon), weight: f.weight }))

const toDef = (a: LifeArea): FacetDef => ({ ...a, sub: a.sub ?? '', Icon: AREA_ICONS[a.icon] ?? Sparkles, weight: a.weight ?? 0 })

// Live bindings: every screen reads the current areas. Hidden (deleted) areas
// stay in FACET_BY_ID so old goals and habits still render.
export let FACETS: FacetDef[] = DEFAULT_FACETS
/** id → area, with older area ids (Learning, Mind…) pointing at the area they folded into, so stray old data never breaks a screen. */
const byId = (defs: FacetDef[]) => {
  const map = Object.fromEntries(defs.map((f) => [f.id, f])) as Record<FacetId, FacetDef>
  for (const [old, now] of Object.entries(LEGACY_AREA_MAP)) if (!map[old] && map[now]) map[old] = map[now]
  return map
}
export let FACET_BY_ID = byId(FACETS)
export let HOUR_FACETS = FACETS.filter((f) => f.metric === 'hours')
export let GROWTH_FACETS = FACETS.filter((f) => f.growth)

let lastAreas: LifeArea[] | undefined
/** Called by the store on every render with your synced life areas (undefined = defaults). */
export function setLifeAreas(areas: LifeArea[] | undefined) {
  if (areas === lastAreas && FACETS) return
  lastAreas = areas
  const all = areas ? areas.map(toDef) : DEFAULT_FACETS
  const hidden = new Set((areas ?? []).filter((a) => a.hidden).map((a) => a.id))
  FACETS = all.filter((f) => !hidden.has(f.id))
  FACET_BY_ID = byId([...DEFAULT_FACETS, ...all])
  HOUR_FACETS = FACETS.filter((f) => f.metric === 'hours')
  GROWTH_FACETS = FACETS.filter((f) => f.growth)
}
export const ADHERENCE_TARGET = 80

export const facetOfCategory = (c: Category): FacetId | undefined => FACETS.find((f) => f.categories.includes(c))?.id ?? customFacet(c)

/** Every block category that counts toward one of these areas (built-in, your own, and any used in your plans). */
export function categoriesForAreas(d: AppData, areas: FacetId[]): string[] {
  const lifeAreas = d.settings.lifeAreas ?? defaultLifeAreas()
  const custom = d.settings.categories ?? []
  const used = [...Object.values(d.templates).flat(), ...Object.values(d.days).flatMap((x) => x?.blocks ?? [])].map((b) => b.category)
  const all = new Set([...lifeAreas.flatMap((a) => a.categories), ...custom.map((c) => c.id), ...used])
  const owner = (c: string) => lifeAreas.find((a) => a.categories.includes(c))?.id ?? custom.find((x) => x.id === c)?.facet
  return [...all].filter((c) => {
    const o = owner(c)
    return !!o && areas.includes(o)
  }).sort()
}

/** Names the server needs for notifications: each reminded category, and each habit's area. */
export function reminderLabels(d: AppData, cats: string[]): Record<string, string> {
  const lifeAreas = d.settings.lifeAreas ?? defaultLifeAreas()
  const out: Record<string, string> = {}
  for (const c of cats) out[c] = (CATEGORY_META as Record<string, { label: string }>)[c]?.label ?? d.settings.categories?.find((x) => x.id === c)?.label ?? 'Other'
  for (const h of d.habits) if (h.facet && h.times?.length) out[h.facet] = lifeAreas.find((a) => a.id === h.facet)?.label ?? h.facet
  return out
}

export const blockMinutes = (b: Block) => Math.max(0, endMin(b.start, b.end) - toMin(b.start))

const minutesByFacet = (blocks: Block[]) => {
  const out: Partial<Record<FacetId, number>> = {}
  for (const b of blocks) {
    const f = facetOfCategory(b.category)
    if (f) out[f] = (out[f] ?? 0) + blockMinutes(b)
  }
  return out
}

const r15 = (m: number) => Math.round(m / 15) * 15

/** What your usual (non-light) routine plans for an area on a weekday / weekend, in minutes. */
export function plannedMinutes(data: AppData, id: FacetId, type: 'weekday' | 'weekend') {
  const tk: TemplateKey = type
  return minutesByFacet(data.templates[tk])[id] ?? 0
}

/**
 * Daily goal (minutes) for an area: yours if set, else 70% of what the
 * routine plans. If your routine plans nothing for the area (an empty
 * routine, or you plan each day yourself), it's 70% of what that day's own
 * plan has, so time you tick always counts.
 */
export function areaGoal(data: AppData, id: FacetId, type: 'weekday' | 'weekend', dayBlocks?: Block[]) {
  const own = FACET_BY_ID[id]?.goal?.[type]
  if (own !== undefined) return own
  const fromRoutine = r15(plannedMinutes(data, id, type) * 0.7)
  if (fromRoutine || !dayBlocks) return fromRoutine
  return r15((minutesByFacet(dayBlocks)[id] ?? 0) * 0.7)
}

/**
 * Weekly hours each area aims for: five weekday goals plus two weekend goals.
 * When your routine plans nothing for an area, it's the average daily goal of
 * the days you planned yourself (last 4 weeks) × 7.
 */
export function autoFacetTargets(data: AppData, today = toKey(new Date())): Record<FacetId, number> {
  const out = {} as Record<FacetId, number>
  // Days you've lived, not ones planned ahead
  const planned = Object.values(data.days)
    .filter((d) => d && d.date <= today && d.blocks.length && !d.off && d.pass !== 'light' && d.pass !== 'break')
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 28)
  for (const f of FACETS) {
    let mins = 5 * areaGoal(data, f.id, 'weekday') + 2 * areaGoal(data, f.id, 'weekend')
    if (!mins && planned.length) {
      const typeOf = (k: string) => ([0, 6].includes(new Date(`${k}T12:00:00`).getDay()) ? 'weekend' : 'weekday')
      mins = (planned.reduce((a, d) => a + areaGoal(data, f.id, typeOf(d.date), d.blocks), 0) / planned.length) * 7
    }
    out[f.id] = Math.round((mins / 60) * 2) / 2
  }
  return out
}

export function facetTargets(data: AppData): Record<FacetId, number> {
  return { ...autoFacetTargets(data), ...data.settings.facetTargets } as Record<FacetId, number>
}

export const fmtH = (h: number) => {
  const r = Math.round(h * 10) / 10
  return `${Number.isInteger(r) ? r : r.toFixed(1)}h`
}
