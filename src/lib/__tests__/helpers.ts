import type { AppData } from '../../types'
import { createDefaultData } from '../../data/defaults'
import { closeDay, setMinutes } from '../dayLogic'

export const fresh = (): AppData => createDefaultData()

/** Close a day with everything done except the blocks named here (title → minutes, 0 = missed). */
export function logDay(d: AppData, date: string, except: Record<string, number> = {}, habits: string[] = d.habits.map((h) => h.id)) {
  closeDay(d, date, { minutes: {}, habits })
  for (const [title, minutes] of Object.entries(except)) {
    const b = d.days[date].blocks.find((x) => x.title === title)
    if (!b) throw new Error(`No block "${title}" on ${date}`)
    setMinutes(d, date, b.id, minutes || null)
  }
  return d.days[date]
}
export const idOf = (d: AppData, date: string, title: string) => d.days[date].blocks.find((b) => b.title === title)!.id

// Fixed calendar anchors (Nov 2026): 16 = Monday, 21 = Saturday, 22 = Sunday
export const MON = '2026-11-16'
export const TUE = '2026-11-17'
export const WED = '2026-11-18'
export const THU = '2026-11-19'
export const FRI = '2026-11-20'
export const SAT = '2026-11-21'
export const SUN = '2026-11-22'
