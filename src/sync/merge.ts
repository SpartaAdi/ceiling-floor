import type { AppData, Block, DayLog, Settings, SyncMeta, WeekLog } from '../types'
import { routineOf, startMin } from '../../supabase/functions/_shared/rules.ts'

/**
 * Cross-device merge, last-write-wins:
 *  • days and weeks merge one by one (newest `updatedAt` wins)
 *  • within a recent day, each tick and each block merge on their own, so a phone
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

/**
 * Besides its ticks, a day has a plan (its blocks) and a state (closed, day off, your verdict).
 * Last night's sleep, your feedback, the tip for the next day and what the coach learned come at other times, so they merge alone.
 */
const ALONE = ['sleep', 'note', 'next', 'knows'] as const
const PARTS = ['plan', 'state', ...ALONE] as const
type Part = (typeof PARTS)[number]
const PLAN = ['blocks', 'template', 'custom']
const NEITHER = ['statuses', 'minutes', 'habits', 'updatedAt', 'edits']
const partFor = (field: string): Part => (PLAN.includes(field) ? 'plan' : ALONE.find((k) => k === field) ?? 'state')
const fieldsOf = (d: DayLog, part: Part) => Object.entries(d).filter(([k]) => !NEITHER.includes(k) && partFor(k) === part)
const partOf = (d: DayLog, part: Part) => stableStringify(Object.fromEntries(fieldsOf(d, part).filter(([k]) => k !== 'date' && k !== 'draft')))

function partChanged(p: DayLog | undefined, day: DayLog, part: Part) {
  // Taking over the usual routine is not a choice of yours; anything else about the plan is
  if (part === 'plan' && !day.custom && !p?.blocks.length) return !!p?.custom
  return (p ? partOf(p, part) : '{}') !== partOf(day, part)
}

/** A day without a plan of its own follows the routine */
const hasPlan = (d?: DayLog) => !!d && (d.blocks.length > 0 || !!d.custom)
const byId = (blocks: Block[], id: string) => blocks.find((b) => b.id === id)

/** The blocks an edit touched; null when the day got another plan (copied, other routine, back to routine). */
function blocksChanged(p: DayLog | undefined, day: DayLog, routine: Block[]): string[] | null {
  if (!hasPlan(day) || (p?.custom && !day.custom) || routineOf(p, day.date) !== routineOf(day, day.date)) return null
  const was = hasPlan(p) ? p!.blocks : routine
  const gone = was.filter((b) => !byId(day.blocks, b.id))
  const isNew = day.blocks.filter((b) => !byId(was, b.id))
  if (gone.length + isNew.length > 1) return null
  const changed = day.blocks.filter((b) => byId(was, b.id) && stableStringify(b) !== stableStringify(byId(was, b.id)))
  return [...gone, ...isNew, ...changed].map((b) => b.id)
}

/** Takes over one part or one tick of another copy of the day. */
function copyEdit(from: DayLog, to: DayLog, key: string) {
  const part = PARTS.find((p) => p === key)
  if (part) {
    for (const [k] of fieldsOf(to, part)) delete to[k as keyof DayLog]
    Object.assign(to, structuredClone(Object.fromEntries(fieldsOf(from, part))))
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

function stampDay(p: DayLog | undefined, day: DayLog, routine: Block[]) {
  const edits = { ...(p ?? day).edits }
  for (const key of new Set([...markKeys(p), ...markKeys(day)])) if (markOf(p, key) !== markOf(day, key)) edits[key] = day.updatedAt
  for (const part of PARTS) if (part !== 'plan' && partChanged(p, day, part)) edits[part] = day.updatedAt
  if (partChanged(p, day, 'plan')) {
    const ids = blocksChanged(p, day, routine)
    for (const key of ids?.length ? ids.map((id) => `b:${id}`) : ['plan']) edits[key] = day.updatedAt
  }
  day.edits = edits
}

/** The day as it is `now`, without what one change (`before` to `after`) did to it. */
export function revertDay(now: DayLog, before: DayLog | undefined, after: DayLog, routine: Block[]): DayLog {
  const out = structuredClone(now)
  const base: DayLog = before ?? { date: now.date, blocks: [], statuses: {}, habits: {}, updatedAt: 0, draft: true }
  // A plan or state only when nobody else changed it since; or else only its blocks that are still as you left them
  for (const part of PARTS) {
    if (!partChanged(before, after, part)) continue
    if (partOf(now, part) === partOf(after, part)) copyEdit(base, out, part)
    else if (part === 'plan')
      for (const id of blocksChanged(before, after, routine) ?? [])
        if (stableStringify(byId(now.blocks, id)) === stableStringify(byId(after.blocks, id))) putBlock(out, id, byId(hasPlan(before) ? before!.blocks : routine, id))
  }
  for (const key of new Set([...markKeys(base), ...markKeys(after)])) if (markOf(base, key) !== markOf(after, key)) copyEdit(base, out, key)
  return out
}

/** Sorted by time and then id, so every device ends up with the same list */
function putBlock(day: DayLog, id: string, block?: Block) {
  day.blocks = [...day.blocks.filter((b) => b.id !== id), ...(block ? [structuredClone(block)] : [])].sort((a, b) => startMin(a) - startMin(b) || (a.id < b.id ? -1 : 1))
  day.custom = true
}

const isPlanKey = (key: string) => key === 'plan' || key.startsWith('b:')

/** The plan that was chosen last, with every later change to one of its blocks. Returns when each was made. */
function mergePlan(newer: DayLog, older: DayLog, out: DayLog): Record<string, number> {
  const planAt = (d: DayLog) => d.edits!.plan ?? 0
  const lastAt = (d: DayLog) => Math.max(0, ...Object.entries(d.edits!).filter(([k]) => isPlanKey(k)).map(([, t]) => t))
  let [base, other] = planAt(older) > planAt(newer) ? [older, newer] : [newer, older]
  // Without a plan of its own the day follows the other copy, unless it went back to the routine after that
  if (!hasPlan(base) && hasPlan(other) && planAt(base) <= lastAt(other)) [base, other] = [other, base]
  copyEdit(base, out, 'plan')
  const since = planAt(base)
  const at = Object.fromEntries(Object.entries(base.edits!).filter(([k, t]) => isPlanKey(k) && (k === 'plan' || t > since)))
  if (!hasPlan(base) || !hasPlan(other)) return at
  for (const [key, t] of Object.entries(other.edits!)) {
    if (!key.startsWith('b:') || t <= Math.max(since, at[key] ?? 0)) continue
    at[key] = t
    const id = key.slice(2)
    const block = byId(other.blocks, id)
    // A block of the plan that was replaced does not come back; one you added yourself does
    if (block && !block.adhoc && planAt(other) !== since && !byId(base.blocks, id)) continue
    putBlock(out, id, block)
  }
  return at
}

function mergeDay(newer: DayLog, older: DayLog): DayLog {
  if (!newer.edits || !older.edits) return newer
  const edits = Object.fromEntries(Object.entries(newer.edits).filter(([k]) => !isPlanKey(k)))
  const out = structuredClone(newer)
  for (const [key, t] of Object.entries(older.edits)) {
    if (isPlanKey(key) || t <= (edits[key] ?? 0)) continue
    edits[key] = t
    copyEdit(older, out, key)
  }
  Object.assign(edits, mergePlan(newer, older, out))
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
    stampDay(p, day, prev.templates[routineOf(p, key)])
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
