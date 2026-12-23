import type { AppData, DayLog, Settings, SyncMeta, WeekLog } from '../types'

/**
 * Cross-device merge, last-write-wins:
 *  • days and weeks merge one by one (newest `updatedAt` wins)
 *  • within a recent day, each tick and the plan merge on their own, so a phone
 *    that has not caught up yet never wipes what the Mac logged
 *  • templates, habits, goals and settings merge as whole sections
 *  • deletions are remembered as tombstones so they don't come back
 *  • theme stays per device
 */

export const SECTIONS = ['templates', 'habits', 'goals', 'mealPlan', 'myFoods', 'settings'] as const
type Section = (typeof SECTIONS)[number]

/** Settings that are per-device and never synced */
const syncedSettings = (s: Settings) => {
  const { theme: _theme, demoLoaded: _demo, ...rest } = s
  return rest
}
const sectionValue = (d: AppData, k: Section) => (k === 'settings' ? syncedSettings(d.settings) : d[k])

/** JSON with sorted keys, so equal data always serialises the same way. */
export function stableStringify(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null'
  if (Array.isArray(v)) return `[${v.map(stableStringify).join(',')}]`
  const o = v as Record<string, unknown>
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${stableStringify(o[k])}`)
    .join(',')}}`
}

/** Days that remember their edits one by one; older ones are settled on every device. */
const RECENT_DAYS = 14
type Marks = Pick<DayLog, 'statuses' | 'minutes' | 'habits'>

const markKeys = (d?: Marks) => (d ? [...Object.keys(d.statuses ?? {}).map((id) => `m:${id}`), ...Object.keys(d.habits ?? {}).map((id) => `h:${id}`)] : [])
const markOf = (d: Marks | undefined, key: string) => {
  const id = key.slice(2)
  return key[0] === 'h' ? !!d?.habits?.[id] : `${d?.statuses?.[id]} ${d?.minutes?.[id]}`
}

/** Besides its ticks, a day has a plan (its blocks) and a state (closed, day off, your verdict). */
const PARTS = ['plan', 'state'] as const
type Part = (typeof PARTS)[number]
const PLAN = ['blocks', 'template', 'custom']
const NEITHER = ['statuses', 'minutes', 'habits', 'updatedAt', 'edits']
const fieldsOf = (d: DayLog, part: Part) => Object.entries(d).filter(([k]) => !NEITHER.includes(k) && PLAN.includes(k) === (part === 'plan'))
const partOf = (d: DayLog, part: Part) => stableStringify(Object.fromEntries(fieldsOf(d, part).filter(([k]) => k !== 'date' && k !== 'draft')))

function partChanged(p: DayLog | undefined, day: DayLog, part: Part) {
  // Taking over the usual routine is not a choice of yours; anything else about the plan is
  if (part === 'plan' && !day.custom && !p?.blocks.length) return !!p?.custom
  return (p ? partOf(p, part) : '{}') !== partOf(day, part)
}

/** Takes over one part or one tick of another copy of the day. */
function copyEdit(from: DayLog, to: DayLog, key: string) {
  if (key === 'plan' || key === 'state') {
    for (const [k] of fieldsOf(to, key)) delete to[k as keyof DayLog]
    Object.assign(to, structuredClone(Object.fromEntries(fieldsOf(from, key))))
    return
  }
  const id = key.slice(2)
  for (const k of key[0] === 'h' ? (['habits'] as const) : (['statuses', 'minutes'] as const)) {
    const v = from[k]?.[id]
    if (v === undefined) delete to[k]?.[id]
    else Object.assign((to[k] ??= {}), { [id]: v })
  }
  if (to.minutes && !Object.keys(to.minutes).length) delete to.minutes
}

function stampDay(p: DayLog | undefined, day: DayLog) {
  const edits = { ...(p ?? day).edits }
  for (const key of new Set([...markKeys(p), ...markKeys(day)])) if (markOf(p, key) !== markOf(day, key)) edits[key] = day.updatedAt
  for (const part of PARTS) if (partChanged(p, day, part)) edits[part] = day.updatedAt
  day.edits = edits
}

/** The day as it is `now`, without what one change (`before` to `after`) did to it. */
export function revertDay(now: DayLog, before: DayLog | undefined, after: DayLog): DayLog {
  const out = structuredClone(now)
  const base: DayLog = before ?? { date: now.date, blocks: [], statuses: {}, habits: {}, updatedAt: 0, draft: true }
  // A plan or state only when nobody else changed it since
  for (const part of PARTS) if (partChanged(before, after, part) && partOf(now, part) === partOf(after, part)) copyEdit(base, out, part)
  for (const key of new Set([...markKeys(base), ...markKeys(after)])) if (markOf(base, key) !== markOf(after, key)) copyEdit(base, out, key)
  return out
}

function mergeDay(newer: DayLog, older: DayLog): DayLog {
  if (!newer.edits || !older.edits) return newer
  const edits = { ...newer.edits }
  const out = structuredClone(newer)
  for (const [key, t] of Object.entries(older.edits)) {
    if (t <= (edits[key] ?? 0)) continue
    edits[key] = t
    copyEdit(older, out, key)
  }
  // A day with only habits ticked has no blocks of its own yet
  if (!out.blocks.length && !out.custom) {
    const full = [newer, older].find((d) => d.blocks.length)
    if (full) Object.assign(out, { blocks: structuredClone(full.blocks), template: full.template })
  }
  if (out.blocks.length || out.custom)
    for (const key of Object.keys(edits)) if (key.startsWith('m:') && !out.blocks.some((b) => b.id === key.slice(2))) copyEdit({ ...out, statuses: {}, minutes: {} }, out, key)
  return { ...out, edits }
}

/** Only the latest days keep their edit times. Depends on the data alone, so every device agrees. */
function trimEdits(days: AppData['days']) {
  for (const key of Object.keys(days).sort().reverse().slice(RECENT_DAYS)) {
    if (!days[key].edits) continue
    const { edits: _edits, ...day } = days[key]
    days[key] = day
  }
  return days
}

const emptyMeta = (): SyncMeta => ({ sections: {}, tombstones: {} })

/**
 * Record what changed between two versions of local data: stamps changed
 * days/weeks/sections and tombstones anything deleted. A stamp is `now`, or just
 * after the version it replaces, so an edit made on top of what you see always
 * wins even if this device's clock runs behind. Mutates and returns `next`.
 */
export function stampChanges(prev: AppData, next: AppData, now: number): AppData {
  const meta: SyncMeta = {
    sections: { ...prev.meta?.sections, ...next.meta?.sections },
    tombstones: { ...prev.meta?.tombstones, ...next.meta?.tombstones },
  }
  const after = (...seen: (number | undefined)[]) => Math.max(now, ...seen.map((t) => (t ?? 0) + 1))
  for (const k of SECTIONS) {
    if (stableStringify(sectionValue(prev, k)) !== stableStringify(sectionValue(next, k))) meta.sections[k] = after(prev.meta?.sections[k])
  }
  for (const [key, day] of Object.entries(next.days)) {
    const p = prev.days[key]
    if (p && p.updatedAt === day.updatedAt) continue
    day.updatedAt = after(p?.updatedAt, meta.tombstones[`day:${key}`])
    stampDay(p, day)
  }
  trimEdits(next.days)
  for (const [key, p] of Object.entries(prev.days)) if (!next.days[key]) meta.tombstones[`day:${key}`] = after(p.updatedAt)
  for (const [key, week] of Object.entries(next.weeks)) {
    const p = prev.weeks[key]
    const strip = (w?: WeekLog) => (w ? stableStringify({ ...w, updatedAt: undefined }) : '')
    if (!p || strip(p) !== strip(week)) week.updatedAt = after(p?.updatedAt, meta.tombstones[`week:${key}`])
  }
  for (const [key, p] of Object.entries(prev.weeks)) if (!next.weeks[key]) meta.tombstones[`week:${key}`] = after(p.updatedAt)
  next.meta = meta
  return next
}

function mergeMap<T extends { updatedAt?: number }>(
  a: Record<string, T>,
  b: Record<string, T>,
  prefix: string,
  tomb: Record<string, number>,
  both: (newer: T, older: T) => T = (newer) => newer,
): Record<string, T> {
  const out: Record<string, T> = {}
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    // A deleted copy is gone before the two are compared, so nothing of it comes back
    const dead = tomb[`${prefix}:${key}`] ?? -1
    const [x, y] = [a[key], b[key]].map((v) => (v && (v.updatedAt ?? 0) > dead ? v : undefined))
    if (!x || !y) {
      if (x || y) out[key] = (x ?? y)!
      continue
    }
    // Copies of the same age: every device picks the same one, or they would keep sending theirs
    const age = (y.updatedAt ?? 0) - (x.updatedAt ?? 0) || (stableStringify(y) > stableStringify(x) ? 1 : 0)
    out[key] = age > 0 ? both(y, x) : both(x, y)
  }
  return out
}

/** Merge two copies of the data. `local` keeps its per-device settings. */
export function mergeData(local: AppData, remote: AppData): AppData {
  const lm = local.meta ?? emptyMeta()
  const rm = remote.meta ?? emptyMeta()
  const tombstones: Record<string, number> = { ...lm.tombstones }
  for (const [k, t] of Object.entries(rm.tombstones)) tombstones[k] = Math.max(tombstones[k] ?? 0, t)

  const sections: SyncMeta['sections'] = {}
  const pickSection = <K extends Section>(k: K): AppData[K] => {
    const lt = lm.sections[k] ?? 0
    const rt = rm.sections[k] ?? 0
    sections[k] = Math.max(lt, rt) || undefined
    if (!sections[k]) delete sections[k]
    // Same age: keep whichever copy has it (a new device has no meal plan, and must not erase yours)
    return rt > lt || (rt === lt && local[k] === undefined) ? remote[k] : local[k]
  }

  const settings = pickSection('settings')
  return {
    version: 2,
    templates: pickSection('templates'),
    habits: pickSection('habits'),
    goals: pickSection('goals'),
    mealPlan: pickSection('mealPlan'),
    myFoods: pickSection('myFoods'),
    settings: { ...settings, theme: local.settings.theme, demoLoaded: local.settings.demoLoaded },
    days: trimEdits(mergeMap<DayLog>(local.days, remote.days, 'day', tombstones, mergeDay)),
    weeks: mergeMap<WeekLog>(local.weeks, remote.weeks, 'week', tombstones),
    meta: { sections, tombstones },
  }
}

/** True when two copies hold the same synced content (ignores per-device settings). */
export function sameSynced(a: AppData, b: AppData): boolean {
  const canon = (d: AppData) => ({ ...d, settings: syncedSettings(d.settings) })
  return stableStringify(canon(a)) === stableStringify(canon(b))
}
