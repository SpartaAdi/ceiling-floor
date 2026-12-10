import type { AppData, DayResult, PassKind } from '../types'
import { dayOutcome, scoreDay, trackingStart } from './score'
import { addDays, dowIndex, toKey } from './time'
import { daySummary } from './diet'
import { dueHabits } from './habits'

/**
 * Light-touch progression, worked out from your days (nothing stored, so
 * fixing a past day fixes your XP too, on every device).
 *
 *  Productive      grows with your streak: 10, 12, 15, 18, then 20 XP a day
 *  Not productive  +2 (logging an honest day beats not logging); streak resets
 *  Missed          −10 and streak resets, unless your grace miss covers it
 *  Doesn't count / pass days: 0, streak kept
 *  Bonus (logged days that aren't Missed): every essential +5, the whole
 *  diet on plan +5, the day's water target +3
 *
 * Rewards (each announced the morning after you earn it):
 *  Light day pass  every 4 Productive days in a row (hold up to 2)
 *  Break           3 green weeks in a row → 2 days off, use within 30 days
 *  Cheat meal      Eat Right on 6 of the last 7 days → one cheat day within 3 days (once a week at most)
 *  Grace miss      1 a month
 */

/** XP for the nth Productive day of a streak (1-based). */
export const STREAK_XP = [10, 12, 15, 18, 20] as const
export const streakXp = (n: number) => STREAK_XP[Math.min(Math.max(n, 1), STREAK_XP.length) - 1]
export const GRACE_PER_MONTH = 1

/** Completion bonuses: on top of the day, paid as XP so the day score stays out of 100. */
export const BONUS_XP = { essentials: 5, diet: 5, water: 3 } as const

/** Bonus XP a day earned for finishing things completely. */
export function dayBonus(data: AppData, date: string): { xp: number; parts: { label: string; xp: number }[] } {
  const day = data.days[date]
  const parts: { label: string; xp: number }[] = []
  if (!day || day.off) return { xp: 0, parts }
  const ess = dueHabits(data, date)
  if (ess.length && ess.every((h) => day.habits[h.id] || (h.id === 'eatright' && day.pass === 'cheat'))) parts.push({ label: 'Every essential', xp: BONUS_XP.essentials })
  if (day.meals || day.foodLog?.length || day.water) {
    const d = daySummary(data, date)
    if (d.total && d.onPlan === d.total && !d.extrasOff) parts.push({ label: 'Whole diet on plan', xp: BONUS_XP.diet })
    if (d.waterTarget && d.water >= d.waterTarget) parts.push({ label: `${d.waterTarget} glasses of water`, xp: BONUS_XP.water })
  }
  return { xp: parts.reduce((a, x) => a + x.xp, 0), parts }
}

/** Total XP needed to reach a level: 0, 40, 120, 240, 400… */
export const xpFor = (level: number) => 20 * level * (level - 1)
export const levelOf = (xp: number) => {
  let l = 1
  while (xpFor(l + 1) <= xp) l++
  return l
}

export const MAX_LIGHT = 2
export const STREAK_FOR_PASS = 4
const BREAK_WEEKS = 3
const BREAK_DAYS = 2
const BREAK_VALID = 30
const CHEAT_VALID = 3

export type ProgressKind = 'level-up' | 'level-down' | 'light' | 'break' | 'cheat' | 'grace' | 'xp'

export interface ProgressEvent {
  date: string
  kind: ProgressKind
  text: string
  xp?: number
}

export interface Progress {
  xp: number
  level: number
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
  let weekMissed = 0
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
      streak++
      gain = streakXp(streak)
      weekProductive++
      if (streak % STREAK_FOR_PASS === 0 && light < MAX_LIGHT) {
        light++
        events.push({ date: d, kind: 'light', text: `${streak} productive days in a row • You earned a light day pass` })
      }
    } else if (out === 'unproductive') {
      gain = 2
      streak = 0
    } else {
      const m = monthOf(d)
      if ((graceUsed[m] ?? 0) < GRACE_PER_MONTH) {
        graceUsed[m] = (graceUsed[m] ?? 0) + 1
        events.push({ date: d, kind: 'grace', text: 'Grace miss used • Your streak is safe • 1 a month' })
      } else {
        gain = -Math.min(10, xp)
        streak = 0
        weekMissed++
      }
    }

    if (day?.pass === 'cheat' && cheatUntil && d <= cheatUntil) cheatUntil = undefined
    if (out === 'productive' || out === 'unproductive') gain += dayBonus(data, d).xp

    xp = Math.max(0, xp + gain)
    best = Math.max(best, streak)
    daily.push({ date: d, xp: gain, result: out })

    const after = levelOf(xp)
    if (after > before) events.push({ date: d, kind: 'level-up', text: `Level ${after}` })
    else if (after < before) events.push({ date: d, kind: 'level-down', text: `Back to level ${after}` })

    // Week closes on Sunday
    if (dowIndex(d) === 6) {
      // A green week: enough Productive days and no more misses than allowed
      const t = data.settings.targets
      weekRun = weekProductive >= t.ceiling && weekMissed <= t.miss ? weekRun + 1 : 0
      weekProductive = 0
      weekMissed = 0
      if (weekRun === BREAK_WEEKS) {
        weekRun = 0
        breakDays = BREAK_DAYS
        breakUntil = addDays(d, BREAK_VALID)
        events.push({ date: d, kind: 'break', text: `${BREAK_WEEKS} green weeks in a row • Take ${BREAK_DAYS} days off, you deserve it` })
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
  return {
    xp,
    level,
    levelFrom: xpFor(level),
    levelTo: xpFor(level + 1),
    streak,
    best,
    light,
    breakDays,
    breakUntil,
    cheatUntil,
    graceLeft: Math.max(0, GRACE_PER_MONTH - (graceUsed[monthOf(today)] ?? 0)),
    events: events.reverse(),
    daily: daily.reverse(),
  }
}

/** XP today would add if it ends the way it's going. */
export function todayXp(data: AppData, today: string, streak = computeProgress(data, today).streak) {
  const s = scoreDay(data, today, today)
  if (s.neutral) return 0
  const base = s.result === 'productive' ? streakXp(streak + 1) : s.result === 'unproductive' ? 2 : 0
  return s.result === 'missed' ? 0 : base + dayBonus(data, today).xp
}

/** Can you spend this pass on this day right now? */
export function canUsePass(p: Progress, kind: PassKind, date: string, today: string) {
  if (date < addDays(today, -1)) return false
  if (kind === 'light') return p.light > 0
  if (kind === 'break') return p.breakDays > 0 && (!p.breakUntil || date <= p.breakUntil)
  return !!p.cheatUntil && date <= p.cheatUntil && date >= today
}
