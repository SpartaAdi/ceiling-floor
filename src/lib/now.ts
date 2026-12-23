import type { AppData, Block } from '../types'
import { eveningAt } from '../../supabase/functions/_shared/reminders.ts'
import { addDays, blocksOf, endMin, evaluate, startMin, type Clock } from '../../supabase/functions/_shared/rules.ts'
import { ensureSnapshot, hhmm, overlap } from './dayLogic'
import { clockLabel, dur } from './format'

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

  let free = 0
  for (const b of open.slice(open.indexOf(first))) {
    const [start, end] = [startMin(b), endMin(b)]
    const stretch = b === current && by !== 'now'
    const shift = b === first ? delay : Math.min(delay, free - start)
    if (shift <= 0) break
    // Sleep into the next morning keeps its end: you still get up at the same time
    const until = end > 1440 ? end : end + shift
    const from = stretch ? start : start + shift
    if ((end <= 1440 && until > 1440) || from > until - 15 || from >= 1440) return false
    b.start = hhmm(from)
    b.end = hhmm(until)
    free = Math.max(free, until)
  }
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

export const overlapping = (blocks: Block[], block: Block): Block | undefined => blocks.find((b) => b.id !== block.id && overlap(b, block))
