import type { AppData, Habit } from '../types'
import { addDays, evaluate, type Clock, type DayEval } from '../../supabase/functions/_shared/rules.ts'
import { habitTally } from './habits'

export interface AreaWeek {
  /** Minutes on an average logged day, and that average day's range */
  avg: number
  floor: number
  ceiling: number
  /** Minutes over (+) or under (−) the range */
  gap: number
}
export interface WeekSummary {
  start: string
  days: DayEval[]
  /** Days that are over and count: logged or missed */
  counted: number
  logged: number
  productive: number
  balanced: number
  /** Only areas judged on at least one logged day */
  areas: Record<string, AreaWeek>
}
export type AreaState = 'on target' | 'improving' | 'steady' | 'slipping'
export type Overall = 'improving' | 'steady' | 'slipping'

/** A week's finished days. An open today is left out, so a part week compares fairly. */
export function weekSummary(data: AppData, start: string, clock: Clock): WeekSummary {
  const days = Array.from({ length: 7 }, (_, i) => evaluate(data, addDays(start, i), clock))
  const over = days.filter((e) => !e.off && (e.closed || (e.phase === 'past' && e.result !== 'none')))
  const logged = over.filter((e) => e.logged)
  const areas: Record<string, AreaWeek> = {}
  for (const id of new Set(logged.flatMap((e) => Object.keys(e.ranges)))) {
    const on = logged.filter((e) => e.ranges[id])
    const mean = (f: (e: DayEval) => number) => Math.round(on.reduce((a, e) => a + f(e), 0) / on.length)
    const avg = mean((e) => e.done[id] ?? 0)
    const floor = mean((e) => e.ranges[id].floor)
    const ceiling = mean((e) => e.ranges[id].ceiling)
    areas[id] = { avg, floor, ceiling, gap: avg > ceiling ? avg - ceiling : avg < floor ? avg - floor : 0 }
  }
  return {
    start,
    days,
    counted: over.length,
    logged: logged.length,
    productive: over.filter((e) => e.result === 'productive').length,
    balanced: logged.filter((e) => e.balance?.ok).length,
    areas,
  }
}

const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length

/** This week against the four before it. Null = not enough days to say. */
export function trend(data: AppData, start: string, clock: Clock) {
  const weeks = [-28, -21, -14, -7, 0].map((n) => weekSummary(data, addDays(start, n), clock))
  const now = weeks[4]
  const before = weeks.slice(0, 4).filter((w) => w.logged > 0)
  const enough = now.logged >= 2 && before.reduce((a, w) => a + w.logged, 0) >= 2

  let overall: Overall | null = null
  if (enough) {
    const share = (w: WeekSummary) => (50 * (w.productive + w.balanced)) / w.counted
    const diff = share(now) - mean(before.map(share))
    overall = diff >= 10 ? 'improving' : diff <= -10 ? 'slipping' : 'steady'
  }
  const areas = Object.entries(now.areas).map(([id, a]) => {
    const past = before.filter((w) => w.areas[id]).map((w) => Math.abs(w.areas[id].gap))
    let state: AreaState | null = null
    if (now.logged >= 2 && !a.gap) state = 'on target'
    else if (enough && past.length) {
      const diff = Math.abs(a.gap) - mean(past)
      state = diff <= -15 ? 'improving' : diff >= 15 ? 'slipping' : 'steady'
    }
    return { id, now: a, state }
  })
  return { weeks, overall, areas }
}

/** The area furthest outside its range on an average day. */
export function oneThing(w: WeekSummary): { id: string; gap: number } | null {
  const [id, a] = Object.entries(w.areas).sort((x, y) => Math.abs(y[1].gap) - Math.abs(x[1].gap))[0] ?? []
  return a?.gap ? { id: id!, gap: a.gap } : null
}

/** Up to three habits done less than 60% of the time this week. Times-a-week habits count once the week is over. */
export function habitsSlipping(data: AppData, start: string, clock: Clock): { habit: Habit; done: number; of: number }[] {
  if (!weekSummary(data, start, clock).logged) return []
  const last = addDays(start, 6)
  const today = evaluate(data, clock.date, clock)
  const until = last < clock.date ? last : today.closed ? clock.date : addDays(clock.date, -1)
  return data.habits
    .filter((h) => h.kind !== 'weekly' && (!h.perWeek || last < clock.date))
    .map((habit) => ({ habit, ...habitTally(data, habit, start, until) }))
    .filter((x) => x.of > 0 && x.done / x.of < 0.6)
    .sort((a, b) => a.done / a.of - b.done / b.of)
    .slice(0, 3)
}
