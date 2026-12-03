import type { AppData, Block, Category, DayLog, FacetId } from '../types'
import { FACET_BY_ID, facetOfCategory, facetTargets, fmtH } from './facets'
import { computeFacets, logsIn } from './insights'
import { addDays, endMin, overnight, toMin } from './time'

/**
 * Re-plan the rest of a day after a block runs late or runs over.
 *
 * Rules (pure arithmetic, no AI):
 *  1. Blocks after the change keep their order. Each starts at its usual time,
 *     or right after the one before if that now ends later. Free gaps absorb
 *     the delay first.
 *  2. If the day would now end later than it usually does, time is taken back
 *     from later blocks, cheapest first:
 *       • areas you're AHEAD on this week (hours ≥ weekly pace) → skipped, or
 *         trimmed if only a little time is needed
 *       • blocks without a time area (care, chores…) → trimmed to 15 min
 *       • areas you're BEHIND on → trimmed to half, never skipped
 *     Office/work, meals and blocks you added yourself are never cut.
 *  3. Anything left over means the day runs late; you're told by how much.
 */

export type Pace = 'ahead' | 'on-pace' | 'behind' | 'none'

export interface AreaPace {
  pace: Pace
  hours: number
  target: number
}

const MIN_BLOCK = 15
const FIXED: Category[] = ['work', 'meal']
const TRIM_ONLY: Category[] = ['care', 'health']

/** Last 7 days of hours vs weekly target, per life area. */
export function areaPace(data: AppData, date: string): Partial<Record<FacetId, AreaPace>> {
  const days = logsIn(data, [addDays(date, -6), date])
  const stats = computeFacets(data, days)
  const targets = facetTargets(data)
  const out: Partial<Record<FacetId, AreaPace>> = {}
  for (const [id, s] of Object.entries(stats)) {
    const def = FACET_BY_ID[id]
    if (!def || def.metric !== 'hours') continue
    const target = targets[id] ?? 0
    const pace: Pace = !target ? 'none' : s.hours >= target ? 'ahead' : s.hours >= target * 0.8 ? 'on-pace' : 'behind'
    out[id] = { pace, hours: s.hours, target }
  }
  return out
}

export interface PlanChange {
  id: string
  title: string
  kind: 'move' | 'trim' | 'skip'
  from: { start: string; end: string }
  to?: { start: string; end: string }
  reason: string
}

export interface Replan {
  blocks: Block[]
  changes: PlanChange[]
  /** Minutes the day still runs past its usual end (0 = fits) */
  late: number
  /** Where the day usually ends */
  dayEnd: string
}

const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
export const fmtMins = (m: number) => {
  const a = Math.abs(m)
  const h = Math.floor(a / 60)
  const r = a % 60
  return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`
}
const dur = (b: Block) => endMin(b.start, b.end) - toMin(b.start)

/**
 * `before` = the day's blocks as they were, `edited` = the block after your
 * change (same id). Returns a suggested plan for the whole day.
 */
export function replanDay(data: AppData, date: string, day: DayLog | undefined, before: Block[], edited: Block): Replan {
  const sorted = [...before].sort((a, b) => toMin(a.start) - toMin(b.start))
  const orig = sorted.find((b) => b.id === edited.id)
  const others = sorted.filter((b) => b.id !== edited.id)
  // Only untouched blocks that come after the changed one can move
  const pivot = orig ? toMin(orig.start) : toMin(edited.start)
  // Overnight blocks (old Sleep blocks) are left alone and don't set the day's end
  const later = others.filter((b) => toMin(b.start) >= pivot && !day?.statuses[b.id] && !overnight(b.start, b.end) && b.category !== 'rest')
  const fixedBefore = others.filter((b) => !later.includes(b))
  const usualEnd = Math.max(...[orig ?? edited, ...later].map((b) => endMin(b.start, b.end)))

  const pace = areaPace(data, date)
  const length = new Map(later.map((b) => [b.id, dur(b)]))
  const skipped = new Set<string>()
  const reasons = new Map<string, string>()

  const layout = () => {
    let cursor = endMin(edited.start, edited.end)
    const placed: { b: Block; start: number; end: number }[] = []
    for (const b of later) {
      if (skipped.has(b.id)) continue
      const start = Math.max(toMin(b.start), cursor)
      const end = start + (length.get(b.id) ?? dur(b))
      placed.push({ b, start, end })
      cursor = end
    }
    return { placed, end: Math.max(cursor, endMin(edited.start, edited.end)) }
  }

  let over = layout().end - usualEnd
  if (over > 0) {
    const area = (b: Block) => {
      const f = facetOfCategory(b.category)
      return f ? { f, p: pace[f] } : undefined
    }
    const label = (b: Block) => {
      const a = area(b)
      return a?.p ? `${FACET_BY_ID[a.f].label} ${fmtH(a.p.hours)} of ${fmtH(a.p.target)} this week` : ''
    }
    const cuttable = later.filter((b) => !FIXED.includes(b.category) && !b.adhoc).reverse() // latest first
    const ahead = cuttable.filter((b) => !TRIM_ONLY.includes(b.category) && ['ahead', 'on-pace'].includes(area(b)?.p?.pace ?? ''))
    const neutral = cuttable.filter((b) => !ahead.includes(b) && (TRIM_ONLY.includes(b.category) || !area(b)?.p || area(b)?.p?.pace === 'none'))
    const behind = cuttable.filter((b) => !ahead.includes(b) && !neutral.includes(b))

    // 1. Areas you're ahead on: skip when most of the block is needed, else trim
    for (const b of ahead) {
      if (over <= 0) break
      const d = length.get(b.id)!
      if (over >= d - MIN_BLOCK) {
        skipped.add(b.id)
        over -= d
        reasons.set(b.id, `Skip • ${label(b)} • ${area(b)?.p?.pace === 'ahead' ? "you're ahead" : 'on pace'}`)
      } else {
        length.set(b.id, d - over)
        reasons.set(b.id, `Shorter • ${label(b)} • ${area(b)?.p?.pace === 'ahead' ? "you're ahead" : 'on pace'}`)
        over = 0
      }
    }
    // 2. No time area / care: trim to 15 minutes
    for (const b of neutral) {
      if (over <= 0) break
      const d = length.get(b.id)!
      const take = Math.min(over, d - MIN_BLOCK)
      if (take > 0) {
        length.set(b.id, d - take)
        over -= take
        reasons.set(b.id, `Shorter • kept a quick ${d - take}m`)
      }
    }
    // 3. Areas you're behind on: trim to half at most, never skip
    for (const b of behind) {
      if (over <= 0) break
      const d = length.get(b.id)!
      const take = Math.min(over, Math.floor(d / 2 / 5) * 5)
      if (take > 0) {
        length.set(b.id, d - take)
        over -= take
        reasons.set(b.id, `Shorter, not skipped • ${label(b)} • you're behind`)
      }
    }
  }

  const { placed, end } = layout()
  const blocks: Block[] = [...fixedBefore, { ...edited }, ...placed.map(({ b, start, end }) => ({ ...b, start: hhmm(start), end: hhmm(end) }))].sort(
    (a, b) => toMin(a.start) - toMin(b.start),
  )
  const changes: PlanChange[] = []
  for (const b of later) {
    if (skipped.has(b.id)) {
      changes.push({ id: b.id, title: b.title, kind: 'skip', from: { start: b.start, end: b.end }, reason: reasons.get(b.id) ?? 'Skip' })
      continue
    }
    const p = placed.find((x) => x.b.id === b.id)!
    const to = { start: hhmm(p.start), end: hhmm(p.end) }
    if (to.start === b.start && to.end === b.end) continue
    const trimmed = p.end - p.start < dur(b)
    changes.push({ id: b.id, title: b.title, kind: trimmed ? 'trim' : 'move', from: { start: b.start, end: b.end }, to, reason: reasons.get(b.id) ?? `Starts ${fmtMins(p.start - toMin(b.start))} later` })
  }
  return { blocks, changes, late: Math.max(0, end - usualEnd), dayEnd: hhmm(usualEnd) }
}

/** The same change with no smart cuts: every later block just shifts. */
export function shiftOnly(before: Block[], edited: Block, day?: DayLog): Block[] {
  const orig = before.find((b) => b.id === edited.id)
  if (!orig) return before
  const delta = endMin(edited.start, edited.end) - endMin(orig.start, orig.end)
  return before
    .map((b) => {
      if (b.id === edited.id) return { ...edited }
      if (toMin(b.start) < toMin(orig.start) || day?.statuses[b.id] || delta === 0 || overnight(b.start, b.end) || b.category === 'rest') return b
      return { ...b, start: hhmm(toMin(b.start) + delta), end: hhmm(endMin(b.start, b.end) + delta) }
    })
    .sort((a, b) => toMin(a.start) - toMin(b.start))
}
