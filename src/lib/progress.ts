import type { AppData, DayResult, PassKind } from '../types'
import { dayOutcome, scoreDay, trackingStart } from './score'
import { addDays, dowIndex, toKey } from './time'

/**
 * Light-touch progression, worked out from your days (nothing stored, so
 * fixing a past day fixes your XP too, on every device).
 *
 *  Productive      +10 XP, +1 for every 6 points above the bar (max +5)
 *  Comeback        +5 on the first Productive day after a Missed one
 *  Not productive  +2 (logging an honest day beats not logging)
 *  Missed          −10, unless a grace miss covers it
 *  Travel / sick / pass days: 0, streak kept
 *
 * Rewards (each announced the morning after you earn it):
 *  Light day pass  every 5 Productive days in a row (hold up to 2)
 *  Break           3 weeks in a row with 5+ Productive days → 2 days off, use within 30 days
 *  Cheat meal      Eat Right on 6 of the last 7 days → one cheat day within 3 days (once a week at most)
 *  Grace misses    by rank, per month: Steady 1, Consistent 2, Disciplined and up 3
 */

export const RANKS = [
  { from: 1, name: 'Starter', grace: 0 },
  { from: 5, name: 'Steady', grace: 1 },
  { from: 10, name: 'Consistent', grace: 2 },
  { from: 15, name: 'Disciplined', grace: 3 },
  { from: 20, name: 'Relentless', grace: 3 },
  { from: 30, name: 'Elite', grace: 3 },
] as const

/** Total XP needed to reach a level: 0, 40, 120, 240, 400… */
export const xpFor = (level: number) => 20 * level * (level - 1)
export const levelOf = (xp: number) => {
  let l = 1
  while (xpFor(l + 1) <= xp) l++
  return l
}
export const rankOf = (level: number) => [...RANKS].reverse().find((r) => level >= r.from)!

export const MAX_LIGHT = 2
const STREAK_FOR_PASS = 5
const BREAK_WEEKS = 3
const BREAK_DAYS = 2
const BREAK_VALID = 30
const CHEAT_VALID = 3

export type ProgressKind = 'level-up' | 'level-down' | 'rank' | 'light' | 'break' | 'cheat' | 'grace' | 'comeback' | 'xp'

export interface ProgressEvent {
  date: string
  kind: ProgressKind
  text: string
  xp?: number
}

export interface Progress {
  xp: number
  level: number
  rank: string
  /** XP at the start of this level and at the next */
  levelFrom: number
  levelTo: number
  /** Productive days in a row (off days and passes don't break it) */
  streak: number
  best: number
  /** Passes you can still spend (reserved ones on today / later already taken off) */
  light: number
  breakDays: number
  breakUntil?: string
  cheatUntil?: string
  /** Grace misses left this month */
  graceLeft: number
  /** Newest first */
  events: ProgressEvent[]
  /** XP per day, for the history list */
  daily: { date: string; xp: number; result: DayResult | 'neutral' }[]
}

const monthOf = (k: string) => k.slice(0, 7)

export { trackingStart }

export function computeProgress(data: AppData, today = toKey(new Date())): Progress {
  const start = trackingStart(data)
  let xp = 0
  let streak = 0
  let best = 0
  let light = 0
  let breakDays = 0
  let breakUntil: string | undefined
  let cheatUntil: string | undefined
  let cheatCooldown = ''
  let weekRun = 0
  let weekProductive = 0
  let afterMiss = false
  const graceUsed: Record<string, number> = {}
  const events: ProgressEvent[] = []
  const daily: Progress['daily'] = []

  const yesterday = addDays(today, -1)
  for (let d = start; d && d <= yesterday; d = addDays(d, 1)) {
    const day = data.days[d]
    const before = levelOf(xp)
    const out = dayOutcome(data, d, today)!
    let gain = 0

    if (breakUntil && d > breakUntil) {
      breakDays = 0
      breakUntil = undefined
    }

    if (out === 'neutral') {
      if (day?.pass === 'light') light = Math.max(0, light - 1)
      if (day?.pass === 'break') breakDays = Math.max(0, breakDays - 1)
    } else if (out === 'productive') {
      const s = scoreDay(data, d, today).score
      gain = 10 + Math.max(0, Math.min(5, Math.floor((s - 70) / 6)))
      if (afterMiss) {
        gain += 5
        events.push({ date: d, kind: 'comeback', text: 'Comeback bonus • +5 XP', xp: 5 })
      }
      afterMiss = false
      streak++
      weekProductive++
      if (streak % STREAK_FOR_PASS === 0 && light < MAX_LIGHT) {
        light++
        events.push({ date: d, kind: 'light', text: `${streak} productive days in a row • You earned a light day` })
      }
    } else if (out === 'unproductive') {
      gain = 2
      streak = 0
      afterMiss = false
    } else {
      const rank = rankOf(levelOf(xp))
      const m = monthOf(d)
      if ((graceUsed[m] ?? 0) < rank.grace) {
        graceUsed[m] = (graceUsed[m] ?? 0) + 1
        events.push({ date: d, kind: 'grace', text: `Grace miss used • ${rank.name} rank covers ${rank.grace} a month` })
      } else {
        gain = -Math.min(10, xp)
        streak = 0
        afterMiss = true
      }
    }

    if (day?.pass === 'cheat' && cheatUntil && d <= cheatUntil) cheatUntil = undefined

    xp = Math.max(0, xp + gain)
    best = Math.max(best, streak)
    daily.push({ date: d, xp: gain, result: out })

    const after = levelOf(xp)
    if (after > before) {
      events.push({ date: d, kind: 'level-up', text: `Level ${after}` })
      if (rankOf(after).name !== rankOf(before).name) events.push({ date: d, kind: 'rank', text: `New rank • ${rankOf(after).name}` })
    } else if (after < before) events.push({ date: d, kind: 'level-down', text: `Back to level ${after}` })

    // Week closes on Sunday
    if (dowIndex(d) === 6) {
      weekRun = weekProductive >= 5 ? weekRun + 1 : 0
      weekProductive = 0
      if (weekRun === BREAK_WEEKS) {
        weekRun = 0
        breakDays = BREAK_DAYS
        breakUntil = addDays(d, BREAK_VALID)
        events.push({ date: d, kind: 'break', text: `${BREAK_WEEKS} strong weeks in a row • Take ${BREAK_DAYS} days off, you deserve it` })
      }
    }

    // Diet: Eat Right on 6 of the last 7 days (cheat days count as kept)
    if (!cheatUntil && d > cheatCooldown) {
      let kept = 0
      for (let i = 0; i < 7; i++) {
        const x = data.days[addDays(d, -i)]
        if (x?.habits.eatright || x?.pass === 'cheat') kept++
      }
      if (kept >= 6) {
        cheatUntil = addDays(d, CHEAT_VALID)
        cheatCooldown = addDays(d, 7)
        events.push({ date: d, kind: 'cheat', text: 'Diet on track 6 of 7 days • A cheat meal is yours in the next 3 days' })
      }
    }
  }
  if (cheatUntil && cheatUntil < today) cheatUntil = undefined
  if (breakUntil && breakUntil < today) {
    breakDays = 0
    breakUntil = undefined
  }

  // Passes already set on today or later are spoken for
  for (const [k, d] of Object.entries(data.days)) {
    if (k < today) continue
    if (d.pass === 'light') light = Math.max(0, light - 1)
    if (d.pass === 'break') breakDays = Math.max(0, breakDays - 1)
    if (d.pass === 'cheat') cheatUntil = undefined
  }

  const level = levelOf(xp)
  const rank = rankOf(level)
  return {
    xp,
    level,
    rank: rank.name,
    levelFrom: xpFor(level),
    levelTo: xpFor(level + 1),
    streak,
    best,
    light,
    breakDays,
    breakUntil,
    cheatUntil,
    graceLeft: Math.max(0, rank.grace - (graceUsed[monthOf(today)] ?? 0)),
    events: events.reverse(),
    daily: daily.reverse(),
  }
}

/** XP today would add if it ends the way it's going. */
export function todayXp(data: AppData, today: string) {
  const s = scoreDay(data, today, today)
  if (s.neutral) return 0
  return s.result === 'productive' ? 10 + Math.max(0, Math.min(5, Math.floor((s.score - 70) / 6))) : s.result === 'unproductive' ? 2 : 0
}

/** Can you spend this pass on this day right now? */
export function canUsePass(p: Progress, kind: PassKind, date: string, today: string) {
  if (date < addDays(today, -1)) return false
  if (kind === 'light') return p.light > 0
  if (kind === 'break') return p.breakDays > 0 && (!p.breakUntil || date <= p.breakUntil)
  return !!p.cheatUntil && date <= p.cheatUntil && date >= today
}
