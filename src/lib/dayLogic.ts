import type { AppData, Block, DayLog, DayResult, Knows, Reason, Sleep, TemplateKey } from '../types'
import { likelyReason } from '../../supabase/functions/_shared/coach.ts'
import { blockLen, blocksOf, endMin, evaluate, habitState, isLogged, routineOf, startMin, takesStart, type Clock, type Move } from '../../supabase/functions/_shared/rules.ts'
import { areaLabel, categoryFor } from './areas'
import { templateFor } from './time'

/** Pure changes on a draft of the data. The store clones before calling these. */

/** A block can run up to 3h longer than planned. */
export const MAX_EXTRA = 180

const uid = () => `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
export const newId = uid
/** Minutes since midnight → "HH:MM"; midnight at the end of a day is "23:59" */
export const hhmm = (min: number) => {
  if (min === 1440) return '23:59'
  const m = ((min % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
export const overlap = (a: Block, b: Block) => startMin(a) < endMin(b) && startMin(b) < endMin(a)
const byStart = (blocks: Block[]) => [...blocks].sort((a, b) => startMin(a) - startMin(b))

/** The day, ready to change. A day nobody logged before stays a draft until it is closed. */
export function touchDay(d: AppData, date: string): DayLog {
  const day = (d.days[date] ??= { date, blocks: [], statuses: {}, habits: {}, updatedAt: 0 })
  if (!isLogged(day)) day.draft = true
  day.updatedAt = Math.max(Date.now(), day.updatedAt + 1) // two edits in one instant are still two
  return day
}

/** Gives the day its own copy of the routine, so ticks and edits have blocks to attach to. */
export function ensureSnapshot(d: AppData, date: string): DayLog {
  const day = touchDay(d, date)
  if (!day.blocks.length && !day.custom) {
    day.template = templateFor(date)
    day.blocks = structuredClone(d.templates[day.template])
  }
  return day
}

function mark(day: DayLog, b: Block, minutes: number | null | undefined) {
  const mins = { ...day.minutes }
  delete mins[b.id]
  if (minutes === undefined) delete day.statuses[b.id]
  else if (!minutes) day.statuses[b.id] = 'missed'
  else {
    day.statuses[b.id] = 'completed'
    const m = Math.min(minutes, blockLen(b) + MAX_EXTRA)
    if (m !== blockLen(b)) mins[b.id] = m
  }
  if (Object.keys(mins).length) day.minutes = mins
  else delete day.minutes
}

/** Minutes done; null = missed; undefined = not marked. */
export function setMinutes(d: AppData, date: string, id: string, minutes: number | null | undefined) {
  const day = ensureSnapshot(d, date)
  const b = day.blocks.find((x) => x.id === id)
  if (b) mark(day, b, minutes)
}

export function toggleHabit(d: AppData, date: string, id: string) {
  const day = touchDay(d, date)
  if (day.habits[id]) delete day.habits[id]
  else day.habits[id] = true
}

/** What you changed in Close the day; everything else follows the day as it is now. */
export interface Touched {
  minutes: Record<string, number>
  habits: Record<string, boolean>
  /** undefined = taken back */
  why?: Record<string, Reason | undefined>
  note?: string
}
export interface Closing {
  minutes: Record<string, number>
  habits: string[]
  why?: Record<string, Reason | undefined>
  note?: string
}

/**
 * The marks Close the day shows and saves. An open day starts as all done, a day
 * already closed starts as it is. Worked out from the live day each time, so what
 * another device logged meanwhile is never overwritten.
 */
export function closeMarks(d: AppData, date: string, clock: Clock, touched: Touched): Closing {
  const day = d.days[date]
  const { closed } = evaluate(d, date, clock)
  const start = (b: Block) => {
    const status = day?.statuses[b.id]
    return status === 'missed' || (!status && closed) ? 0 : (day?.minutes?.[b.id] ?? blockLen(b))
  }
  const blocks = blocksOf(d, date) as Block[]
  const minutes = Object.fromEntries(blocks.map((b) => [b.id, touched.minutes[b.id] ?? start(b)]))
  // Reasons the app can see are filled in, but not once more for a miss you already saved
  const seen = blocks.filter((b) => !minutes[b.id] && !(closed && day?.statuses[b.id] === 'missed')).flatMap((b) => {
    const why = likelyReason(d, date, b, minutes)
    return why ? [[b.id, why] as const] : []
  })
  return {
    minutes,
    habits: d.habits.filter((h) => touched.habits[h.id] ?? (day?.habits[h.id] || (!closed && habitState(d, h, date) === 'due'))).map((h) => h.id),
    why: { ...Object.fromEntries(seen), ...day?.why, ...touched.why },
    note: touched.note ?? day?.note,
  }
}

/** Everything is done except what `minutes` says (0 = missed). The day is then final. */
export function closeDay(d: AppData, date: string, { minutes, habits, why, note }: Closing) {
  const day = ensureSnapshot(d, date)
  for (const b of day.blocks) mark(day, b, minutes[b.id] ?? blockLen(b))
  for (const h of d.habits) delete day.habits[h.id]
  for (const id of habits) day.habits[id] = true
  const reasons = Object.entries(why ?? {}).filter(([id, r]) => r && day.statuses[id] === 'missed') as [string, Reason][]
  if (reasons.length) day.why = Object.fromEntries(reasons)
  else delete day.why
  writeNote(day, note)
  day.confirmed = true
  delete day.draft
}

function writeNote(day: DayLog, note = '') {
  const text = note.trim().slice(0, 1000)
  if (text) day.note = text
  else delete day.note
}
/** Your feedback on a day, whether it is closed or not. */
export const setNote = (d: AppData, date: string, note: string) => writeNote(touchDay(d, date), note)

/** Uses chosen blocks of another day. Blocks already marked here stay; copies that would overlap them are skipped. */
export function copyBlocks(d: AppData, from: string, to: string, ids: string[]): number {
  const source = (blocksOf(d, from) as Block[]).filter((b) => ids.includes(b.id))
  const day = ensureSnapshot(d, to)
  const kept = day.blocks.filter((b) => day.statuses[b.id])
  const copies = source
    .filter((b) => !kept.some((k) => overlap(k, b)))
    .map(({ adhoc: _adhoc, ...b }) => ({ ...b, id: uid() }))
  day.blocks = byStart([...kept, ...copies])
  day.custom = true
  return copies.length
}

/** Applies a rebalance suggestion: the block next door grows, or a new one is added. */
export function applyMove(d: AppData, date: string, move: Move) {
  const day = ensureSnapshot(d, date)
  day.blocks = movedBlocks(d, day.blocks, move)
  day.custom = true
}

/** The same for the routine itself, so it is fixed for every day of that kind. */
export function applyRoutineMove(d: AppData, type: TemplateKey, move: Move) {
  d.templates[type] = movedBlocks(d, d.templates[type], move).map(({ adhoc: _adhoc, ...b }) => b)
}

function movedBlocks(d: AppData, all: Block[], move: Move): Block[] {
  const blocks = structuredClone(all)
  const from = blocks.find((b) => b.id === move.from.id)
  const into = move.into && blocks.find((b) => b.id === move.into!.id)
  if (!from) return blocks
  const [start, end] = [startMin(from), endMin(from)]
  const add = (at: string, until: string) => blocks.push({ id: uid(), start: at, end: until, title: `Time for ${areaLabel(d, move.to)}`, details: '', category: categoryFor(d, move.to), adhoc: true })
  if (takesStart(from, move.minutes, into)) {
    const was = from.start
    from.start = hhmm(start + move.minutes)
    if (into) into.end = from.start
    else add(was, from.start)
  } else {
    from.end = hhmm(end - move.minutes)
    if (into) into.start = from.end
    else add(from.end, hhmm(end))
  }
  return byStart(blocks)
}

export function addDayBlock(d: AppData, date: string, block: Block) {
  const day = ensureSnapshot(d, date)
  day.blocks = byStart([...day.blocks, { ...block, adhoc: true }])
  day.custom = true
}

/** Changes one block for this day only. */
export function editDayBlock(d: AppData, date: string, block: Block) {
  const day = ensureSnapshot(d, date)
  day.blocks = byStart(day.blocks.map((b) => (b.id === block.id ? { ...block } : b)))
  day.custom = true
}

export function removeDayBlock(d: AppData, date: string, id: string) {
  const day = ensureSnapshot(d, date)
  const b = day.blocks.find((x) => x.id === id)
  if (!b) return
  mark(day, b, undefined)
  day.blocks = day.blocks.filter((x) => x.id !== id)
  day.custom = true
}

/** Drops this day's edits and ticks, and opens it again; habits stay. */
export function resetDayToRoutine(d: AppData, date: string) {
  const day = touchDay(d, date)
  delete day.custom
  delete day.minutes
  delete day.confirmed
  day.draft = true
  day.blocks = []
  day.statuses = {}
  ensureSnapshot(d, date)
}

export function setDayOff(d: AppData, date: string, off: boolean) {
  const day = touchDay(d, date)
  if (off) day.off = 'off'
  else {
    delete day.off
    if (day.pass === 'light' || day.pass === 'break') delete day.pass
  }
}

/** Every block that is over and not marked counts as done. Returns how many. */
export function tickEarlier(d: AppData, date: string, clock: Clock): number {
  const { open } = evaluate(d, date, clock)
  const day = ensureSnapshot(d, date)
  for (const b of day.blocks) if (open.includes(b.id)) mark(day, b, blockLen(b))
  return open.length
}

/** This day follows the other routine: a holiday on a Friday, a working Saturday. Marked blocks and your own stay. */
export function switchRoutine(d: AppData, date: string) {
  const day = ensureSnapshot(d, date)
  day.template = routineOf(day, date) === 'weekday' ? 'weekend' : 'weekday'
  const kept = day.blocks.filter((b) => day.statuses[b.id] || b.adhoc)
  day.blocks = byStart([...kept, ...structuredClone(d.templates[day.template]).filter((b) => !kept.some((k) => k.id === b.id || overlap(k, b)))])
  day.custom = true
}

/** Last night, asked in the morning. It says nothing about how the day goes. */
export function setSleep(d: AppData, date: string, sleep: Sleep) {
  touchDay(d, date).sleep = sleep
}

export function setNextTip(d: AppData, date: string, text: string) {
  touchDay(d, date).next = { text }
}

/** What the coach knows about you moves on to this day: it is kept once. */
export function setKnows(d: AppData, date: string, knows: Knows) {
  for (const [key, day] of Object.entries(d.days)) if (day.knows && key !== date) delete touchDay(d, key).knows
  touchDay(d, date).knows = structuredClone(knows)
}

/** Your own verdict (undefined = back to the automatic one). */
export function setDayResult(d: AppData, date: string, result: DayResult | undefined) {
  const day = touchDay(d, date)
  if (result) day.result = result
  else delete day.result
}
