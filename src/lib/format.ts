import type { AppData } from '../types'
import { addDays, dow, type Balance, type DayEval, type Result } from '../../supabase/functions/_shared/rules.ts'
import { areaLabel } from './areas'
import { detailItems } from './details'
import { fromKey } from './time'

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** 105 → "1h 45m" */
export function dur(min: number) {
  const m = Math.round(min)
  const h = Math.floor(m / 60)
  return h ? (m % 60 ? `${h}h ${m % 60}m` : `${h}h`) : `${m}m`
}
/** "17:40" → "5:40 pm"; a block ending 23:59 ends at midnight */
export function clockLabel(hhmm: string, isEnd = false) {
  const [h, m] = isEnd && hhmm === '23:59' ? [0, 0] : hhmm.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`
}
/** "7:30 to 8:30 pm" */
export function spanLabel(start: string, end: string) {
  const [a, b] = [clockLabel(start), clockLabel(end, true)]
  return `${a.slice(-2) === b.slice(-2) ? a.slice(0, -3) : a} to ${b}`
}
export const detailText = (details?: string) => detailItems(details).join(', ')

/** "Monday 14 December" */
export const longDate = (key: string) => `${DAYS[dow(key)]} ${fromKey(key).getDate()} ${MONTHS[fromKey(key).getMonth()]}`
/** "14 Dec" */
export const shortDate = (key: string) => `${fromKey(key).getDate()} ${MONTHS[fromKey(key).getMonth()].slice(0, 3)}`
/** "14 to 20 December" */
export function weekLabel(start: string) {
  const month = (key: string) => MONTHS[fromKey(key).getMonth()]
  const end = addDays(start, 6)
  return `${fromKey(start).getDate()}${month(start) === month(end) ? '' : ` ${month(start)}`} to ${fromKey(end).getDate()} ${month(end)}`
}
/** "Fri 18" */
export const stripDate = (key: string) => `${DAYS[dow(key)].slice(0, 3)} ${fromKey(key).getDate()}`
export function dayTitle(key: string, today: string) {
  if (key === today) return 'Today'
  if (key === addDays(today, -1)) return 'Yesterday'
  if (key === addDays(today, 1)) return 'Tomorrow'
  return longDate(key)
}

export const RESULT_TEXT: Record<Result, string> = {
  productive: 'Productive',
  unproductive: 'Not productive',
  missed: 'Missed',
  open: 'Not finished',
  off: 'Day off',
  none: 'Not logged',
}

export const balanceText = (b: Balance) => (b.ok ? `Balanced, ${100 - b.pct}%` : `Unbalanced by ${b.pct}%`)

export const causeParts = (data: AppData, b: Balance) => b.off.map((x) => ({ label: areaLabel(data, x.id), text: `${dur(Math.abs(x.min))} ${x.min > 0 ? 'over' : 'under'}` }))

/** What a change to a block does to the day. */
export function effectText(data: AppData, before: Balance | null, after: Balance | null) {
  if (!after) return ''
  if (after.ok) return before?.ok ? 'Day stays balanced' : 'Makes the day balanced'
  if (before && !before.ok && before.pct !== after.pct) return `Unbalanced by ${after.pct}%, was ${before.pct}%`
  const was = (id: string) => before?.off.find((x) => x.id === id)?.min ?? 0
  const worse = (x: Balance['off'][number]) => Math.abs(x.min) - Math.abs(was(x.id))
  const most = after.off.reduce((a, b) => (worse(b) > worse(a) ? b : a))
  const [cause] = causeParts(data, { ...after, off: [most] })
  return `Unbalanced by ${after.pct}%, ${cause.label} ${cause.text}`
}

export function headline(e: DayEval): { small?: string; title: string } {
  if (e.off) return { title: 'Day off' }
  if (e.result === 'none') return { title: 'Nothing logged' }
  if (e.result === 'missed') return { title: 'Missed' }
  if (!e.balance) return { title: e.phase === 'past' || e.closed ? RESULT_TEXT[e.result] : 'Nothing planned yet' }
  return e.phase === 'today' && !e.closed ? { small: 'Heading for', title: balanceText(e.balance) } : { title: balanceText(e.balance) }
}
