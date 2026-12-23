import { expect, test, type Page } from '@playwright/test'
import { h1, noSideScroll, open, row, sample, saved, TODAY } from './fixtures.ts'

const dlg = (page: Page) => page.getByRole('dialog')
const mine = (page: Page) => dlg(page).getByRole('slider', { name: 'Move the block' })
const edit = async (page: Page, title: string) => {
  await page.getByRole('button', { name: new RegExp(`^${title}, `) }).first().click()
  await expect(mine(page)).toBeInViewport()
}
/** Pull with the mouse from a part of the block; one pixel is one minute. */
async function pull(page: Page, part: 'middle' | 'top' | 'bottom', dy: number) {
  const b = (await mine(page).boundingBox())!
  const y = part === 'top' ? b.y + 1 : part === 'bottom' ? b.y + b.height - 1 : b.y + b.height / 2
  await page.mouse.move(b.x + b.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, y + dy / 2, { steps: 3 })
  await page.mouse.move(b.x + b.width / 2, y + dy, { steps: 3 })
}
const times = async (page: Page, start: string, end: string) => {
  await expect(dlg(page).getByLabel('Start')).toHaveValue(start)
  await expect(dlg(page).getByLabel('End')).toHaveValue(end)
}

test('slide the middle to move it, pull an edge to make it longer or shorter', async ({ page }) => {
  const errors = await open(page)
  await edit(page, 'Reading') // 9:30 to 10:00 pm
  await pull(page, 'middle', 62)
  await expect(dlg(page).getByText('10:30 to 11:00 pm')).toBeVisible() // while still holding it
  await page.mouse.up()
  await times(page, '22:30', '23:00')
  await pull(page, 'bottom', 30)
  await page.mouse.up()
  await times(page, '22:30', '23:30')
  await pull(page, 'top', -31)
  await page.mouse.up()
  await times(page, '22:00', '23:30')
  await dlg(page).getByRole('button', { name: 'Save' }).click()
  expect((await saved(page)).days[TODAY].blocks.find((b) => b.title === 'Reading')).toMatchObject({ start: '22:00', end: '23:30' })
  expect(errors).toEqual([])
})

test('typing a time and one-tap lengths move the block on the timeline too', async ({ page }) => {
  await open(page)
  await edit(page, 'Reading')
  await dlg(page).getByLabel('Start').fill('06:10')
  await expect(mine(page)).toHaveAttribute('aria-valuetext', '6:10 to 6:40 am')
  await expect(mine(page)).toBeInViewport({ ratio: 1 })
  await dlg(page).getByRole('button', { name: '2h', exact: true }).click()
  await expect(mine(page)).toHaveAttribute('aria-valuetext', '6:10 to 8:10 am')
  await mine(page).focus()
  await page.keyboard.press('ArrowDown')
  await times(page, '06:30', '08:30')
  await page.keyboard.press('Shift+ArrowUp')
  await times(page, '06:30', '08:15')
})

test('held past the edge, the timeline scrolls on; inside it, it stays', async ({ page }) => {
  await open(page)
  await edit(page, 'Reading')
  const box = (await dlg(page).locator('.slider').boundingBox())!
  const b = (await mine(page).boundingBox())!
  await page.mouse.move(b.x + 60, b.y + b.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + 60, box.y + 20, { steps: 4 })
  await page.waitForTimeout(500)
  const rest = await mine(page).getAttribute('aria-valuenow')
  await page.waitForTimeout(300)
  expect(await mine(page).getAttribute('aria-valuenow')).toBe(rest)
  await page.mouse.move(b.x + 60, box.y - 40, { steps: 4 })
  await expect.poll(async () => Number(await mine(page).getAttribute('aria-valuenow')), { timeout: 8000 }).toBeLessThan(12 * 60)
  await page.mouse.up()
  const at = await mine(page).getAttribute('aria-valuenow')
  await page.waitForTimeout(300)
  expect(await mine(page).getAttribute('aria-valuenow')).toBe(at) // let go is let go
})

test('the balance follows while you slide, before anything is saved', async ({ page }) => {
  const d = sample()
  await open(page, d)
  const before = await h1(page).textContent()
  await edit(page, 'Bunny Time')
  await expect(dlg(page).getByText('Day stays balanced')).toBeVisible()
  await pull(page, 'bottom', -200)
  await expect(dlg(page).getByText(/^Unbalanced by \d+%, Family & Rest .+ under$/)).toBeVisible()
  await page.mouse.up()
  await dlg(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(h1(page)).toHaveText(before!)
  expect((await saved(page)).days[TODAY]).toBeUndefined()
})

test('running into the next block moves nothing until you push the rest later', async ({ page }) => {
  await open(page)
  await edit(page, 'Evening Sitting') // 7:30 to 9:00 pm, then Night Care, then Reading
  await pull(page, 'bottom', 30)
  await page.mouse.up()
  await expect(dlg(page).getByText('Overlaps Night Care')).toBeVisible()
  await dlg(page).getByRole('button', { name: 'Push the rest later' }).click()
  await expect(dlg(page).getByText('Overlaps Night Care')).toHaveCount(0)
  await expect(dlg(page).getByText('Night Care moves to 9:30 pm, 1 more')).toBeVisible()
  await pull(page, 'bottom', 15) // it keeps following
  await page.mouse.up()
  await expect(dlg(page).getByText('Night Care moves to 9:45 pm, 1 more')).toBeVisible()
  await dlg(page).getByRole('button', { name: 'Save' }).click()
  const blocks = (await saved(page)).days[TODAY].blocks
  expect(blocks.find((b) => b.title === 'Evening Sitting')!.end).toBe('21:45')
  expect(blocks.find((b) => b.title === 'Night Care')).toMatchObject({ start: '21:45', end: '22:15' })
  expect(blocks.find((b) => b.title === 'Reading')).toMatchObject({ start: '22:15', end: '22:45' })
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row(page, 'Reading')).toContainText('9:30 to 10:00 pm')
})

test('a new block drops into the gap you tap', async ({ page }) => {
  const d = sample()
  d.templates.weekday = d.templates.weekday.filter((b) => b.title !== 'Evening Sitting')
  await open(page, d)
  await page.getByRole('button', { name: 'Add a block' }).click()
  await dlg(page).getByLabel('Name').fill('Call home')
  const line = dlg(page).locator('.slider')
  await expect(mine(page)).toBeInViewport()
  const top = (await line.boundingBox())!.y
  const y = 20 * 60 + 40 - (await line.evaluate((el) => el.scrollTop)) // 8:40 pm
  await page.mouse.click((await line.boundingBox())!.x + 150, top + y)
  await times(page, '20:30', '21:00') // no longer than the gap
  await dlg(page).getByRole('button', { name: 'Save' }).click()
  await expect(row(page, 'Call home')).toContainText('8:30 to 9:00 pm')
})

test('the routine is arranged the same way', async ({ page }) => {
  await open(page, sample(), '/#/plan')
  await edit(page, 'Evening Sitting')
  await pull(page, 'bottom', 30)
  await page.mouse.up()
  await dlg(page).getByRole('button', { name: 'Push the rest later' }).click()
  await expect(dlg(page).getByText(/^(Day|Makes|Unbalanced)/)).toBeVisible()
  await dlg(page).getByRole('button', { name: 'Save' }).click()
  const t = (await saved(page)).templates.weekday
  expect(t.map((b) => b.start)).toEqual([...t.map((b) => b.start)].sort())
  expect(t.find((b) => b.title === 'Reading')).toMatchObject({ start: '22:00', end: '22:30' })
  expect(t.filter((b) => b.title === 'Reading')).toHaveLength(1)
})

test('sleep runs into the next morning on the timeline', async ({ page }) => {
  const d = sample()
  d.templates.weekday.push({ id: 'sleep', start: '22:30', end: '05:00', title: 'Sleep', details: '', category: 'other' })
  await open(page, d)
  await edit(page, 'Sleep')
  await pull(page, 'top', 30)
  await page.mouse.up()
  await times(page, '23:00', '05:00')
  await expect(dlg(page).getByText('Ends next morning')).toBeVisible()
})

test('fits a small window without scrolling sideways, with Save in reach', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await open(page)
  await edit(page, 'Reading')
  await noSideScroll(page)
  expect(await dlg(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0)
  await expect(dlg(page).getByRole('button', { name: 'Save' })).toBeInViewport({ ratio: 1 })
})

test('pressing a block without moving it changes nothing', async ({ page }) => {
  const d = sample()
  Object.assign(d.templates.weekday.find((b) => b.title === 'Reading')!, { start: '21:35', end: '22:10' })
  await open(page, d)
  await edit(page, 'Reading')
  await mine(page).click()
  await dlg(page).locator('.edge.down').click()
  await times(page, '21:35', '22:10')
})

test('no room left before midnight is said, and what is ticked stays put', async ({ page }) => {
  const d = sample()
  d.templates.weekday.push({ id: 'late', start: '22:15', end: '23:45', title: 'Film', details: '', category: 'family' })
  await open(page, d)
  await edit(page, 'Reading')
  await dlg(page).getByLabel('End').fill('22:45')
  await expect(dlg(page).getByText('Overlaps Film, no room to push it later')).toBeVisible()
  await expect(dlg(page).getByRole('button', { name: 'Push the rest later' })).toHaveCount(0)
  await dlg(page).getByLabel('End').fill('22:30')
  await dlg(page).getByRole('button', { name: 'Push the rest later' }).click()
  await expect(dlg(page).getByText('Film moves to 10:30 pm')).toBeVisible()
  await dlg(page).getByRole('button', { name: 'Push the rest later' }).click() // and back
  await expect(dlg(page).getByText('Overlaps Film')).toBeVisible()
})

test('sliding into the next block pushes it along, and the text says what moves', async ({ page }) => {
  await open(page)
  await edit(page, 'Bunny Time') // 6:00 to 7:30 pm, then Evening Sitting
  await dlg(page).getByLabel('Start').fill('18:15')
  await dlg(page).getByRole('button', { name: 'Push the rest later' }).click()
  await dlg(page).getByLabel('Start').fill('19:45')
  await expect(dlg(page).getByText('Evening Sitting moves to 9:15 pm, 2 more')).toBeVisible()
  // Into the block before it: that one stays, and what does move is still said
  await dlg(page).getByLabel('Start').fill('17:30')
  await dlg(page).getByLabel('End').fill('19:45')
  await expect(dlg(page).getByText('Overlaps Cardio & Dinner. Evening Sitting moves to 7:45 pm, 2 more')).toBeVisible()
})

test('a block longer than the timeline stays put after you pull its end', async ({ page }) => {
  await open(page, sample(), '/#/plan')
  await edit(page, 'Office') // 11:00 am to 5:00 pm
  const line = dlg(page).locator('.slider')
  await line.evaluate((el) => (el.scrollTop = 17 * 60 - 200))
  await pull(page, 'bottom', 30)
  await page.mouse.up()
  await times(page, '11:00', '17:30')
  await page.waitForTimeout(150)
  expect(await line.evaluate((el) => el.scrollTop)).toBe(17 * 60 - 200)
})

test('moved past midnight and back by typing, the length stays', async ({ page }) => {
  await open(page)
  await edit(page, 'Reading')
  await dlg(page).getByRole('button', { name: '1h', exact: true }).click()
  await pull(page, 'middle', 120)
  await page.mouse.up()
  await times(page, '23:30', '00:30')
  await dlg(page).getByLabel('Start').fill('20:00')
  await times(page, '20:00', '21:00')
})

test('a tap on the handle of a new block does not move it', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Add a block' }).click()
  await expect(mine(page)).toBeInViewport()
  const b = (await mine(page).boundingBox())!
  await page.mouse.click(b.x + b.width / 2, b.y + b.height + 3)
  await times(page, '22:00', '23:00')
})
