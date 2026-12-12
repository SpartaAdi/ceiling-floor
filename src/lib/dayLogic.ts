import type { AppData, Block, BlockStatus, DayLog, DayResult, OffDay, PassKind } from '../types'
import { templateFor, toMin } from './time'

/** Pure mutations on a draft AppData. The store clones before calling these. */

export const ensureDay = (d: AppData, date: string): DayLog =>
  (d.days[date] ??= { date, blocks: [], statuses: {}, habits: {}, updatedAt: Date.now() })

/** Snapshot the day's routine so ticks and day edits have blocks to attach to. */
export function ensureSnapshot(d: AppData, date: string): DayLog {
  const day = ensureDay(d, date)
  if (!day.blocks.length && !day.custom) {
    const tk = templateFor(date)
    day.blocks = structuredClone(d.templates[tk])
    day.template = tk
  }
  return day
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

/** Spend (or give back) a reward on a day. The routine stays as it is. */
export function setDayPass(d: AppData, date: string, pass: PassKind | undefined) {
  const day = ensureDay(d, date)
  if (pass) day.pass = pass
  else delete day.pass
  day.updatedAt = Date.now()
}

const sortByStart = (blocks: Block[]) => [...blocks].sort((a, b) => toMin(a.start) - toMin(b.start))

/** Mark (or clear) a day that doesn't count (travel, sick, a day out). */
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

/** The blocks a day has: its own plan, or the routine for that day if it has none yet. */
export function blocksOfDay(d: AppData, date: string): Block[] {
  const day = d.days[date]
  return day && (day.blocks.length || day.custom) ? day.blocks : d.templates[templateFor(date)]
}

/**
 * Plan a day like another one: its blocks (times, titles, categories) become
 * this day's plan, all still to do. Ticks already on this day go.
 */
export function copyDayBlocks(d: AppData, from: string, to: string) {
  const stamp = Date.now().toString(36)
  const blocks = blocksOfDay(d, from).map(({ adhoc: _adhoc, ...b }, i) => ({ ...b, id: `copy-${stamp}${i}` }))
  const day = ensureDay(d, to)
  day.blocks = sortByStart(blocks)
  day.statuses = {}
  delete day.minutes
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

