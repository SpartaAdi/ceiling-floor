import type { AppData, Block, BlockStatus, DayLog, DayResult, OffDay, PassKind } from '../types'
import { templateFor, toMin } from './time'

/** Pure mutations on a draft AppData. The store clones before calling these. */

export const ensureDay = (d: AppData, date: string): DayLog =>
  (d.days[date] ??= { date, blocks: [], statuses: {}, habits: {}, updatedAt: Date.now() })

/** Snapshot the day's routine (usual or light) so ticks and day edits have blocks to attach to. */
export function ensureSnapshot(d: AppData, date: string): DayLog {
  const day = ensureDay(d, date)
  if (!day.blocks.length && !day.custom) {
    const tk = templateFor(date, !!day.light)
    day.blocks = structuredClone(d.templates[tk])
    day.template = tk
  }
  return day
}

/**
 * Switch a day between your usual and your Light routine. Blocks you added
 * yourself (and their ticks) stay; a day you planned yourself keeps its blocks.
 */
export function setDayLight(d: AppData, date: string, light: boolean) {
  const day = ensureDay(d, date)
  if (light) day.light = true
  else delete day.light
  if (day.pass === 'light' && !light) delete day.pass
  if (!day.custom && (day.blocks.length || day.template)) {
    const tk = templateFor(date, light)
    const adhoc = day.blocks.filter((b) => b.adhoc)
    const keep = Object.fromEntries(adhoc.filter((b) => day.statuses[b.id]).map((b) => [b.id, day.statuses[b.id]]))
    day.blocks = sortByStart([...structuredClone(d.templates[tk]), ...adhoc])
    day.template = tk
    day.statuses = keep
    if (day.minutes) {
      for (const id of Object.keys(day.minutes)) if (!keep[id]) delete day.minutes[id]
      if (!Object.keys(day.minutes).length) delete day.minutes
    }
  }
  day.updatedAt = Date.now()
}

/** Mark a block done (optionally only part of it) or missed. */
export function setBlockDone(d: AppData, date: string, blockId: string, status: BlockStatus, minutes?: number) {
  const day = ensureSnapshot(d, date)
  day.statuses[blockId] = status
  const mins = { ...day.minutes }
  if (status === 'completed' && minutes !== undefined) mins[blockId] = minutes
  else delete mins[blockId]
  if (Object.keys(mins).length) day.minutes = mins
  else delete day.minutes
  day.updatedAt = Date.now()
}

/** Your own verdict for a day (undefined = back to the automatic one). Either way it counts as seen. */
export function setDayResult(d: AppData, date: string, result: DayResult | undefined) {
  const day = ensureDay(d, date)
  if (result) day.result = result
  else delete day.result
  day.confirmed = true
  day.updatedAt = Date.now()
}

/** Spend (or give back) a reward on a day. A light pass also switches the day to the Light routine. */
export function setDayPass(d: AppData, date: string, pass: PassKind | undefined) {
  const day = ensureDay(d, date)
  const was = day.pass
  if (pass) day.pass = pass
  else delete day.pass
  if (pass === 'light' && !day.light) setDayLight(d, date, true)
  if (!pass && was === 'light' && day.light) setDayLight(d, date, false)
  day.updatedAt = Date.now()
}

const sortByStart = (blocks: Block[]) => [...blocks].sort((a, b) => toMin(a.start) - toMin(b.start))

/** Mark (or clear) a travel / sick day: clears the mode so it doesn't count either way. */
export function setDayOff(d: AppData, date: string, off: OffDay | undefined) {
  const day = ensureDay(d, date)
  if (off) {
    day.off = off
    delete day.pass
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
  if (day.minutes) delete day.minutes[id]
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
  delete day.minutes
  day.blocks = []
  day.statuses = {}
  day.template = undefined
  ensureSnapshot(d, date)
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

