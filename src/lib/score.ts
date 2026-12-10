import type { AppData, Block, DayLog, DayResult, FacetId, ScoringRules } from '../types'
import { FACETS, areaGoal, blockMinutes, facetOfCategory, type FacetDef } from './facets'
import { dayTypeOf, templateFor, toKey } from './time'

/**
 * The day score: how much of each scored life area's daily goal you did.
 *
 *  area  = time done ÷ daily goal (capped at 100%). When an area has daily
 *          essentials (Meds, Slept on time…), it's 75% time + 25% essentials.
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
  /** Essentials linked to this area, ticked / total */
  essDone: number
  essTotal: number
  /** 0–1 */
  score: number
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

/** Something was recorded for this day (ticks, essentials, a verdict, or an old mode). */
export const isLogged = (day?: DayLog) =>
  !!day && (Object.keys(day.statuses).length > 0 || Object.values(day.habits).some(Boolean) || !!day.result || !!day.confirmed || !!day.mode)

/** Anything actually done or ticked (blocks or essentials). Agreeing with or changing the result doesn't count. */
export const hasActivity = (day?: DayLog) => !!day && (Object.keys(day.statuses).length > 0 || Object.values(day.habits).some(Boolean))

export const neutralOf = (day?: DayLog): Neutral | undefined => (day?.off ? 'off' : day?.pass === 'light' || day?.pass === 'break' ? 'pass' : undefined)

/** The areas that make up the score (weight > 0), in your order. */
export const scoredAreas = () => FACETS.filter((f) => f.weight > 0)

export function scoreDay(data: AppData, date: string, today = toKey(new Date())): DayScore {
  const day = data.days[date]
  const rules = rulesOf(data)
  const type = dayTypeOf(date)
  const blocks = day?.blocks.length || day?.custom ? day.blocks : data.templates[templateFor(date)]
  const essentials = data.habits.filter((h) => h.kind === 'daily' && h.facet)
  const cheat = day?.pass === 'cheat'

  const areas: AreaScore[] = []
  for (const def of scoredAreas()) {
    const done = day ? blocks.filter((b) => facetOfCategory(b.category) === def.id).reduce((a, b) => a + doneMinutes(day, b), 0) : 0
    const goal = areaGoal(data, def.id, type, blocks)
    const ess = essentials.filter((h) => h.facet === def.id)
    const essDone = ess.filter((h) => day?.habits[h.id] || (cheat && h.id === 'eatright')).length
    if (!goal && !ess.length) continue
    const time = goal ? Math.min(1, done / goal) : null
    const essPart = ess.length ? essDone / ess.length : null
    const score = time === null ? essPart! : essPart === null ? time : 0.75 * time + 0.25 * essPart
    areas.push({ id: def.id, def, weight: def.weight, done, goal, essDone, essTotal: ess.length, score })
  }

  const totalW = areas.reduce((a, x) => a + x.weight, 0)
  const score = totalW ? Math.round((areas.reduce((a, x) => a + x.weight * x.score, 0) / totalW) * 100) : 0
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
