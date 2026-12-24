import { expect, test, type Page } from '@playwright/test'
import { h1, noSideScroll, open, row, sample, saved, TODAY, unfold } from './fixtures.ts'

// Friday 5:40 pm: Cardio & Dinner 5 to 6, Bunny Time 6 to 7:30, Evening Sitting to 9, Night Care to 9:30, Reading to 10
const line = (page: Page) => page.getByRole('group', { name: 'Timeline' })
const box = async (page: Page, title: string) => (await row(page, title).boundingBox())!
async function pull(page: Page, title: string, part: 'middle' | 'top' | 'bottom', dy: number, drop = true) {
  await row(page, title).scrollIntoViewIfNeeded()
  const b = await box(page, title)
  const y = part === 'top' ? b.y + 2 : part === 'bottom' ? b.y + b.height - 2 : b.y + b.height / 2
  await page.mouse.move(b.x + 120, y)
  await page.mouse.down()
  await page.mouse.move(b.x + 120, y + dy / 2, { steps: 3 })
  await page.mouse.move(b.x + 120, y + dy, { steps: 3 })
  if (drop) await page.mouse.up()
}
const today = async (page: Page, title: string) => (await saved(page)).days[TODAY]?.blocks.find((b) => b.title === title)

test('today is a timeline: sizes match the time, and it starts at the current hour', async ({ page }) => {
  const errors = await open(page)
  const [sit, read] = [await box(page, 'Evening Sitting'), await box(page, 'Reading')]
  expect(Math.round(sit.height)).toBe(90)
  expect(Math.round(read.height)).toBe(30)
  expect(Math.round(read.y - sit.y)).toBe(120)
  await expect(line(page).getByText('5 pm', { exact: true })).toBeVisible()
  await expect(line(page).getByText('4 pm', { exact: true })).toHaveCount(0)
  await expect(line(page).getByText('5:40 pm', { exact: true })).toBeVisible() // now
  await unfold(page)
  await expect(line(page).getByText('5 am', { exact: true })).toBeVisible() // a block before 6
  await noSideScroll(page)
  expect(errors).toEqual([])
})

test('slide a block, or pull an edge: saved when you let go, with undo', async ({ page }) => {
  await open(page)
  await pull(page, 'Reading', 'middle', 60, false)
  await expect(row(page, 'Reading')).toContainText('10:30 to 11:00 pm')
  expect(await today(page, 'Reading')).toBeUndefined() // not yet
  await page.mouse.up()
  await expect(page.getByRole('dialog')).toHaveCount(0) // a slide is not a click
  expect(await today(page, 'Reading')).toMatchObject({ start: '22:30', end: '23:00' })
  await pull(page, 'Reading', 'bottom', 30)
  expect(await today(page, 'Reading')).toMatchObject({ start: '22:30', end: '23:30' })
  await pull(page, 'Reading', 'top', -15)
  expect(await today(page, 'Reading')).toMatchObject({ start: '22:15', end: '23:30' })
  await page.getByRole('button', { name: 'Undo' }).click()
  expect(await today(page, 'Reading')).toMatchObject({ start: '22:30', end: '23:30' })
  expect((await saved(page)).templates.weekday.at(-1)).toMatchObject({ title: 'Reading', start: '21:30' }) // the routine stays
  await page.getByRole('button', { name: /^Reading, / }).click()
  await expect(page.getByRole('dialog')).toBeVisible() // a click still opens it
})

test('the green panel follows while you slide; Escape puts the block back', async ({ page }) => {
  await open(page)
  const before = await h1(page).textContent()
  await pull(page, 'Bunny Time', 'top', 75, false)
  await expect(h1(page)).toHaveText(/Unbalanced by/)
  await page.keyboard.press('Escape')
  await expect(h1(page)).toHaveText(before!)
  await page.mouse.up()
  expect((await saved(page)).days[TODAY]).toBeUndefined()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('free time shows between blocks, and a click fills it', async ({ page }) => {
  const d = sample()
  Object.assign(d.templates.weekday.find((b) => b.title === 'Bunny Time')!, { end: '18:30' })
  await open(page, d)
  await line(page).getByRole('button', { name: '1h free, 6:30 to 7:30 pm' }).click()
  const dlg = page.getByRole('dialog')
  await expect(dlg.getByLabel('Start')).toHaveValue('18:30')
  await expect(dlg.getByLabel('End')).toHaveValue('19:30')
  await dlg.getByLabel('Name').fill('Walk')
  await dlg.getByRole('button', { name: 'Save' }).click()
  expect(Math.round((await box(page, 'Walk')).height)).toBe(60)
  await expect(line(page).getByRole('button', { name: /free/ })).toHaveCount(0)
  // Empty time after the last block works too
  await line(page).locator('..').evaluate((e) => e.scrollIntoView({ block: 'end' }))
  const read = await box(page, 'Reading')
  await page.mouse.click(read.x + 100, read.y + read.height + 35)
  await expect(dlg.getByLabel('Start')).toHaveValue('22:30')
})

test('an overlap moves nothing until you push the rest later', async ({ page }) => {
  await open(page)
  await pull(page, 'Evening Sitting', 'bottom', 30)
  expect(await today(page, 'Night Care')).toMatchObject({ start: '21:00' })
  await page.getByRole('button', { name: 'Push the rest later' }).click()
  expect(await today(page, 'Night Care')).toMatchObject({ start: '21:30', end: '22:00' })
  expect(await today(page, 'Reading')).toMatchObject({ start: '22:00', end: '22:30' })
  await expect(page.getByRole('button', { name: 'Push the rest later' })).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  expect(await today(page, 'Reading')).toMatchObject({ start: '21:30' })
})

test('a ticked block stays where it is until you untick it', async ({ page }) => {
  await open(page)
  await row(page, 'Reading').getByRole('button', { name: 'Reading done' }).click()
  await pull(page, 'Reading', 'middle', 60)
  expect(await today(page, 'Reading')).toMatchObject({ start: '21:30' })
  await expect(page.getByText('Untick Reading to move it')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await row(page, 'Reading').getByRole('button', { name: 'Reading done' }).click()
  await pull(page, 'Reading', 'middle', 60)
  expect(await today(page, 'Reading')).toMatchObject({ start: '22:30' })
})

test('sleep past midnight is cut short on the page, and keeps its end', async ({ page }) => {
  const d = sample()
  d.templates.weekday.push({ id: 'sleep', start: '22:30', end: '05:00', title: 'Sleep', details: '', category: 'other' })
  await open(page, d)
  await expect(row(page, 'Sleep')).toContainText('10:30 pm to 5:00 am')
  expect((await box(page, 'Sleep')).height).toBeLessThan(220)
  await pull(page, 'Sleep', 'top', 30)
  expect(await today(page, 'Sleep')).toMatchObject({ start: '23:00', end: '05:00' })
})

test('letting go beside the timeline still saves, and the next click counts', async ({ page }) => {
  await open(page)
  await pull(page, 'Reading', 'middle', 60, false)
  await expect(row(page, 'Reading')).toContainText('10:30 to 11:00 pm')
  await page.mouse.move(200, (await box(page, 'Reading')).y + 15)
  await page.mouse.up()
  expect(await today(page, 'Reading')).toMatchObject({ start: '22:30' })
  await row(page, 'Reading').getByRole('button', { name: 'Reading done' }).click()
  await expect(row(page, 'Reading').getByRole('button', { name: 'Reading done' })).toHaveAttribute('aria-pressed', 'true')
})

test('holding a block at the bottom of the window scrolls on, up to midnight', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 620 })
  await open(page)
  await row(page, 'Bunny Time').scrollIntoViewIfNeeded()
  const b = await box(page, 'Bunny Time')
  const was = await page.evaluate(() => scrollY)
  await page.mouse.move(b.x + 120, b.y + 20)
  await page.mouse.down()
  await page.mouse.move(b.x + 120, 612, { steps: 5 })
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(was + 100)
  await expect(row(page, 'Bunny Time')).toContainText('10:30 pm to 12:00 am')
  await page.mouse.up()
  expect(await today(page, 'Bunny Time')).toMatchObject({ start: '22:30', end: '23:59' })
})

test('when everything is over, the earlier line is enough', async ({ page }) => {
  await open(page, sample(), '/', `${TODAY}T22:40:00+05:30`)
  await expect(line(page)).toHaveCount(0)
  await unfold(page)
  await expect(row(page, 'Reading')).toBeVisible()
})

test('right click and control click do not pick a block up', async ({ page }) => {
  await open(page)
  const b = await box(page, 'Reading')
  await page.keyboard.down('Control')
  await page.mouse.move(b.x + 120, b.y + 15)
  await page.mouse.down()
  await page.mouse.move(b.x + 120, b.y + 75, { steps: 3 })
  await page.mouse.up()
  await page.keyboard.up('Control')
  expect(await today(page, 'Reading')).toBeUndefined()
})

test('in a narrow window the panel above keeps its height, so the block stays under the pointer', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 1100 })
  await open(page)
  await row(page, 'Bunny Time').evaluate((e) => e.scrollIntoView({ block: 'center' })) // clear of the tab bar
  const room = page.locator('.room')
  const b = await box(page, 'Bunny Time')
  const height = (await room.boundingBox())!.height
  const [x, y] = [b.x + 120, b.y + b.height - 2]
  await page.mouse.move(x, y)
  await page.mouse.down()
  const heights = new Set<number>()
  const off = new Set<number>()
  for (let dy = -5; dy >= -75; dy -= 5) {
    await page.mouse.move(x, y + dy)
    await page.waitForTimeout(40)
    heights.add((await room.boundingBox())!.height)
    const now = await box(page, 'Bunny Time')
    off.add(Math.abs(now.y + now.height - 2 - (y + dy)) <= 9 ? 0 : dy)
  }
  await expect(h1(page)).toHaveText(/Unbalanced by/)
  expect([...heights]).toEqual([height])
  expect([...off]).toEqual([0])
  await page.mouse.up()
})

test('a small slide stays small when the overlap bar is up and the page is scrolled down', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 620 })
  await open(page)
  await pull(page, 'Evening Sitting', 'bottom', 15)
  expect(await today(page, 'Evening Sitting')).toMatchObject({ end: '21:15' }) // also right at the bottom of the window
  await expect(page.getByRole('button', { name: 'Push the rest later' })).toBeVisible()
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
  const b = await box(page, 'Reading')
  await page.mouse.move(b.x + 60, b.y + 15)
  await page.mouse.down()
  await page.mouse.move(b.x + 60, b.y + 30, { steps: 3 })
  await page.waitForTimeout(100)
  await page.mouse.up()
  expect(await today(page, 'Reading')).toMatchObject({ start: '21:45' })
})

test('keys do nothing while a block is held', async ({ page }) => {
  await open(page)
  await pull(page, 'Reading', 'middle', 60, false)
  for (const key of ['Space', 'Enter', 'ArrowLeft', 'w', 'n']) await page.keyboard.press(key)
  await page.mouse.up()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(h1(page)).toBeVisible()
  expect(page.url()).not.toContain('week')
  await expect(row(page, 'Reading')).toContainText('10:30 to 11:00 pm')
  expect(await today(page, 'Reading')).toMatchObject({ start: '22:30', end: '23:00' })
  // Let go for good: scrolling does not move it
  await page.mouse.wheel(0, 200)
  await page.waitForTimeout(100)
  await expect(row(page, 'Reading')).toContainText('10:30 to 11:00 pm')
})

test('after letting go beside the timeline, Enter still opens the block', async ({ page }) => {
  await open(page)
  await pull(page, 'Reading', 'middle', 60, false)
  await page.mouse.move(200, (await box(page, 'Reading')).y + 15)
  await page.mouse.up()
  await page.getByRole('button', { name: /^Reading, / }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
})

test('a block back where it was is not a change, and very short ones stay readable', async ({ page }) => {
  const d = sample()
  const b = (id: string, start: string, end: string) => ({ id, start, end, title: id, details: '', category: 'other' })
  d.templates.weekday = [b('Tea', '18:10', '18:40'), b('Pills', '19:00', '19:05'), b('Post', '19:05', '19:10')]
  await open(page, d)
  await expect(line(page).getByText('4 pm', { exact: true })).toHaveCount(0) // no empty morning, also with nothing folded
  const t = await box(page, 'Tea')
  await page.mouse.move(t.x + 60, t.y + 15)
  await page.mouse.down()
  await page.mouse.move(t.x + 60, t.y + 75, { steps: 3 })
  await expect(row(page, 'Tea')).not.toContainText('6:10 to 6:40 pm')
  await page.mouse.move(t.x + 60, t.y + 16, { steps: 3 })
  await expect(row(page, 'Tea')).toContainText('6:10 to 6:40 pm')
  await page.mouse.up()
  expect((await saved(page)).days[TODAY]).toBeUndefined()
  const [p, q] = [await box(page, 'Pills'), await box(page, 'Post')]
  expect(Math.min(p.height, q.height)).toBeGreaterThanOrEqual(15)
  expect(p.x + p.width <= q.x + 1 || p.y + p.height <= q.y + 1).toBe(true)
})

test('on a day off a ticked block stays put too', async ({ page }) => {
  await open(page)
  await row(page, 'Reading').getByRole('button', { name: 'Reading done' }).click()
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Day off' }).or(page.getByRole('button', { name: 'Day off' })).first().click()
  await pull(page, 'Reading', 'middle', 60)
  expect(await today(page, 'Reading')).toMatchObject({ start: '21:30' })
  await expect(page.getByText('Count this day to move Reading')).toBeVisible()
})
