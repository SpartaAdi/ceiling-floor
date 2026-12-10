import type { AppData, Block, DayLog, DayResult, FacetId, ScoringRules } from '../types'
import { FACETS, areaGoal, blockMinutes, facetOfCategory, type FacetDef } from './facets'
import { dayTypeOf, templateFor, toKey } from './time'
import { daySummary } from './diet'
import { dueHabits } from './habits'

/**
 * The day score: how much of each scored life area's daily goal you did.
 *
 *  area  = time done ÷ daily goal (capped at 100%, so overdoing one area
 *          earns nothing extra). When an area has daily essentials (Meds,
 *          Slept on time…), it's 75% time + 25% essentials. Diet and water
 *          are essentials of Eat Right's area with part credit: each meal on
 *          plan and each glass counts.
 *  day   = weighted average of the areas (default 40 / 35 / 25).
 *  Productive = day ≥ 70% AND every scored area reaches a third of its goal.
 *  Missed     = a past day with nothing ticked.
 *  Days that don't count and days you spend a Light or Break pass on are neutral.
 */

export const DEFAULT_RULES: ScoringRules = { threshold: 70, minShare: 1 / 3 }
export const rulesOf = (data: AppData): ScoringRules => ({ ...DEFAULT_RULES, ...data.settings.scoring })

export interface AreaScore {
  id: FacetId
  def: FacetDef
  weight: number
  /** Minutes done today in this area */
  done: number
  /** Daily goal in minutes */
  goal: number
  /** Essentials linked to this area, ticked / total (diet and water give part credit) */
  essDone: number
  essTotal: number
  /** Each essential and its credit (0–1) */
  items: { id: string; label: string; credit: number; note?: string }[]
  /** 0–1 */
  score: number
  /** Points toward the day score (all areas add up to the score) */
  points: number
  /** Points this area can give */
  max: number
  /** Of `points`: from time, and from essentials */
  timePoints: number
  essPoints: number
}

export type Neutral = 'off' | 'pass'

export interface DayScore {
  date: string
  areas: AreaScore[]
  /** 0–100 */
  score: number
  /** What the numbers say (undefined while today is still going and nothing is final) */
  auto: DayResult
  /** Your verdict if you changed it, else the automatic one */
  result: DayResult
  /** You changed the automatic result */
  overridden: boolean
  /** Anything was ticked or answered that day */
  logged: boolean
  /** Today, not over yet */
  provisional: boolean
  /** A day that doesn't count, or a Light / Break pass: doesn't count either way */
  neutral?: Neutral
  /** Areas below the minimum that keep a good score from being Productive */
  short: AreaScore[]
}

/** Minutes a block counts for: partial minutes when you said so, else its full length. */
export const doneMinutes = (day: DayLog, b: Block) => {
  if (day.statuses[b.id] !== 'completed') return 0
  const full = blockMinutes(b)
  const m = day.minutes?.[b.id]
  return m === undefined ? full : Math.max(0, Math.min(full, m))
}

/** Meals, food or water logged that day. */
const hasDiet = (day: DayLog) => (!!day.meals && Object.keys(day.meals).length > 0) || !!day.foodLog?.length || !!day.water

/** Something was recorded for this day (ticks, essentials, diet or water, a verdict, or an old mode). */
export const isLogged = (day?: DayLog) =>
  !!day && (Object.keys(day.statuses).length > 0 || Object.values(day.habits).some(Boolean) || hasDiet(day) || !!day.result || !!day.confirmed || !!day.mode)

/** Anything actually done or logged (blocks, essentials, diet or water). Agreeing with or changing the result doesn't count. */
export const hasActivity = (day?: DayLog) => !!day && (Object.keys(day.statuses).length > 0 || Object.values(day.habits).some(Boolean) || hasDiet(day))

export const neutralOf = (day?: DayLog): Neutral | undefined => (day?.off ? 'off' : day?.pass === 'light' || day?.pass === 'break' ? 'pass' : undefined)

/** The areas that make up the score (weight > 0), in your order. */
export const scoredAreas = () => FACETS.filter((f) => f.weight > 0)

export function scoreDay(data: AppData, date: string, today = toKey(new Date())): DayScore {
  const day = data.days[date]
  const rules = rulesOf(data)
  const type = dayTypeOf(date)
  const blocks = day?.blocks.length || day?.custom ? day.blocks : data.templates[templateFor(date)]
  // Only habits meant for this day (their schedule, or a weekly one that's due)
  const essentials = dueHabits(data, date).filter((h) => h.facet)
  const cheat = day?.pass === 'cheat'
  // Diet and water: part credit as you go (a meal on plan, a glass of water)
  const diet = day && (day.meals || day.foodLog?.length || day.water) ? daySummary(data, date) : null
  const dietArea = essentials.find((h) => h.id === 'eatright')?.facet
  const credit = (id: string) => {
    if (day?.habits[id] || (cheat && id === 'eatright')) return 1
    if (id === 'eatright' && diet && diet.total) return Math.max(0, diet.onPlan - diet.extrasOff) / diet.total
    return 0
  }

  const areas: AreaScore[] = []
  const parts: { time: number | null; ess: number | null }[] = []
  for (const def of scoredAreas()) {
    const done = day ? blocks.filter((b) => facetOfCategory(b.category) === def.id).reduce((a, b) => a + doneMinutes(day, b), 0) : 0
    const goal = areaGoal(data, def.id, type, blocks)
    const items: AreaScore['items'] = essentials.filter((h) => h.facet === def.id).map((h) => ({ id: h.id, label: h.label, credit: credit(h.id), ...(h.id === 'eatright' && diet?.total && !day?.habits.eatright ? { note: `${diet.onPlan}/${diet.total} meals` } : {}) }))
    const waterTarget = data.mealPlan?.waterGlasses ?? 0
    if (def.id === dietArea && waterTarget > 0) items.push({ id: 'water', label: 'Water', credit: Math.min(1, (day?.water ?? 0) / waterTarget), note: `${day?.water ?? 0}/${waterTarget}` })
    if (!goal && !items.length) continue
    const essDone = items.reduce((a, x) => a + x.credit, 0)
    const time = goal ? Math.min(1, done / goal) : null
    const essPart = items.length ? essDone / items.length : null
    const score = time === null ? essPart! : essPart === null ? time : 0.75 * time + 0.25 * essPart
    areas.push({ id: def.id, def, weight: def.weight, done, goal, essDone, essTotal: items.length, items, score, points: 0, max: 0, timePoints: 0, essPoints: 0 })
    parts.push({ time, ess: essPart })
  }

  const totalW = areas.reduce((a, x) => a + x.weight, 0)
  const exact = totalW ? (areas.reduce((a, x) => a + x.weight * x.score, 0) / totalW) * 100 : 0
  const score = Math.round(exact)
  // Points per area, rounded so they add up to the score (largest remainder)
  if (totalW) {
    const raw = areas.map((a) => (a.weight * a.score * 100) / totalW)
    const base = raw.map(Math.floor)
    let left = score - base.reduce((a, b) => a + b, 0)
    raw.map((x, i) => [x - base[i], i] as const).sort((a, b) => b[0] - a[0]).forEach(([, i]) => left-- > 0 && base[i]++)
    areas.forEach((a, i) => {
      const { time, ess } = parts[i]
      a.max = Math.round((a.weight * 100) / totalW)
      a.points = base[i]
      // Split the area's points between time and essentials in proportion
      const essShare = time === null ? 1 : ess === null || !a.score ? 0 : (0.25 * ess) / a.score
      a.essPoints = Math.round(a.points * essShare)
      a.timePoints = a.points - a.essPoints
    })
  }
  const short = areas.filter((a) => a.score + 1e-9 < rules.minShare)
  const logged = isLogged(day)
  const active = hasActivity(day)
  const provisional = date >= today
  const legacyMiss = day?.mode === 'miss'
  // Nothing ticked = Missed, even if you've seen (agreed with) the day
  const auto: DayResult = legacyMiss || !active ? 'missed' : score >= rules.threshold && short.length === 0 ? 'productive' : 'unproductive'
  const result = day?.result ?? auto
  return { date, areas, score, auto, result, overridden: !!day?.result && day.result !== auto, logged, provisional, neutral: neutralOf(day), short }
}

/** First day with anything recorded: scoring starts there, so earlier days never count as misses. */
export function trackingStart(data: AppData) {
  let start: string | undefined
  for (const [k, d] of Object.entries(data.days)) if (isLogged(d) && (!start || k < start)) start = k
  return start
}

/** How a day counts: its result, 'neutral' (off / pass), or undefined for a day still to come or before you started. */
export function dayOutcome(data: AppData, date: string, today = toKey(new Date())): DayResult | 'neutral' | undefined {
  if (date > today) return undefined
  const day = data.days[date]
  if (neutralOf(day)) return 'neutral'
  if (!isLogged(day)) {
    if (date === today) return undefined
    const start = trackingStart(data)
    if (!start || date < start) return undefined
  }
  return scoreDay(data, date, today).result
}

export const RESULT_LABEL: Record<DayResult, string> = {
  productive: 'Productive',
  unproductive: 'Not productive',
  missed: 'Missed',
}

/** "2h 30m" style for minutes. */
export const fmtMin = (m: number) => {
  const h = Math.floor(m / 60)
  const r = Math.round(m % 60)
  return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`
}
