import type { AppData, Habit } from '../types'
import { addDays, evaluate, keepRate, weekSummary, type Clock, type WeekSummary } from '../../supabase/functions/_shared/rules.ts'
import { habitTally } from './habits'

export { oneThing, weekSummary } from '../../supabase/functions/_shared/rules.ts'

export type AreaState = 'on target' | 'improving' | 'steady' | 'slipping'
export type Overall = 'improving' | 'steady' | 'slipping'

const mean = (xs: number[]) => xs.reduce((a, x) => a + x, 0) / xs.length

/** This week against the four before it. Null = not enough days to say. */
export function trend(data: AppData, start: string, clock: Clock) {
  const weeks = [-28, -21, -14, -7, 0].map((n) => weekSummary(data, addDays(start, n), clock))
  const now = weeks[4]
  const before = weeks.slice(0, 4).filter((w) => w.logged > 0)
  const enough = now.logged >= 2 && before.reduce((a, w) => a + w.logged, 0) >= 2

  let overall: Overall | null = null
  if (enough) {
    const share = (w: WeekSummary) => (50 * w.productive) / w.counted + (50 * w.balanced) / w.judged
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

/** The routine block kept least: under 40% of its last ten planned days, once there are five to go by. */
export function blockSlipping(data: AppData, clock: Clock): { title: string; kept: number; of: number } | null {
  const titles = new Set([...data.templates.weekday, ...data.templates.weekend].map((b) => b.title))
  return (
    [...titles]
      .map((title) => ({ title, ...keepRate(data, title, clock.date) }))
      .filter((x) => x.of >= 5 && x.kept / x.of < 0.4)
      .sort((a, b) => a.kept / a.of - b.kept / b.of)[0] ?? null
  )
}
