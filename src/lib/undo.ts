import type { AppData } from '../types'
import { stableStringify } from '../sync/merge'

/** What a change replaced: only the days and sections it touched. */
export interface UndoPatch {
  days: Record<string, AppData['days'][string] | undefined>
  sections: Partial<Pick<AppData, 'templates' | 'habits' | 'settings'>>
}
const SECTIONS = ['templates', 'habits', 'settings'] as const

export function undoPatch(prev: AppData, next: AppData): UndoPatch {
  const patch: UndoPatch = { days: {}, sections: {} }
  for (const key of new Set([...Object.keys(prev.days), ...Object.keys(next.days)])) {
    if (prev.days[key] !== next.days[key] && stableStringify(prev.days[key]) !== stableStringify(next.days[key])) patch.days[key] = prev.days[key]
  }
  for (const k of SECTIONS) if (stableStringify(prev[k]) !== stableStringify(next[k])) Object.assign(patch.sections, { [k]: prev[k] })
  return patch
}

/** Puts it back on a draft; anything else that changed since stays. */
export function applyUndo(d: AppData, patch: UndoPatch) {
  for (const [key, day] of Object.entries(patch.days)) {
    if (day) d.days[key] = { ...structuredClone(day), updatedAt: Math.max(Date.now(), (d.days[key]?.updatedAt ?? 0) + 1) }
    else delete d.days[key]
  }
  Object.assign(d, structuredClone(patch.sections))
}
