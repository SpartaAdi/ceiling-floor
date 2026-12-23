import { expect, test, type Page } from '@playwright/test'
import { h1, noSideScroll, open, row, sample, saved, TODAY } from './fixtures.ts'

// The weekday routine on the Mac: the same timeline as Today, for every weekday
const line = (page: Page) => page.getByRole('group', { name: 'Timeline' })
const routine = async (page: Page, title: string, type: 'weekday' | 'weekend' = 'weekday') => (await saved(page)).templates[type].find((b) => b.title === title)
async function pull(page: Page, title: string, part: 'middle' | 'top' | 'bottom', dy: number, drop = true) {
  await row(page, title).evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const b = (await row(page, title).boundingBox())!
  const y = part === 'top' ? b.y + 2 : part === 'bottom' ? b.y + b.height - 2 : b.y + b.height / 2
  await page.mouse.move(b.x + 120, y)
  await page.mouse.down()
  await page.mouse.move(b.x + 120, y + dy, { steps: 5 })
  if (drop) await page.mouse.up()
}

test('the routine is a timeline: slide and stretch, the panel answers, undo', async ({ page }) => {
  const errors = await open(page, sample(), '/#/plan')
  await expect(h1(page)).toHaveText('If you do all of itBalanced, 80%')
  await pull(page, 'Bunny Time', 'top', 60, false)
  await expect(h1(page)).not.toHaveText('If you do all of itBalanced, 80%')
  expect(await routine(page, 'Bunny Time')).toMatchObject({ start: '18:00' }) // not yet
  await page.mouse.up()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await routine(page, 'Bunny Time')).toMatchObject({ start: '19:00', end: '19:30' })
  await expect(page.getByText('Bunny Time 7:00 to 7:30 pm on weekdays')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  expect(await routine(page, 'Bunny Time')).toMatchObject({ start: '18:00', end: '19:30' })
  await expect(h1(page)).toHaveText('If you do all of itBalanced, 80%')
  await pull(page, 'Reading', 'middle', 60)
  expect(await routine(page, 'Reading')).toMatchObject({ start: '22:30', end: '23:00' })
  await noSideScroll(page)
  // Today follows, a day already logged does not
  await page.getByRole('link', { name: /Friday 18/ }).click()
  await expect(row(page, 'Reading')).toContainText('10:30 to 11:00 pm')
  expect((await saved(page)).days[TODAY]).toBeUndefined()
  await page.getByRole('link', { name: /Monday 14/ }).click()
  await expect(row(page, 'Reading')).toContainText('9:30 to 10:00 pm')
  expect(errors).toEqual([])
})

test('an overlap in the routine waits for you to push the rest later', async ({ page }) => {
  await open(page, sample(), '/#/plan')
  await pull(page, 'Evening Sitting', 'bottom', 30)
  expect(await routine(page, 'Night Care')).toMatchObject({ start: '21:00' })
  await expect(page.getByText('Night Care overlaps Evening Sitting')).toBeVisible()
  await page.getByRole('button', { name: 'Push the rest later' }).click()
  expect(await routine(page, 'Night Care')).toMatchObject({ start: '21:30', end: '22:00' })
  expect(await routine(page, 'Reading')).toMatchObject({ start: '22:00', end: '22:30' })
  await expect(page.getByRole('button', { name: 'Push the rest later' })).toHaveCount(0)
})

test('free time in the routine can be filled, and a click still opens a block', async ({ page }) => {
  await open(page, sample(), '/#/plan')
  await pull(page, 'Reading', 'middle', 60)
  await line(page).getByRole('button', { name: '1h free, 9:30 to 10:30 pm' }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByLabel('Start')).toHaveValue('21:30')
  await dlg.getByLabel('Name').fill('Walk')
  await dlg.getByRole('button', { name: 'Save' }).click()
  expect(await routine(page, 'Walk')).toMatchObject({ start: '21:30', end: '22:30' })
  await page.getByRole('button', { name: /^Reading, / }).click()
  await expect(dlg.getByLabel('Start')).toHaveValue('22:30')
})

test('the weekend has its own timeline, and its first block can go earlier than 6', async ({ page }) => {
  const d = sample()
  d.templates.weekend = [{ id: 'run', start: '06:00', end: '07:00', title: 'Long Run', details: '', category: 'fitness' }]
  await open(page, d, '/#/plan')
  await page.getByRole('radio', { name: 'Weekend' }).check()
  await pull(page, 'Long Run', 'middle', -45)
  expect(await routine(page, 'Long Run', 'weekend')).toMatchObject({ start: '05:15', end: '06:15' })
  await expect(page.getByText('Long Run 5:15 to 6:15 am on weekends')).toBeVisible()
  expect(await routine(page, 'Reading')).toMatchObject({ start: '21:30' })
})

test('in a narrow window the panel above keeps its height, so the block stays under the pointer', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 900 })
  await open(page, sample(), '/#/plan')
  await row(page, 'Bunny Time').evaluate((el) => el.scrollIntoView({ block: 'center' }))
  const before = (await row(page, 'Night Care').boundingBox())!.y
  await pull(page, 'Bunny Time', 'top', 60, false)
  expect(Math.abs((await row(page, 'Night Care').boundingBox())!.y - before)).toBeLessThan(2)
  await page.mouse.up()
})

test('the balance stays in sight while you slide a block far down the page', async ({ page }) => {
  await open(page, sample(), '/#/plan')
  const note = page.locator('.follow')
  await pull(page, 'Bunny Time', 'top', 60, false)
  await expect(h1(page)).not.toBeInViewport()
  await expect(note).toBeInViewport()
  await expect(note).toContainText((await h1(page).textContent())!.replace('If you do all of it', ''))
  await expect(note).toContainText('Family & Rest')
  await page.mouse.up()
  await expect(note).toHaveCount(0)
  // Today the panel itself stays in sight
  await page.getByRole('link', { name: /Friday 18/ }).click()
  await page.evaluate(() => scrollTo(0, 0))
  const b = (await row(page, 'Evening Sitting').boundingBox())!
  await page.mouse.move(b.x + 120, b.y + 40)
  await page.mouse.down()
  await page.mouse.move(b.x + 120, b.y + 70, { steps: 3 })
  await expect(row(page, 'Evening Sitting')).toContainText('8:00 to 9:30 pm')
  await expect(h1(page)).toBeInViewport()
  await expect(note).toHaveCount(0)
  await page.mouse.up()
})
