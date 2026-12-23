import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { TODAY, h1, noSideScroll, open, row, sample, saved } from './fixtures.ts'

test('floors and ceilings: the preview answers at once, earlier days keep their verdict', async ({ page }) => {
  const errors = await open(page, sample(), '/#/plan')
  await expect(h1(page)).toHaveText('If you do all of itBalanced, 80%')
  for (let i = 0; i < 5; i++) await page.getByRole('button', { name: 'Raise ceiling for Body & Mind' }).click()
  await expect(h1(page)).toHaveText('If you do all of itBalanced, 94%')
  await page.getByRole('button', { name: 'Raise floor for Family & Rest' }).click()
  await expect(page.getByText('Family & Rest 45m under')).toBeVisible()
  // The floor stops 15m below the ceiling, the ceiling 15m above the floor
  for (let i = 0; i < 20; i++) {
    const b = page.getByRole('button', { name: 'Lower ceiling for Work & Growth' })
    if (await b.isDisabled()) break
    await b.click()
  }
  const r = (await saved(page)).settings.lifeAreas!.find((a) => a.label === 'Work & Growth')!.range!
  expect(r.weekday.ceiling).toBe(r.weekday.floor + 15)
  expect(r.weekend).toEqual({ floor: 120, ceiling: 240 }) // the weekend has its own
  await page.getByRole('link', { name: /Monday 14/ }).click()
  await expect(h1(page)).toHaveText('Balanced, 80%')
  await noSideScroll(page)
  expect(errors).toEqual([])
})

test('areas: rename, recolour, add, take out', async ({ page }) => {
  await open(page, sample(), '/#/plan')
  const dlg = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Edit Family & Rest' }).click()
  await dlg.getByLabel('Name').fill('Home')
  await dlg.getByRole('radio', { name: 'Rose' }).check()
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: 'Edit Home' })).toBeVisible()

  await page.getByRole('button', { name: 'Add an area' }).click()
  await dlg.getByLabel('Name').fill('Chess')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await page.getByRole('button', { name: 'Add a block' }).click()
  await dlg.getByLabel('Name').fill('Puzzles')
  await dlg.getByLabel('Area').selectOption({ label: 'Chess' })
  await dlg.getByLabel('Start').fill('22:00')
  await dlg.getByLabel('End').fill('23:00')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('img', { name: /Chess 1h,/ })).toBeVisible()

  await page.getByRole('button', { name: 'Edit Chess' }).click()
  await dlg.getByRole('button', { name: 'Remove' }).click()
  await expect(page.getByRole('button', { name: 'Edit Chess' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button', { name: 'Edit Chess' })).toBeVisible()
})

test('at most five areas, and an area without a range is not judged', async ({ page }) => {
  const d = sample()
  delete d.settings.lifeAreas![0].range
  delete d.settings.rangeLog
  await open(page, d, '/#/plan')
  await expect(page.getByText('Not judged')).toBeVisible()
  await expect(page.getByRole('img', { name: /Work & Growth/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Set a range for Work & Growth' }).click()
  await expect(page.getByRole('img', { name: /Work & Growth/ })).toBeVisible()
  for (const name of ['Four', 'Five']) {
    await page.getByRole('button', { name: 'Add an area' }).click()
    await page.getByRole('dialog').getByLabel('Name').fill(name)
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  }
  await expect(page.getByRole('button', { name: 'Add an area' })).toHaveCount(0)
})

test('routine blocks change future days, never logged ones', async ({ page }) => {
  await open(page, sample(), '/#/plan')
  const dlg = page.getByRole('dialog')
  await page.getByRole('button', { name: /^Reading/ }).click()
  await dlg.getByLabel('End').fill('22:30')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, 'Reading')).toContainText('1h')
  await page.getByRole('button', { name: /^Office/ }).click()
  await dlg.getByRole('button', { name: 'Delete' }).click()
  await expect(row(page, 'Office')).toHaveCount(0)
  await page.getByRole('link', { name: /Monday 14/ }).click()
  await expect(row(page, 'Office')).toBeVisible()
  await expect(row(page, 'Reading')).toContainText('30m')
  await page.getByRole('link', { name: /Friday 18/ }).click()
  await expect(row(page, 'Office')).toHaveCount(0)
})

test('an empty weekend can start from the weekday', async ({ page }) => {
  const d = sample()
  d.templates.weekend = []
  await open(page, d, '/#/plan')
  await page.getByRole('radio', { name: 'Weekend' }).check()
  await expect(h1(page)).toHaveText('Nothing planned yet')
  await page.getByRole('button', { name: 'Start from the weekday routine' }).click()
  await expect(row(page, 'Gym')).toBeVisible()
  await expect(h1(page)).toContainText('alanced')
})

test('habits: chosen days, times a week, reminder times, delete', async ({ page }) => {
  await open(page, sample(), '/#/plan')
  const dlg = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Add a habit' }).click()
  await dlg.getByLabel('Name').fill('Stretch')
  await dlg.getByRole('radio', { name: 'Some days' }).check()
  for (const n of ['Tue', 'Thu', 'Sat', 'Sun']) await dlg.getByRole('button', { name: n }).click()
  await dlg.getByRole('button', { name: 'Add a reminder' }).click()
  await dlg.getByLabel('Reminder 1', { exact: true }).fill('07:15')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: /^Stretch/ })).toContainText('Mon, Wed, Fri, 7:15 am')
  expect((await saved(page)).habits.at(-1)).toMatchObject({ label: 'Stretch', kind: 'daily', days: [0, 2, 4], times: ['07:15'] })

  await page.getByRole('button', { name: /^Stretch/ }).click()
  await dlg.getByRole('radio', { name: 'Times a week' }).check()
  await dlg.getByRole('button', { name: 'More times' }).click()
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('button', { name: /^Stretch/ })).toContainText('4 times a week')
  await page.getByRole('button', { name: /^Stretch/ }).click()
  await dlg.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('button', { name: /^Stretch/ })).toHaveCount(0)
})

test('phone notifications: switches, times and honest previews', async ({ page }) => {
  await open(page, sample(), '/#/plan')
  const note = page.getByText(/^Did .+ happen\?$/)
  await expect(note).toBeVisible()
  const sw = page.getByRole('switch', { name: 'Close the day' })
  await sw.click()
  await expect(note).toHaveCount(0)
  await page.getByLabel('Morning time').fill('07:00')
  await page.reload()
  await expect(sw).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByLabel('Morning time')).toHaveValue('07:00')
  expect((await saved(page)).settings.reminders).toMatchObject({ morning: '07:00', mute: ['close'] })
})

test('settings: theme, backup, restore and clearing', async ({ page }, info) => {
  await open(page, sample(), '/#/plan')
  await page.getByRole('button', { name: 'Settings' }).click()
  const dlg = page.getByRole('dialog', { name: 'Settings' })
  await dlg.getByRole('radio', { name: 'Dark' }).check()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')

  const [file] = await Promise.all([page.waitForEvent('download'), dlg.getByRole('button', { name: 'Save a backup' }).click()])
  const path = info.outputPath('backup.json')
  await file.saveAs(path)
  expect(Object.keys(JSON.parse(readFileSync(path, 'utf8')).days)).toHaveLength(3)

  await dlg.getByRole('button', { name: 'Clear data' }).click()
  await dlg.getByRole('button', { name: 'Keep it' }).click()
  await dlg.getByRole('button', { name: 'Clear data' }).click()
  await dlg.getByRole('button', { name: 'Clear everything' }).click()
  await expect.poll(async () => Object.keys((await saved(page)).days).length).toBe(0)

  await page.getByRole('button', { name: 'Settings' }).click()
  await dlg.getByLabel('Restore a backup').setInputFiles(path)
  await expect(dlg.getByText('3 logged days')).toBeVisible()
  await dlg.getByRole('button', { name: 'Restore it' }).click()
  await expect.poll(async () => Object.keys((await saved(page)).days).length).toBe(3)

  await page.getByRole('button', { name: 'Settings' }).click()
  await dlg.getByLabel('Restore a backup').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"nope":1}') })
  await expect(dlg.getByRole('alert')).toBeVisible()
  expect(Object.keys((await saved(page)).days)).toHaveLength(3)
  expect(TODAY in (await saved(page)).days).toBe(false)
})

test('an evening time in the quiet hours says when it really comes', async ({ page }) => {
  await open(page, sample(), '/#/plan')
  const hint = page.getByText('Close the day comes at 9:55 pm')
  await expect(hint).toHaveCount(0)
  await page.getByLabel('Evening time').fill('00:30')
  await expect(hint).toBeVisible()
})

test('one move fixes the routine for every day, with undo', async ({ page }) => {
  await open(page, sample(), '/#/plan')
  await expect(page.getByText('Move 30m from Cardio & Dinner to Family & Rest on every weekday?')).toBeVisible()
  await page.getByRole('button', { name: 'Change the routine' }).click()
  await expect(h1(page)).toHaveText(/Balanced, (8[1-9]|9\d)%/)
  const block = async (t: string) => (await saved(page)).templates.weekday.find((b) => b.title === t)
  await expect.poll(async () => (await block('Bunny Time'))?.start).toBe('17:30')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(async () => (await block('Bunny Time'))?.start).toBe('18:00')
})
