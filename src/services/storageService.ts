import { dayTypeOf, toMin } from '../lib/time'
import type { AppData, Block, TemplateKey } from '../types'
import { createDefaultData } from '../data/defaults'
import { DEFAULT_AREAS, upgradeSettings } from '../../supabase/functions/_shared/rules.ts'

/**
 * Storage adapter contract. Async on purpose so a remote backend
 * (e.g. Supabase) can be dropped in without touching the UI layer.
 */
export interface StorageAdapter {
  load(): Promise<AppData | null>
  save(data: AppData): Promise<void>
  clear(): Promise<void>
}

export const STORAGE_KEY = 'cfm:data:v1'

export class LocalStorageAdapter implements StorageAdapter {
  constructor(private key = STORAGE_KEY) {}

  async load() {
    let raw: string | null = null
    try {
      raw = localStorage.getItem(this.key)
      return raw ? normalize(JSON.parse(raw)) : null
    } catch (err) {
      console.error('Saved data could not be read', err)
      // The next save would replace the only copy, so keep it aside
      if (raw) localStorage.setItem(`${this.key}:unreadable`, raw)
      return null
    }
  }

  async save(data: AppData) {
    try {
      localStorage.setItem(this.key, JSON.stringify(data))
    } catch (err) {
      console.error('Save failed', err)
    }
  }

  async clear() {
    try {
      localStorage.removeItem(this.key)
    } catch {
      /* storage unavailable */
    }
  }
}

// Swap this single line to plug in another backend later.
export const storage: StorageAdapter = new LocalStorageAdapter()

const TEMPLATE_KEYS: TemplateKey[] = ['weekday', 'weekend']

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** Validate + fill gaps so older or hand-edited backups still load. Throws on garbage. */
export function normalize(input: unknown): AppData {
  if (!isObj(input)) throw new Error('Not a valid backup file')
  const base = createDefaultData()
  const templates = { ...base.templates }
  if (isObj(input.templates)) {
    for (const k of TEMPLATE_KEYS) {
      const t = input.templates[k]
      if (Array.isArray(t)) templates[k] = t as AppData['templates'][TemplateKey]
    }
    // Four Ceiling / Floor routines → Weekday and Weekend. Your weekday ceiling
    // becomes Weekday; Weekend starts from the new balanced default.
    const oldWeekday = input.templates['weekday-ceiling']
    if (!('weekday' in input.templates) && Array.isArray(oldWeekday)) templates.weekday = oldWeekday as Block[]
  }
  const settingsIn = isObj(input.settings) ? input.settings : {}
  const out: AppData = {
    version: 2,
    templates,
    habits: Array.isArray(input.habits) ? (input.habits as AppData['habits']) : base.habits,
    days: isObj(input.days) ? (input.days as AppData['days']) : {},
    weeks: isObj(input.weeks) ? (input.weeks as AppData['weeks']) : {},
    goals: Array.isArray(input.goals) ? (input.goals as AppData['goals']) : [],
    // The previous version's data travels along untouched
    ...(input.mealPlan !== undefined && input.mealPlan !== null ? { mealPlan: input.mealPlan } : {}),
    ...(Array.isArray(input.myFoods) && input.myFoods.length ? { myFoods: input.myFoods } : {}),
    settings: {
      theme: base.settings.theme,
      ...(settingsIn as Partial<AppData['settings']>),
      addedHabits: Array.isArray(settingsIn.addedHabits) ? (settingsIn.addedHabits as string[]) : [],
    },
  }
  if (isObj(input.meta)) {
    const m = input.meta as Partial<NonNullable<AppData['meta']>>
    out.meta = { sections: isObj(m.sections) ? m.sections : {}, tombstones: isObj(m.tombstones) ? (m.tombstones as Record<string, number>) : {} }
  }
  if (input.version !== 2) migrateToV2(out)
  fixOvernightSleep(out)
  migrateDayModes(out)
  migrateTemplateRefs(out)
  migrateWeeklyCare(out)
  for (const h of out.habits) {
    // The old nudge time becomes a reminder time; the Night Care pill is gone
    const old = h as { nudgeAfter?: string; evening?: boolean }
    if (old.nudgeAfter && !h.times?.length) h.times = [old.nudgeAfter]
    delete old.nudgeAfter
    delete old.evening
  }
  if (((settingsIn.areasVersion as number | undefined) ?? 1) < 2) migrateToScoredAreas(out)
  // Newer default habits appear once for existing users (deleting them afterwards sticks)
  for (const id of ['exercise', 'sleep']) {
    const added = out.settings.addedHabits ?? []
    if (added.includes(id)) continue
    if (id === 'sleep') sleepToHabit(out)
    if (!out.habits.some((h) => h.id === id)) {
      const def = createDefaultData().habits.find((h) => h.id === id)!
      const at = out.habits.findIndex((h) => h.id === 'eatright')
      out.habits.splice(at >= 0 ? at + 1 : out.habits.filter((h) => h.kind === 'daily').length, 0, def)
    }
    out.settings.addedHabits = [...added, id]
  }
  out.settings = upgradeSettings(out.settings)
  return out
}

/**
 * Old "1x a week" care habits become essentials done once a week, and the
 * day each was done moves onto that day like any other habit tick. Idempotent.
 */
function migrateWeeklyCare(d: AppData) {
  const weekly = new Set(d.habits.filter((h) => h.kind === 'weekly').map((h) => h.id))
  for (const h of d.habits) {
    if (h.kind !== 'weekly') continue
    h.kind = 'daily'
    if (!h.perWeek && !h.days) h.perWeek = 1
  }
  for (const w of Object.values(d.weeks)) {
    if (!w?.care) continue
    for (const [id, date] of Object.entries(w.care)) {
      if (!date || !(weekly.has(id) || d.habits.some((h) => h.id === id))) continue
      const day = (d.days[date] ??= { date, blocks: [], statuses: {}, habits: {}, updatedAt: 1 })
      day.habits[id] = true
      delete w.care[id]
    }
  }
}

/**
 * One usual routine per day type now: no Light routine, and travel / sick are
 * one "doesn't count" day. Past days keep their blocks, so their scores stay.
 * Idempotent.
 */
function migrateTemplateRefs(d: AppData) {
  for (const day of Object.values(d.days)) {
    if (!day) continue
    const t = day.template as string | undefined
    if (t && !TEMPLATE_KEYS.includes(t as TemplateKey)) day.template = dayTypeOf(day.date || '')
    delete (day as { light?: boolean }).light
    if (day.off) day.off = 'off'
  }
}

/**
 * Sleep used to stop at "23:59" (≈2h). It really ends next morning, so a Sleep
 * block ending at midnight now ends when that routine's day starts (≈7–8h).
 * Idempotent: runs on every load, so older synced copies get fixed too.
 */
function fixOvernightSleep(d: AppData) {
  const fix = (blocks: unknown) => {
    if (!Array.isArray(blocks)) return
    const list = blocks as Block[]
    const wake = list
      .filter((b) => b.category !== 'rest' && toMin(b.start) < 12 * 60)
      .map((b) => b.start)
      .sort()[0] ?? '06:00'
    for (const b of list) {
      if (b.category === 'rest' && (b.end === '23:59' || b.end === '00:00') && toMin(b.start) >= 18 * 60) b.end = wake
    }
  }
  Object.values(d.templates).forEach(fix)
  Object.values(d.days).forEach((day) => fix(day?.blocks))
}

/**
 * Sleep is a yes/no "Slept on time" check now, not a timeline block: drop
 * Sleep blocks from your routines (past days keep theirs) and move "lights
 * out" session goals onto the new habit. Runs once.
 */
function sleepToHabit(d: AppData) {
  for (const k of Object.keys(d.templates) as TemplateKey[]) d.templates[k] = d.templates[k].filter((b) => b.category !== 'rest')
  for (const g of d.goals) if (g.facet === 'sleep' && g.kind === 'sessions') Object.assign(g, { kind: 'habit', habitId: 'sleep' })
}

/**
 * Ceiling / Floor / Miss → automatic scoring. A Miss stays Missed (your call
 * back then), and every day you had logged counts as closed. Idempotent, so older synced copies convert too.
 */
function migrateDayModes(d: AppData) {
  for (const day of Object.values(d.days) as (AppData['days'][string] & { mode?: string; plan?: string })[]) {
    if (!day) continue
    if (day.mode) {
      if (day.mode === 'miss' && !day.result) day.result = 'missed'
      day.confirmed = true
      delete day.mode
    }
    delete day.plan
  }
}

/** Much older versions had eight life areas; these folded into the three. */
const LEGACY_AREA_MAP: Record<string, string> = { deep: 'deep', learning: 'deep', fitness: 'fitness', mind: 'fitness', health: 'fitness', nutrition: 'fitness', sleep: 'fitness', family: 'family' }

/** Eight life areas → three, for data older than areasVersion 2. Areas you created yourself are kept. */
function migrateToScoredAreas(d: AppData) {
  const map = (id?: string) => (id && LEGACY_AREA_MAP[id]) || id
  const custom = (d.settings.lifeAreas ?? []).filter((a) => !(a.id in LEGACY_AREA_MAP) && !['office', 'chores'].includes(a.id) && !a.hidden)
  if (custom.length) {
    const taken = new Set(custom.flatMap((a) => a.categories))
    d.settings.lifeAreas = [...DEFAULT_AREAS.map((a) => ({ ...a, categories: a.categories.filter((c) => !taken.has(c)) })), ...custom.map((a) => ({ ...a, weight: 0 }))]
  } else delete d.settings.lifeAreas
  for (const h of d.habits) if (h.facet) h.facet = map(h.facet)
  for (const g of d.goals) g.facet = map(g.facet as string)
  for (const c of d.settings.categories ?? []) if (c.facet) c.facet = map(c.facet)
  d.settings.facetTargets = {}
  d.settings.areasVersion = 2
}

/** v1 → v2: Reading gets its own category; habits gain facets; Eat Right added. */
function migrateToV2(d: AppData) {
  const fixBlocks = (blocks: Block[]) =>
    blocks.forEach((b) => {
      if (b.category === 'mind' && /read/i.test(b.title)) b.category = 'learning'
    })
  Object.values(d.templates).forEach(fixBlocks)
  Object.values(d.days).forEach((day) => fixBlocks(day.blocks))
  const defaults = createDefaultData().habits
  for (const h of d.habits) {
    const def = defaults.find((x) => x.id === h.id)
    if (def?.facet && !h.facet) h.facet = def.facet
  }
  if (!d.habits.some((h) => h.id === 'eatright')) {
    const eat = defaults.find((h) => h.id === 'eatright')!
    const lastDaily = d.habits.map((h) => h.kind).lastIndexOf('daily')
    d.habits.splice(lastDaily + 1, 0, eat)
  }
}

const backupName = () => `ceiling-floor-backup-${new Date().toISOString().slice(0, 10)}.json`

/**
 * Back up to iCloud Drive, Google Drive or Files: opens the share sheet with
 * the backup file (iPhone, iPad, Mac Safari, Android). Where sharing files
 * isn't supported it downloads instead. The file goes only where you send it.
 */
export async function shareBackup(data: AppData): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([JSON.stringify(data, null, 2)], backupName(), { type: 'application/json' })
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: 'Ceiling and floor backup' })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  exportJSON(data)
  return 'downloaded'
}

function exportJSON(data: AppData) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = backupName()
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function importJSON(file: File): Promise<AppData> {
  const d = JSON.parse(await file.text())
  // Anything else would load as an empty app and replace everything
  const isObject = (x: unknown) => !!x && typeof x === 'object' && !Array.isArray(x)
  if (!isObject(d) || !isObject(d.days) || !isObject(d.templates) || !Array.isArray(d.habits)) throw new Error('Not a backup from this app')
  return normalize(d)
}
