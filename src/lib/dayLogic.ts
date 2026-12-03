import type { AppData, Block, BlockStatus, DayLog, DayMode, OffDay } from '../types'
import { templateFor, toMin } from './time'

/** Pure mutations on a draft AppData. The store clones before calling these. */

export const ensureDay = (d: AppData, date: string): DayLog =>
  (d.days[date] ??= { date, blocks: [], statuses: {}, habits: {}, updatedAt: Date.now() })

/** Snapshot the preview (the planned mode, else Ceiling) so pre-mode logs and day edits have blocks to attach to. */
export function ensureSnapshot(d: AppData, date: string): DayLog {
  const day = ensureDay(d, date)
  if (!day.blocks.length && !day.custom) {
    const tk = templateFor(date, day.mode ?? day.plan ?? 'ceiling')
    day.blocks = structuredClone(d.templates[tk])
    day.template = tk
  }
  return day
}

/**
 * Set a day mode: snapshot that mode's template. Blocks start unticked
 * (not done until you tick them — or use "All ✓"); a Miss day marks them ✕.
 * Ticks made before any mode was picked are kept when they were made
 * against the same template.
 */
export function applyDayMode(d: AppData, date: string, mode: DayMode) {
  const day = ensureDay(d, date)
  const tk = templateFor(date, mode)
  if (day.custom) {
    // Your own plan for this day: keep its blocks and ticks, only the mode changes
    day.mode = mode
    delete day.off
    if (mode === 'miss') for (const b of day.blocks) day.statuses[b.id] ??= 'missed'
    if (mode !== 'miss') delete day.missReason
    day.updatedAt = Date.now()
    return
  }
  const keep = !day.mode && day.template === tk ? day.statuses : {}
  // Blocks you quick-added on the day survive a mode change, with their ticks
  const adhoc = day.blocks.filter((b) => b.adhoc)
  const adhocStatus = Object.fromEntries(adhoc.filter((b) => day.statuses[b.id]).map((b) => [b.id, day.statuses[b.id]]))
  day.blocks = sortByStart([...structuredClone(d.templates[tk]), ...adhoc])
  day.template = tk
  day.mode = mode
  delete day.off
  day.statuses = {}
  for (const b of day.blocks) {
    const s: BlockStatus | undefined = adhocStatus[b.id] ?? keep[b.id] ?? (mode === 'miss' && !b.adhoc ? 'missed' : undefined)
    if (s) day.statuses[b.id] = s
  }
  if (mode !== 'miss') delete day.missReason
  day.updatedAt = Date.now()
}

const sortByStart = (blocks: Block[]) => [...blocks].sort((a, b) => toMin(a.start) - toMin(b.start))

/** Mark (or clear) a travel / sick day: clears the mode so it doesn't count either way. */
export function setDayOff(d: AppData, date: string, off: OffDay | undefined) {
  const day = ensureDay(d, date)
  if (off) {
    day.off = off
    delete day.mode
    delete day.plan
    delete day.missReason
  } else delete day.off
  day.updatedAt = Date.now()
}

/** Quick add: a one-off block on this day only (never touches your templates). */
export function addDayBlock(d: AppData, date: string, block: Block, status?: BlockStatus) {
  const day = ensureSnapshot(d, date)
  day.blocks = sortByStart([...day.blocks.filter((b) => b.id !== block.id), { ...block, adhoc: true }])
  if (status) day.statuses[block.id] = status
  else delete day.statuses[block.id]
  day.updatedAt = Date.now()
}

export function removeDayBlock(d: AppData, date: string, id: string) {
  const day = ensureSnapshot(d, date)
  const was = day.blocks.find((b) => b.id === id)
  day.blocks = day.blocks.filter((b) => b.id !== id)
  delete day.statuses[id]
  if (was && !was.adhoc) day.custom = true
  day.updatedAt = Date.now()
}

/** Change one block for this day only (time, length, title, category). Your routine stays as it is. */
export function editDayBlock(d: AppData, date: string, block: Block) {
  const day = ensureSnapshot(d, date)
  const i = day.blocks.findIndex((b) => b.id === block.id)
  if (i < 0) return
  day.blocks[i] = { ...block }
  day.blocks = sortByStart(day.blocks)
  if (!block.adhoc) day.custom = true
  day.updatedAt = Date.now()
}

/** Replace this day's whole plan (e.g. a re-plan after something ran late). */
export function setDayBlocks(d: AppData, date: string, blocks: Block[]) {
  const day = ensureSnapshot(d, date)
  const ids = new Set(blocks.map((b) => b.id))
  for (const id of Object.keys(day.statuses)) if (!ids.has(id)) delete day.statuses[id]
  day.blocks = sortByStart(blocks.map((b) => ({ ...b })))
  day.custom = true
  day.updatedAt = Date.now()
}

/** Start this day from scratch: no blocks, then add your own. */
export function clearDayBlocks(d: AppData, date: string) {
  const day = ensureDay(d, date)
  day.blocks = []
  day.statuses = {}
  day.custom = true
  day.updatedAt = Date.now()
}

/** Throw away this day's edits and go back to the routine for its mode. */
export function resetDayToRoutine(d: AppData, date: string) {
  const day = ensureDay(d, date)
  delete day.custom
  const mode = day.mode
  day.blocks = []
  day.statuses = {}
  day.template = undefined
  if (mode) applyDayMode(d, date, mode)
  day.updatedAt = Date.now()
}

/** Repeat yesterday's meals (plan choices only, not one-off extras). */
export function copyMeals(d: AppData, from: string, to: string) {
  const src = d.days[from]?.meals
  if (!src) return
  const day = ensureDay(d, to)
  day.meals = { ...structuredClone(src), ...(day.meals ?? {}) }
  day.updatedAt = Date.now()
}

export function resetDayLog(d: AppData, date: string) {
  const day = d.days[date]
  if (!day) return
  day.mode = undefined
  day.template = undefined
  day.blocks = []
  day.statuses = {}
  delete day.missReason
  delete day.plan // otherwise today's plan would re-apply immediately
  day.updatedAt = Date.now()
}

/** Plan (or clear) a mode for a future day without logging anything. */
export function setDayPlan(d: AppData, date: string, mode: DayMode | undefined) {
  const day = ensureDay(d, date)
  if (mode) day.plan = mode
  else delete day.plan
  day.updatedAt = Date.now()
}
