import { detailLine } from './details'
import { RESULT_LABEL, isLogged, scoreDay } from './score'
import type { AppData } from '../types'
import type { Tab } from '../components/Sidebar'
import { TABS } from '../components/Sidebar'
import { searchFoods } from './foodParse'
import { foodN } from './nutrition'
import { brandLabel, qtyLabel } from '../data/foods'
import { addDays, dowIndex, fmtLong, fromKey, toKey, weekStartOf } from './time'
import { activeGoals } from './goals'

export type SearchAction = { kind: 'tab'; tab: Tab } | { kind: 'day'; date: string } | { kind: 'review'; ws: string }

export interface SearchHit {
  id: string
  group: 'Go to' | 'Days' | 'Notes' | 'Goals' | 'Routine' | 'Foods'
  title: string
  sub: string
  action: SearchAction
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

/** "yesterday", "fri", "last monday", "12 nov", "nov 12", "2026-11-12" → date key. */
export function parseDay(q: string, today: string): string | null {
  const s = norm(q)
  if (!s) return null
  if (s === 'today') return today
  if (s === 'yesterday') return addDays(today, -1)
  if (s === 'tomorrow') return addDays(today, 1)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
  const last = s.startsWith('last ')
  const name = s.replace(/^last /, '')
  const di = name.length >= 3 ? DAYS.findIndex((d) => d.startsWith(name)) : -1
  if (di >= 0) {
    // Most recent such weekday (today counts unless "last")
    let back = (dowIndex(today) - di + 7) % 7
    if (back === 0 && last) back = 7
    return addDays(today, -back)
  }
  const m = s.match(/^(\d{1,2})\s*([a-z]{3,})$/) ?? s.match(/^([a-z]{3,})\s*(\d{1,2})$/)
  if (m) {
    const [day, mon] = /^\d/.test(m[1]) ? [Number(m[1]), m[2]] : [Number(m[2]), m[1]]
    const mi = MONTHS.findIndex((x) => mon.startsWith(x))
    if (mi < 0 || day < 1 || day > 31) return null
    const t = fromKey(today)
    let d = new Date(t.getFullYear(), mi, day)
    if (toKey(d) > addDays(today, 30)) d = new Date(t.getFullYear() - 1, mi, day)
    return toKey(d)
  }
  return null
}

const REFLECTION_LABEL: Record<string, string> = { win: 'Win', grateful: 'Grateful', lesson: 'Lesson', bother: 'Bothering me', why: 'Why', focus: 'Focus' }
const REVIEW_LABEL: Record<string, string> = { wentWell: 'Went well', blockers: 'Got in the way', change: 'Change for next week' }

const snippet = (text: string, q: string) => {
  const i = norm(text).indexOf(q)
  const start = Math.max(0, i - 30)
  return `${start > 0 ? '…' : ''}${text.slice(start, start + 90).replace(/\s+/g, ' ')}${text.length > start + 90 ? '…' : ''}`
}

/** One search box for the whole app: screens, days, your notes, goals, routine blocks and foods. */
export function searchAll(data: AppData, query: string, today: string): SearchHit[] {
  const q = norm(query)
  const hits: SearchHit[] = []
  for (const t of TABS)
    if (!q || norm(t.label).includes(q) || norm(t.sub).includes(q)) hits.push({ id: `tab-${t.id}`, group: 'Go to', title: t.label, sub: t.sub, action: { kind: 'tab', tab: t.id } })
  if (!q) return hits

  const day = parseDay(query, today)
  if (day) {
    const d = data.days[day]
    hits.push({ id: `day-${day}`, group: 'Days', title: fmtLong(day), sub: day > today ? 'Plan this day' : isLogged(d) ? `${RESULT_LABEL[scoreDay(data, day, today).result]} day` : day === today ? 'Not started' : 'Not logged', action: { kind: 'day', date: day } })
  }

  if (q.length >= 2) {
    const notes: SearchHit[] = []
    for (const d of Object.values(data.days).sort((a, b) => b.date.localeCompare(a.date)))
      for (const [k, v] of Object.entries(d.reflection ?? {}))
        if (v && norm(v).includes(q)) notes.push({ id: `note-${d.date}-${k}`, group: 'Notes', title: snippet(v, q), sub: `${REFLECTION_LABEL[k] ?? k} • ${fmtLong(d.date)}`, action: { kind: 'day', date: d.date } })
    for (const [ws, w] of Object.entries(data.weeks).sort((a, b) => b[0].localeCompare(a[0])))
      for (const k of ['wentWell', 'blockers', 'change'] as const) {
        const v = w.review?.[k]
        if (v && norm(v).includes(q)) notes.push({ id: `review-${ws}-${k}`, group: 'Notes', title: snippet(v, q), sub: `${REVIEW_LABEL[k]} • Week of ${fmtLong(ws)}`, action: { kind: 'review', ws: weekStartOf(ws) } })
      }
    hits.push(...notes.slice(0, 6))

    for (const g of activeGoals(data)) if (norm(g.title).includes(q)) hits.push({ id: `goal-${g.id}`, group: 'Goals', title: g.title, sub: `${g.period === 'week' ? 'Weekly' : 'Monthly'} goal`, action: { kind: 'tab', tab: 'goals' } })

    const seen = new Set<string>()
    for (const blocks of Object.values(data.templates))
      for (const b of blocks)
        if (norm(b.title).includes(q) && !seen.has(b.title)) {
          seen.add(b.title)
          if (seen.size <= 4) hits.push({ id: `block-${b.id}`, group: 'Routine', title: b.title, sub: detailLine(b.details) || 'Routine block', action: { kind: 'tab', tab: 'routine' } })
        }

    for (const { food, qty } of searchFoods(query, 4)) {
      const n = qty ?? food.defaultQty
      hits.push({
        id: `food-${food.id}`,
        group: 'Foods',
        title: food.name,
        sub: [brandLabel(food), qtyLabel(food, n), `≈ ${Math.round(foodN(food.id, n).kcal)} kcal`, `${Math.round(foodN(food.id, n).protein)}g protein`].filter(Boolean).join(' • '),
        action: { kind: 'day', date: today },
      })
    }
  }
  return hits
}
