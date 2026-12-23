import type { AppData, Block } from '../types'
import { eveningAt } from '../../supabase/functions/_shared/reminders.ts'
import { addDays, blocksOf, endMin, evaluate, startMin, type Clock } from '../../supabase/functions/_shared/rules.ts'
import { ensureSnapshot, hhmm, overlap } from './dayLogic'
import { clockLabel, dur } from './format'
import type { Span } from './slide'

/** What matters this minute. One message at a time. */
export type NowCard =
  | { kind: 'now'; block: Block; left: number; done: number; next?: Block }
  | { kind: 'next'; block: Block; wait: number }
  | { kind: 'close'; block?: Block }
  | { kind: 'tomorrow'; date: string; block?: Block; off?: true }

const byStart = (blocks: Block[]) => [...blocks].sort((a, b) => startMin(a) - startMin(b))
const running = (b: Block, minutes: number) => startMin(b) <= minutes && endMin(b) > minutes

export function nowCard(data: AppData, clock: Clock): NowCard | null {
  const { date, minutes } = clock
  const e = evaluate(data, date, clock)
  if (e.off || !e.hasPlan) return null
  if (e.closed) {
    const tomorrow = addDays(date, 1)
    if (evaluate(data, tomorrow, clock).off) return { kind: 'tomorrow', date: tomorrow, off: true }
    const block = byStart(blocksOf(data, tomorrow) as Block[])[0]
    return { kind: 'tomorrow', date: tomorrow, ...(block ? { block } : {}) }
  }
  const status = data.days[date]?.statuses ?? {}
  const open = byStart(blocksOf(data, date) as Block[]).filter((b) => !status[b.id])
  const block = open.find((b) => running(b, minutes))
  const next = open.find((b) => startMin(b) > minutes)
  if (minutes >= eveningAt(data.settings.reminders?.evening) || (!block && !next)) return { kind: 'close', ...(block ? { block } : {}) }
  if (block) {
    const left = endMin(block) - minutes
    return { kind: 'now', block, left, done: 1 - left / (endMin(block) - startMin(block)), ...(next ? { next } : {}) }
  }
  return { kind: 'next', block: next!, wait: startMin(next!) - minutes }
}

/** For the browser tab and the window on the Mac. */
export function tabTitle(data: AppData, clock: Clock): string {
  const c = nowCard(data, clock)
  if (c?.kind === 'now') return `${c.block.title}, ${dur(c.left)} left`
  if (c?.kind === 'next') return `${clockLabel(c.block.start)} ${c.block.title}`
  return 'Ceiling Floor'
}

/**
 * Moves blocks later until they are clear of `free`; a free gap takes up the delay.
 * They jump past `walls`, the blocks that stay. Sleep into the next morning keeps its end: you still get up at the same time.
 * False when a block would pass midnight or has no time left.
 */
function makeRoom(later: Block[], free: number, most = Infinity, walls: Block[] = []): boolean {
  for (const b of later) {
    const [start, end] = [startMin(b), endMin(b)]
    const shift = Math.min(most, free - start)
    if (shift <= 0) break
    let from = start + shift
    const until = () => (end > 1440 ? end : from + end - start)
    for (let wall; (wall = walls.find((w) => startMin(w) < until() && endMin(w) > from)); ) from = endMin(wall)
    if ((end <= 1440 && until() > 1440) || from > until() - Math.min(15, end - start) || from >= 1440) return false
    b.start = hhmm(from)
    b.end = hhmm(until())
    free = Math.max(free, until())
  }
  return true
}

/**
 * The later blocks that must move to make room for `block`, moved; marked ones (`fixed`) stay. Null when there is no room.
 * Later is what starts after it now, and what came after it before and is in its way.
 */
export function pushLater(blocks: Block[], block: Block, fixed: string[] = []): Block[] | null {
  const others = blocks.filter((b) => b.id !== block.id)
  const was = blocks.find((b) => b.id === block.id) ?? block
  const later = structuredClone(byStart(others.filter((b) => !fixed.includes(b.id) && (startMin(b) >= startMin(block) || (startMin(b) >= startMin(was) && overlap(b, block))))))
  if (!makeRoom(later, endMin(block), Infinity, others.filter((b) => fixed.includes(b.id)))) return null
  return later.filter((b) => blocks.some((x) => x.id === b.id && (x.start !== b.start || x.end !== b.end)))
}

/**
 * Running late. The current block gets more time, or starts now ('now'); in a gap
 * the next block moves. Later blocks slide until a free gap has absorbed the delay.
 * False, and nothing changes, when a block would pass midnight or nothing is left.
 */
export function runLate(d: AppData, clock: Clock, by: number | 'now'): boolean {
  const { date, minutes } = clock
  const status = d.days[date]?.statuses ?? {}
  const blocks = structuredClone(byStart(blocksOf(d, date) as Block[]))
  const open = blocks.filter((b) => !status[b.id] && endMin(b) > minutes)
  const current = open.find((b) => running(b, minutes))
  const first = current ?? open[0]
  if (!first) return false
  const delay = by === 'now' ? Math.floor(minutes / 5) * 5 - startMin(first) : by
  if (delay <= 0) return false

  const start = first.start
  if (!makeRoom([first], startMin(first) + delay)) return false
  if (current && by !== 'now') first.start = start // more time, not a later start
  if (!makeRoom(open.slice(open.indexOf(first) + 1), endMin(first), delay)) return false
  const day = ensureSnapshot(d, date)
  day.blocks = byStart(blocks)
  day.custom = true
  return true
}

/** Where a new block fits: the first gap of half an hour or more, up to an hour of it. */
export function freeSlot(blocks: Block[], from: number): { start: string; end: string } {
  let at = Math.min(from, 1380)
  const now = at
  for (const b of byStart(blocks)) {
    if (startMin(b) - at >= 30) return { start: hhmm(at), end: hhmm(Math.min(at + 60, startMin(b))) }
    at = Math.max(at, endMin(b))
  }
  if (at > 1410) at = now
  return { start: hhmm(at), end: hhmm(Math.min(at + 60, 1440)) }
}

/** Free time between blocks, from `since` on: a quarter of an hour or more. */
export function gaps(blocks: Block[], since = 0): Span[] {
  const out: Span[] = []
  let free = Infinity
  for (const b of byStart(blocks)) {
    const start = Math.max(free, since)
    if (startMin(b) - start >= 15) out.push({ start, end: startMin(b) })
    free = Math.max(free === Infinity ? 0 : free, endMin(b))
  }
  return out
}

/**
 * Two blocks at the same time, from `now` on, and what would move to make room. The first that can be solved,
 * or else the first there is. Marked blocks (`fixed`) and those that are over stay; two that stay are no question any more.
 */
export function firstClash(blocks: Block[], fixed: string[] = [], now = 0): { first: Block; second: Block; moved: Block[] } | null {
  const sorted = byStart(blocks)
  const stays = [...fixed, ...sorted.filter((b) => endMin(b) <= now).map((b) => b.id)]
  let found: ReturnType<typeof firstClash> = null
  for (const [i, first] of sorted.entries()) {
    for (const second of sorted.slice(i + 1).filter((b) => overlap(b, first) && Math.min(endMin(b), endMin(first)) > now)) {
      if (stays.includes(first.id) && stays.includes(second.id)) continue
      const moved = (!stays.includes(second.id) && pushLater(blocks, first, stays)) || []
      if (moved.length) return { first, second, moved }
      found ??= { first, second, moved }
    }
  }
  return found
}

/** Blocks at the same time stand side by side: which column, of how many. */
export function columns(blocks: Block[]): Map<string, { at: number; of: number }> {
  const out = new Map<string, { at: number; of: number }>()
  let group: Block[] = []
  let ends: number[] = []
  const close = () => {
    for (const b of group) out.get(b.id)!.of = ends.length
    group = []
    ends = []
  }
  for (const b of byStart(blocks)) {
    if (ends.every((e) => e <= startMin(b))) close()
    const free = ends.findIndex((e) => e <= startMin(b))
    const at = free < 0 ? ends.length : free
    ends[at] = endMin(b)
    group.push(b)
    out.set(b.id, { at, of: 1 })
  }
  close()
  return out
}

export const overlapping = (blocks: Block[], block: Block): Block | undefined => blocks.find((b) => b.id !== block.id && overlap(b, block))
