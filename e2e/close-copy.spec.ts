import { expect, test } from '@playwright/test'
import { TODAY, blockId, closed, day, h1, open, row, sample, saved, unfold } from './fixtures.ts'

test('close the day: everything starts as done, change the exceptions, save once', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Close the day' }).click()
  const dlg = page.getByRole('dialog', { name: 'Close the day' })
  await expect(dlg.getByRole('heading', { level: 2 })).toHaveText('Productive. Balanced, 80%')
  await expect(dlg.locator('[aria-pressed=false]')).toHaveText(['Besan Scrub', 'Oiling']) // once a week, not due today
  await expect(dlg.getByText('Morning Reset, Shake & Bath, Breakfast & Leave, Night Care')).toBeVisible() // one line; Office is long enough to have its own
  await dlg.getByRole('button', { name: 'Less Bunny Time' }).click()
  await dlg.getByRole('button', { name: 'Less Bunny Time' }).click()
  await expect(dlg.getByRole('heading', { level: 2 })).toHaveText('Productive. Unbalanced by 27%')
  await expect(dlg.getByText('planned 1h 30m')).toBeVisible()
  await dlg.getByRole('button', { name: 'More Gym', exact: true }).click()
  await dlg.getByRole('button', { name: 'More Gym', exact: true }).click()
  await dlg.getByRole('button', { name: 'Reading', exact: true }).click()
  await dlg.getByRole('button', { name: 'Meds', exact: true }).click()
  await dlg.getByRole('button', { name: 'Save the day' }).click()

  await expect(h1(page)).not.toContainText('Heading for')
  await expect(page.getByRole('button', { name: 'Change it' })).toBeVisible()
  const d = await saved(page)
  const id = (t: string) => blockId(d, TODAY, t)
  expect(d.days[TODAY].confirmed).toBe(true)
  expect(d.days[TODAY].minutes).toEqual({ [id('Bunny Time')]: 60, [id('Gym')]: 150 })
  expect(d.days[TODAY].statuses[id('Reading')]).toBe('missed')
  expect(d.days[TODAY].statuses[id('Office')]).toBe('completed')
  expect(d.days[TODAY].habits.meds).toBeUndefined()

  // Reopening keeps what was saved
  await page.getByRole('button', { name: 'Change it' }).click()
  await expect(dlg.getByRole('button', { name: 'Reading', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await expect(dlg.getByText('planned 1h 30m')).toBeVisible()
  await dlg.getByRole('button', { name: 'Cancel' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button', { name: 'Close the day' })).toBeVisible()
})

test('what was already marked keeps its value', async ({ page }) => {
  await open(page)
  await unfold(page)
  await page.getByRole('button', { name: /^Gym,/ }).click()
  await page.getByRole('dialog').getByRole('radio', { name: 'Missed' }).check()
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await page.getByRole('button', { name: 'Close the day' }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Gym', exact: true })).toHaveAttribute('aria-pressed', 'false')
})

test('a forgotten yesterday is one line on today', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Close yesterday' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Save the day' }).click()
  await expect(page.getByRole('button', { name: 'Close yesterday' })).toHaveCount(0)
  expect((await saved(page)).days[day(-1)].confirmed).toBe(true)
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
})

test('the notification link opens the right day, once', async ({ page }) => {
  // Tapped after midnight: still closes Friday
  await open(page, sample(), `/?close=${TODAY}`, `${day(1)}T00:20:00+05:30`)
  const dlg = page.getByRole('dialog', { name: 'Close the day' })
  await expect(dlg.getByText('Friday 18 December')).toBeVisible()
  await dlg.getByRole('button', { name: 'Save the day' }).click()
  expect((await saved(page)).days[TODAY].confirmed).toBe(true)
  await page.reload()
  await expect(h1(page)).toBeVisible()
  await expect(dlg).toHaveCount(0)
})

test('copy a day: last seven days, leave some out, marked blocks stay', async ({ page }) => {
  const d = sample()
  closed(d, day(-1))
  await open(page, d)
  await unfold(page)
  await page.getByRole('button', { name: 'Gym done' }).click()
  await page.getByRole('button', { name: 'Copy a day' }).click()
  const dlg = page.getByRole('dialog', { name: 'Copy a day' })
  await expect(dlg.getByRole('button', { name: /blocks/ })).toHaveCount(7)
  await dlg.getByRole('button', { name: /Yesterday/ }).click()
  await dlg.getByRole('button', { name: /^Reading/ }).click()
  await dlg.getByRole('button', { name: 'Use 12 blocks' }).click()
  await expect(page.getByRole('status')).toContainText('11 blocks copied') // Gym was marked, so its copy is skipped
  await expect(row(page, 'Reading')).toHaveCount(0)
  const s = await saved(page)
  expect(Object.values(s.days[TODAY].statuses)).toEqual(['completed'])
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row(page, 'Reading')).toBeVisible()
})

test('copy onto an empty weekend', async ({ page }) => {
  const d = sample()
  d.templates.weekend = []
  await open(page, d, `/#/day/${day(1)}`)
  await page.getByRole('button', { name: 'Copy a day' }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: /Today/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Use 13 blocks' }).click()
  await expect(h1(page)).toContainText('alanced')
  await expect(row(page, 'Gym')).toBeVisible()
})

test('changing a closed day keeps what was never ticked as not done', async ({ page }) => {
  const d = sample()
  const old = d.days[day(-4)]
  delete old.confirmed // a day from the previous version: some ticked, the rest left alone
  for (const t of ['Gym', 'Office', 'Evening Sitting']) delete old.statuses[blockId(d, day(-4), t)]
  await open(page, d, `/#/day/${day(-4)}`)
  const verdict = await h1(page).textContent()
  await page.getByRole('button', { name: 'Change it' }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByRole('button', { name: 'Gym', exact: true })).toHaveAttribute('aria-pressed', 'false')
  await dlg.getByRole('button', { name: 'Save the day' }).click()
  await expect(h1(page)).toHaveText(verdict!)
})

test('a click just inside the edge of a form keeps it open, outside closes it', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Add a block' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Name').fill('Call mum')
  const b = (await dlg.boundingBox())!
  await page.mouse.click(b.x + 8, b.y + b.height / 2)
  await expect(dlg.getByLabel('Name')).toHaveValue('Call mum')
  await page.mouse.click(b.x - 40, b.y + b.height / 2)
  await expect(dlg).toHaveCount(0)
})
