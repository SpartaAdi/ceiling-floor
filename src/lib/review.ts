import type { AppData, DayLog } from '../types'
import { isLogged, scoreDay } from './score'
import { activeGoals, evaluateGoal } from './goals'
import { computeFacets, growthHours, lifeScore, logsIn } from './insights'
import { HOUR_FACETS } from './facets'
import { blockReport, blockScore, summarizeWeek, weakest } from './stats'
import { addDays, dowIndex, weekDays, weekStartOf } from './time'
import { dietAdherence, eatOutsInWeek } from './diet'

/** Sunday reviews the current week; any other day reviews the previous week. */
export const defaultReviewWeek = (today: string) => (dowIndex(today) === 6 ? weekStartOf(today) : addDays(weekStartOf(today), -7))

export function weekReview(data: AppData, ws: string, today: string) {
  const range: [string, string] = [ws, addDays(ws, 6)]
  const days = logsIn(data, range)
  const prevDays = logsIn(data, [addDays(ws, -7), addDays(ws, -1)])
  const summary = summarizeWeek(data, ws, today)
  const facets = computeFacets(data, days)
  const prevFacets = prevDays.some(isLogged) ? computeFacets(data, prevDays) : null

  const byDay = weekDays(ws).map((key) => {
    const d = data.days[key]
    const s = blockScore(d)
    const day = summary.days.find((x) => x.key === key)!
    const logged = isLogged(d) && key <= today
    return { key, result: day.result, logged, score: logged ? scoreDay(data, key, today).score : null, done: s.done, total: s.total, pct: s.total ? Math.round((s.done / s.total) * 100) : null, energy: d?.energy }
  })
  const scored = byDay.filter((d) => d.logged && d.score !== null && d.result !== 'neutral').map((d) => ({ ...d, pct: d.score }))
  const best = scored.length ? scored.reduce((a, b) => (b.pct! > a.pct! ? b : a)) : null
  const toughest = scored.length > 1 ? scored.reduce((a, b) => (b.pct! < a.pct! ? b : a)) : null
  const energies = days.map((d) => d.energy).filter((e): e is number => !!e)
  const avgOf = (keys: string[]) => {
    const xs = keys.filter((k) => k < today || (k === today && isLogged(data.days[k]))).filter((k) => isLogged(data.days[k]) || k < today).map((k) => scoreDay(data, k, today)).filter((x) => !x.neutral && x.logged).map((x) => x.score)
    return xs.length ? Math.round(xs.reduce((a, b) => a + b) / xs.length) : null
  }
  const avgScore = avgOf(weekDays(ws))
  const prevAvgScore = avgOf(weekDays(addDays(ws, -7)))

  const elapsed = weekDays(ws).filter((k) => k <= today).length
  const habits = data.habits.map((h) =>
    h.kind === 'daily'
      ? { habit: h, done: days.filter((d) => d.habits[h.id]).length, of: elapsed }
      : { habit: h, done: data.weeks[ws]?.care[h.id] ? 1 : 0, of: 1 },
  )

  const goals = activeGoals(data)
    .filter((g) => g.period === 'week')
    .map((g) => ({ goal: g, ev: evaluateGoal(data, g, today, ws) }))

  const reflect = (f: (d: DayLog) => string | undefined) =>
    days
      .map((d) => ({ date: d.date, text: f(d) }))
      .filter((x): x is { date: string; text: string } => !!x.text)

  return {
    ws,
    summary,
    facets,
    prevFacets,
    life: lifeScore(facets),
    prevLife: prevFacets ? lifeScore(prevFacets) : null,
    growth: growthHours(facets),
    prevGrowth: prevFacets ? growthHours(prevFacets) : null,
    byDay,
    best,
    toughest,
    avgScore,
    prevAvgScore,
    avgEnergy: energies.length ? energies.reduce((a, b) => a + b) / energies.length : null,
    habits,
    diet: { ...dietAdherence(data, days), eatOuts: eatOutsInWeek(data, ws).length, allowance: data.mealPlan.eatOutPerWeek },
    goals,
    bottleneck: weakest(blockReport(days))[0] ?? null,
    wins: reflect((d) => d.reflection?.win),
    lessons: reflect((d) => d.reflection?.lesson),
    grateful: reflect((d) => d.reflection?.grateful),
    bothers: reflect((d) => {
      const b = d.reflection?.bother
      const w = d.reflection?.why
      return b ? (w ? `${b} — because ${w}` : b) : undefined
    }),
    logged: days.filter(isLogged).length,
  }
}

/** Week start of a finished-but-unreviewed week to nudge about (Sun–Tue only), else null. */
export function reviewDue(data: AppData, today: string): string | null {
  const dow = dowIndex(today)
  if (dow > 1 && dow < 6) return null
  const ws = defaultReviewWeek(today)
  if (data.weeks[ws]?.review?.completedAt) return null
  const logged = weekDays(ws).some((k) => isLogged(data.days[k]))
  return logged ? ws : null
}

const DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const hrs = (h: number) => `${Math.round(h * 2) / 2}h`.replace('.0h', 'h')
const joinAnd = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`)

/**
 * "Your week in brief": up to four plain sentences written from the numbers
 * (no AI) — result, biggest shift and where it happened, best/toughest day, habits.
 */
export function weekStory(data: AppData, r: ReturnType<typeof weekReview>): string[] {
  const out: string[] = []
  const s = r.summary
  const parts = [s.productive && `${s.productive} productive`, s.unproductive && `${s.unproductive} not productive`, s.missed && `${s.missed} missed`].filter(Boolean) as string[]
  if (parts.length) out.push(`${joinAnd(parts)} day${s.logged === 1 ? '' : 's'} — ${s.remaining > 0 ? 'on course for a' : 'closed as a'} ${s.remaining > 0 ? s.projected : s.actual} week.`.replace(/^\w/, (c) => c.toUpperCase()))

  // Biggest move in an hours area, and the days that drove it
  if (r.prevFacets) {
    const moves = HOUR_FACETS.map((f) => ({ f, d: r.facets[f.id].hours - r.prevFacets![f.id].hours })).filter((x) => Math.abs(x.d) >= 1)
    moves.sort((a, b) => Math.abs(b.d) - Math.abs(a.d))
    const top = moves[0]
    if (top) {
      const logged = r.byDay.filter((d) => d.logged)
      const perDay = logged.map((d) => ({ key: d.key, h: computeFacets(data, [data.days[d.key]])[top.f.id].hours }))
      perDay.sort((a, b) => (top.d < 0 ? a.h - b.h : b.h - a.h))
      const where = perDay.slice(0, 2).map((x) => DOW[dowIndex(x.key)])
      out.push(`${top.f.label} ${top.d < 0 ? 'fell' : 'rose'} ${hrs(Math.abs(top.d))} vs last week${where.length ? `, ${top.d < 0 ? 'lowest' : 'highest'} on ${joinAnd(where)}` : ''}.`)
    }
  }

  if (r.best && r.toughest && r.best.key !== r.toughest.key)
    out.push(`Best day ${DOW[dowIndex(r.best.key)]} (score ${r.best.pct}) • toughest ${DOW[dowIndex(r.toughest.key)]} (${r.toughest.pct}).`)
  else if (r.best) out.push(`Best day ${DOW[dowIndex(r.best.key)]} with a score of ${r.best.pct}.`)

  const daily = r.habits.filter((h) => h.habit.kind === 'daily' && h.of > 0)
  if (daily.length) {
    const held = daily.filter((h) => h.done === h.of).map((h) => h.habit.label)
    const slipped = [...daily].sort((a, b) => a.done / a.of - b.done / b.of)[0]
    const bits = []
    if (held.length) bits.push(`${joinAnd(held.slice(0, 3))} held every day`)
    if (slipped && slipped.done / slipped.of < 0.6) bits.push(`${slipped.habit.label} slipped (${slipped.done}/${slipped.of})`)
    if (bits.length) out.push(`${bits.join(' • ').replace(/^\w/, (c) => c.toUpperCase())}.`)
  }
  return out.slice(0, 4)
}
