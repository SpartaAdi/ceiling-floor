import type { AppData, DayLog } from '../types'
import { routineOf } from '../../supabase/functions/_shared/rules.ts'
import { revertDay, stableStringify } from '../sync/merge'

/** What a change replaced: only the days and sections it touched. */
export interface UndoPatch {
  days: Record<string, { before?: DayLog; after?: DayLog }>
  sections: Partial<Pick<AppData, 'templates' | 'habits' | 'settings'>>
}
const SECTIONS = ['templates', 'habits', 'settings'] as const
/** Edit times are bookkeeping, not content */
const same = (a?: DayLog, b?: DayLog) => stableStringify({ ...a, edits: undefined }) === stableStringify({ ...b, edits: undefined })

export function undoPatch(prev: AppData, next: AppData): UndoPatch {
  const patch: UndoPatch = { days: {}, sections: {} }
  for (const key of new Set([...Object.keys(prev.days), ...Object.keys(next.days)])) {
    const [before, after] = [prev.days[key], next.days[key]]
    if (before !== after && !same(before, after)) patch.days[key] = { before, after }
  }
  for (const k of SECTIONS) if (stableStringify(prev[k]) !== stableStringify(next[k])) Object.assign(patch.sections, { [k]: prev[k] })
  return patch
}

/** Puts it back on a draft; anything else that changed since, also on another device, stays. */
export function applyUndo(d: AppData, patch: UndoPatch) {
  for (const [key, { before, after }] of Object.entries(patch.days)) {
    const now = d.days[key]
    const day = same(now, after) ? structuredClone(before) : now && after && revertDay(now, before, after, d.templates[routineOf(before, key)])
    if (day) d.days[key] = { ...day, updatedAt: Math.max(Date.now(), (now?.updatedAt ?? 0) + 1) }
    else delete d.days[key]
  }
  Object.assign(d, structuredClone(patch.sections))
}
