import { expect, type Page } from '@playwright/test'
import type { AppData } from '../src/types.ts'
import { createDefaultData } from '../src/data/defaults.ts'
import { closeDay, setMinutes } from '../src/lib/dayLogic.ts'
import { addDays, dayTypeOf } from '../supabase/functions/_shared/rules.ts'

/** Friday 18 December 2026, 5:40 pm in India */
export const TODAY = '2026-12-18'
export const NOW = `${TODAY}T17:40:00+05:30`
export const day = (n: number) => addDays(TODAY, n)

export const blockId = (d: AppData, date: string, title: string) => d.days[date].blocks.find((b) => b.title === title)!.id

/** Close a day; `missed` blocks by title, the rest done. */
export function closed(d: AppData, date: string, missed: string[] = [], habits = d.habits.map((h) => h.id)) {
  closeDay(d, date, { minutes: {}, habits })
  for (const t of missed) setMinutes(d, date, blockId(d, date, t), null)
}

/** Monday to Wednesday closed, Thursday forgotten, today untouched. */
export function sample(): AppData {
  const d = createDefaultData()
  d.settings.theme = 'light'
  closed(d, day(-4))
  closed(d, day(-3), ['Bunny Time'])
  closed(d, day(-2), ['Gym', 'Evening Sitting'], ['meds', 'triphala', 'brush'])
  return d
}

/** Fifteen closed days before today; on weekdays these blocks were missed */
export const fifteen = (missed: string[] = ['Evening Sitting']) => {
  const d = sample()
  d.days = {}
  for (let n = -15; n < 0; n++) closed(d, day(n), dayTypeOf(day(n)) === 'weekday' ? missed : [])
  return d
}

/** Opens the app at a fixed time (null = the test runs its own clock) with this data (null = first run). Fails the test on any page error. */
export async function open(page: Page, data: AppData | null = sample(), path = '/', now: string | null = NOW) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  if (now) await page.clock.setFixedTime(new Date(now))
  await page.addInitScript((d) => {
    if (d && !sessionStorage.getItem('seeded')) {
      localStorage.setItem('cfm:data:v1', JSON.stringify(d))
      sessionStorage.setItem('seeded', '1')
    }
  }, data)
  await page.goto(path)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  return errors
}

export const saved = (page: Page): Promise<AppData> => page.evaluate(() => JSON.parse(localStorage.getItem('cfm:data:v1')!))
export const row = (page: Page, title: string) => page.getByRole('listitem').filter({ has: page.getByText(title, { exact: true }) })
export const h1 = (page: Page) => page.getByRole('heading', { level: 1 })
export const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0)
/** Earlier blocks are folded when the day opens. */
export const unfold = (page: Page) => page.getByRole('button', { name: 'Show', exact: true }).click()
export const nowCard = (page: Page) => page.getByRole('region', { name: 'Right now' })
