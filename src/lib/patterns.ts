import type { AppData, DayLog } from '../types'
import { GROWTH_FACETS, facetOfCategory } from './facets'
import { addDays } from './time'

export interface Pattern {
  title: string
  sub: string
  /** Energy difference, with − without (out of 5) */
  diff: number
}

const MIN_DAYS = 3
const MIN_DIFF = 0.4
const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

/**
 * What goes with your better days: average check-in energy on days you did X
 * vs days you didn't (last 90 days, at least 3 days on each side). Pure arithmetic.
 */
export function energyPatterns(data: AppData, today: string, window = 90): Pattern[] {
  const from = addDays(today, -window)
  const days = Object.values(data.days).filter((d) => d.date >= from && d.date <= today && d.energy)
  const out: Pattern[] = []
  const test = (label: string, did: (d: DayLog) => boolean | undefined) => {
    const yes: number[] = []
    const no: number[] = []
    for (const d of days) {
      const v = did(d)
      if (v === undefined) continue
      ;(v ? yes : no).push(d.energy!)
    }
    if (yes.length < MIN_DAYS || no.length < MIN_DAYS) return
    const diff = avg(yes) - avg(no)
    if (Math.abs(diff) < MIN_DIFF) return
    const r = Math.round(Math.abs(diff) * 10) / 10
    const sub = `${avg(yes).toFixed(1)} vs ${avg(no).toFixed(1)} out of 5 • ${yes.length} vs ${no.length} days`
    if (out.some((p) => p.sub === sub)) return // same days as one already found (e.g. Exercise habit ≈ Fitness blocks)
    out.push({
      title: `Energy is ${r.toFixed(1)} point${r === 1 ? '' : 's'} ${diff > 0 ? 'higher' : 'lower'} on days with ${label}`,
      sub,
      diff,
    })
  }

  for (const h of data.habits.filter((x) => x.kind === 'daily')) test(h.label, (d) => !!d.habits[h.id])
  for (const f of GROWTH_FACETS)
    test(f.label, (d) => {
      const own = d.blocks.filter((b) => facetOfCategory(b.category) === f.id)
      if (!own.length) return undefined
      return own.some((b) => d.statuses[b.id] === 'completed')
    })
  // Sleep: lights out on time the night before
  test('sleep on time the night before', (d) => {
    const prev = data.days[addDays(d.date, -1)]
    if (prev?.habits.sleep !== undefined) return prev.habits.sleep
    // Older days: the Sleep block's tick
    const rest = prev?.blocks.find((b) => b.category === 'rest')
    if (!rest || !prev?.statuses[rest.id]) return undefined
    return prev.statuses[rest.id] === 'completed'
  })
  return out.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 4)
}
