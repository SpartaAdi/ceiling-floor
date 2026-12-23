/** Sliding a block on the timeline. Minutes from the day's midnight; past 1440 is the next morning. */
export type Grip = 'move' | 'start' | 'end'
export interface Span { start: number; end: number }

const STEP = 15
const DAY = 1440
/** The timeline runs to noon of the next day, so sleep fits */
export const LAST = DAY + 720

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
/** The nearest quarter of an hour, or a neighbour's edge when that is closer */
const near = (v: number, edges: number[]) => [Math.round(v / STEP) * STEP, ...edges].reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a))

/** Where the block goes when the held part is pulled to `at`: the middle moves it, an edge changes its length. It stays between `lo` and `hi`; one shorter than a step may stay that short. */
export function slide(grip: Grip, at: number, { start, end }: Span, others: Span[], lo = 0, hi = LAST): Span {
  const [starts, ends] = [others.map((o) => o.start), others.map((o) => o.end)]
  if (grip === 'start') return { start: clamp(near(at, ends), Math.max(lo, end - DAY + STEP), Math.max(start, Math.min(end, DAY) - STEP)), end }
  if (grip === 'end') return { start, end: clamp(near(at, starts), Math.min(end, start + STEP), Math.min(hi, start + DAY - STEP)) }
  const len = end - start
  const to = clamp(near(at, [...ends, ...starts.map((s) => s - len)]), lo, Math.min(DAY - STEP, hi - len))
  return { start: to, end: to + len }
}

/** A tap on a free spot: the block starts there, or where the one before ends, and is no longer than the gap. */
export function dropIn(at: number, { start, end }: Span, others: Span[]): Span {
  const free = Math.max(0, ...others.filter((o) => o.end <= at).map((o) => o.end))
  const next = Math.min(DAY, ...others.filter((o) => o.start > at).map((o) => o.start))
  const from = Math.max(free, Math.min(Math.floor(at / STEP) * STEP, next - STEP))
  return { start: from, end: Math.min(from + end - start, next) }
}
