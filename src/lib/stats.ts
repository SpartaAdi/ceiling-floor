import type { AppData, DayLog, DayResult, OffDay, Targets, WeekHealth } from '../types'
import { dayOutcome, isLogged, neutralOf, scoreDay } from './score'
import { trackingStart } from './progress'
import { addDays, fromKey, toKey, weekDays, weekStartOf } from './time'

/* ---------- Day helpers ---------- */

export const blockScore = (day?: DayLog) => {
  if (!day || !day.blocks.length) return { done: 0, total: 0 }
  const done = day.blocks.filter((b) => effectiveStatus(day, b.id) === 'completed').length
  return { done, total: day.blocks.length }
}

/**
 * Status of a block. Nothing is assumed done: an unticked block counts as not
 * completed, and once the day is over it shows as missed.
 */
export const effectiveStatus = (day: DayLog, blockId: string) => {
  const s = day.statuses[blockId]
  if (s) return s
  if (day.off || day.pass === 'light' || day.pass === 'break') return undefined // a day that doesn't count: unticked isn't a miss
  if (day.date < toKey(new Date())) return 'missed'
  return undefined
}

/* ---------- Weekly target ---------- */

/** Green: Productive-day target met with misses within the allowance. Amber: within 2 of it. */
export const classifyWeek = (productive: number, missed: number, t: Targets): WeekHealth => {
  if (productive >= t.ceiling && missed <= t.miss) return 'green'
  const amberMin = Math.max(0, t.ceiling - 2)
  if (productive >= amberMin && missed <= t.miss + 1) return 'amber'
  return 'red'
}

export type Outcome = DayResult | 'neutral'

export interface WeekSummary {
  weekStart: string
  days: { key: string; result?: Outcome; off?: OffDay; light?: boolean; pass?: DayLog['pass']; future: boolean; isToday: boolean; score?: number }[]
  /** Travel / sick / pass days this week */
  offDays: number
  /** Productive days needed for Green this week (after days that don't count) */
  target: number
  productive: number
  unproductive: number
  missed: number
  /** Days with a final result (today counts once logged) */
  logged: number
  /** Today and later, still open */
  remaining: number
  actual: WeekHealth
  /** Best you can still reach if every open day is Productive */
  projected: WeekHealth
  forecast: string
}

export function summarizeWeek(data: AppData, weekStart: string, todayKey: string): WeekSummary {
  const base = data.settings.targets
  const start = trackingStart(data)
  const days = weekDays(weekStart).map((key) => {
    const d = data.days[key]
    // Days before you started tracking don't count as misses
    const before = !start || key < start
    const result = before && !isLogged(d) && !neutralOf(d) ? undefined : dayOutcome(data, key, todayKey)
    const live = key === todayKey && result && result !== 'neutral'
    return {
      key,
      result: key === todayKey && result !== 'neutral' ? undefined : result,
      live: live ? result : undefined,
      off: d?.off,
      light: d?.light,
      pass: d?.pass,
      future: key > todayKey,
      isToday: key === todayKey,
      score: result && result !== 'neutral' && (key < todayKey || isLogged(d)) ? scoreDay(data, key, todayKey).score : undefined,
    }
  })
  const offDays = days.filter((d) => d.result === 'neutral').length
  const t = offDays ? { ...base, ceiling: Math.round((base.ceiling * (7 - offDays)) / 7) } : base
  const count = (r: Outcome) => days.filter((d) => d.result === r).length
  const productive = count('productive')
  const unproductive = count('unproductive')
  const missed = count('missed')
  const logged = productive + unproductive + missed
  const open = days.filter((d) => d.key >= todayKey && d.result !== 'neutral')
  const remaining = open.length
  const actual = classifyWeek(productive, missed, t)
  const projected = classifyWeek(productive + remaining, missed, t)
  return {
    weekStart,
    days: days.map(({ live: _l, ...d }) => d),
    offDays,
    target: t.ceiling,
    productive,
    unproductive,
    missed,
    logged,
    remaining,
    actual,
    projected,
    forecast: forecastLine({ productive, missed, remaining, t, projected }),
  }
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

function forecastLine(p: { productive: number; missed: number; remaining: number; t: Targets; projected: WeekHealth }) {
  const { productive, missed, remaining, t } = p
  const needGreen = Math.max(0, t.ceiling - productive)
  const needAmber = Math.max(0, t.ceiling - 2 - productive)
  if (remaining === 0) return `Week closed • ${HEALTH_META[p.projected].label}`
  if (missed >= t.miss + 2) return 'Red locked • Finish strong'
  if (missed > t.miss) {
    if (needAmber === 0) return 'Amber secured • No more misses'
    if (needAmber > remaining) return 'Red week • Fresh start Monday'
    return `${plural(needAmber, 'more productive day')} for Amber`
  }
  if (needGreen === 0) return 'Green secured • Keep it going'
  if (needGreen > remaining) {
    if (needAmber === 0) return 'Green out of reach • Hold Amber'
    if (needAmber > remaining) return 'Red week • Fresh start Monday'
    return `${plural(needAmber, 'more productive day')} for Amber`
  }
  if (needGreen === remaining) return `Every day left must be productive for Green`
  return `${plural(needGreen, 'more productive day')} for Green`
}

export const HEALTH_META: Record<WeekHealth, { label: string; text: string; bg: string; dot: string }> = {
  green: { label: 'Green week', text: 'text-ceiling-ink', bg: 'bg-ceiling/10', dot: 'bg-ceiling' },
  amber: { label: 'Amber week', text: 'text-floor-ink', bg: 'bg-floor/10', dot: 'bg-floor' },
  red: { label: 'Red week', text: 'text-miss-ink', bg: 'bg-miss/10', dot: 'bg-miss' },
}

/* ---------- Timeframes ---------- */

export type Timeframe = 'week' | 'month' | '30d' | 'all'

export const TIMEFRAME_LABELS: Record<Timeframe, string> = {
  week: 'This Week',
  month: 'This Month',
  '30d': '30 Days',
  all: 'All Time',
}

export function rangeFor(tf: Timeframe, data: AppData, todayKey: string): [string, string] {
  if (tf === 'week') return [weekStartOf(todayKey), todayKey]
  if (tf === 'month') return [todayKey.slice(0, 8) + '01', todayKey]
  if (tf === '30d') return [addDays(todayKey, -29), todayKey]
  const keys = Object.keys(data.days).sort()
  return [keys[0] && keys[0] < todayKey ? keys[0] : todayKey, todayKey]
}

export const daysInRange = (data: AppData, [from, to]: [string, string]) =>
  Object.values(data.days)
    .filter((d) => d.date >= from && d.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date))

/** Productive / Not productive / Missed counts over a date range (days before tracking began are skipped). */
export function breakdown(data: AppData, [from, to]: [string, string], todayKey: string) {
  const start = trackingStart(data)
  let productive = 0
  let unproductive = 0
  let missed = 0
  if (start) {
    for (let k = from < start ? start : from; k <= to && k <= todayKey; k = addDays(k, 1)) {
      if (k === todayKey && !isLogged(data.days[k])) continue
      const r = dayOutcome(data, k, todayKey)
      if (r === 'productive') productive++
      else if (r === 'unproductive') unproductive++
      else if (r === 'missed') missed++
    }
  }
  const n = productive + unproductive + missed
  const pct = (x: number) => (n ? Math.round((x / n) * 100) : 0)
  return { total: n, productive, unproductive, missed, pProductive: pct(productive), pUnproductive: pct(unproductive), pMissed: pct(missed) }
}

/* ---------- Weeks ---------- */

export function greenWeeks(data: AppData, todayKey: string) {
  const start = trackingStart(data)
  let green = 0
  let total = 0
  if (!start) return { green, total }
  for (let ws = weekStartOf(start); ws <= todayKey; ws = addDays(ws, 7)) {
    const s = summarizeWeek(data, ws, todayKey)
    if (s.remaining > 0) continue
    total++
    if (s.actual === 'green') green++
  }
  return { green, total }
}

/* ---------- Block performance ---------- */

export interface BlockStat {
  title: string
  done: number
  total: number
  pct: number
}

export function blockReport(days: DayLog[]): BlockStat[] {
  const map = new Map<string, BlockStat>()
  for (const day of days) {
    // A day marked missed (or with nothing ticked) says nothing about any one block
    if (!Object.keys(day.statuses).length || day.result === 'missed' || day.mode === 'miss' || day.off || day.pass === 'light' || day.pass === 'break') continue
    for (const b of day.blocks) {
      const key = b.title.trim()
      const s = map.get(key) ?? { title: key, done: 0, total: 0, pct: 0 }
      s.total++
      if (effectiveStatus(day, b.id) === 'completed') s.done++
      map.set(key, s)
    }
  }
  return [...map.values()].map((s) => ({ ...s, pct: Math.round((s.done / s.total) * 100) }))
}

/** Ignore one-off blocks once there is enough history, so a single slip doesn't dominate. */
const sampled = (stats: BlockStat[]) => {
  const minN = stats.some((s) => s.total >= 3) ? 3 : 1
  return stats.filter((s) => s.total >= minN)
}

export const strongest = (stats: BlockStat[]) =>
  sampled(stats)
    .sort((a, b) => b.pct - a.pct || b.total - a.total)
    .slice(0, 3)

export const weakest = (stats: BlockStat[]) =>
  sampled(stats)
    .filter((s) => s.done < s.total)
    .sort((a, b) => a.pct - b.pct || b.total - b.done - (a.total - a.done))
    .slice(0, 3)

/* ---------- Habits ---------- */

/**
 * Days in a row a daily habit was done, up to today (today counts once ticked;
 * not yet ticked today doesn't break it). Travel / sick days pause, not break.
 */
export function habitStreak(data: AppData, habitId: string, todayKey: string) {
  let key = data.days[todayKey]?.habits[habitId] ? todayKey : addDays(todayKey, -1)
  let n = 0
  for (let guard = 0; guard < 3660; guard++) {
    const day = data.days[key]
    if (day?.habits[habitId]) n++
    else if (!day?.off) break
    key = addDays(key, -1)
  }
  return n
}

export function habitWeek(data: AppData, weekStart: string, todayKey: string) {
  const keys = weekDays(weekStart)
  const elapsed = keys.filter((k) => k <= todayKey)
  const daily = data.habits
    .filter((h) => h.kind === 'daily')
    .map((h) => {
      const cells = keys.map((k) => ({ key: k, future: k > todayKey, done: !!data.days[k]?.habits[h.id] }))
      const done = cells.filter((c) => !c.future && c.done).length
      return { habit: h, cells, done, pct: elapsed.length ? Math.round((done / elapsed.length) * 100) : 0 }
    })
  const weekly = data.habits
    .filter((h) => h.kind === 'weekly')
    .map((h) => ({ habit: h, doneOn: data.weeks[weekStart]?.care[h.id] }))
  return { keys, daily, weekly }
}

/* ---------- Calendar ---------- */

export function monthGrid(monthKey: string) {
  // monthKey: any date inside the month
  const first = fromKey(monthKey.slice(0, 8) + '01')
  const lead = (first.getDay() + 6) % 7
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const cells: (string | null)[] = Array(lead).fill(null)
  for (let d = 1; d <= last; d++) cells.push(toKey(new Date(first.getFullYear(), first.getMonth(), d)))
  while (cells.length % 7) cells.push(null)
  return cells
}
