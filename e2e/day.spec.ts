import { expect, test } from '@playwright/test'
import { TODAY, day, h1, noSideScroll, open, row, sample, saved } from './fixtures.ts'

test('today says where it is heading, and ticking a block counts', async ({ page }) => {
  const errors = await open(page)
  await expect(h1(page)).toHaveText('Heading forBalanced, 80%')
  await expect(page.getByText('Body & Mind 1h 15m over, Family & Rest 30m under')).toBeVisible()
  await expect(page.getByText('0 of 100, productive at 70')).toBeVisible()
  const tick = page.getByRole('button', { name: 'Gym done' })
  await tick.click()
  await expect(tick).toHaveAttribute('aria-pressed', 'true')
  await tick.click()
  await expect(tick).toHaveAttribute('aria-pressed', 'false')
  await tick.click()
  await page.getByRole('button', { name: 'Meds', exact: true }).click()
  expect((await saved(page)).days[TODAY].habits.meds).toBe(true)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Meds', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await noSideScroll(page)
  expect(errors).toEqual([])
})

test('earlier marked blocks fold away; the current one says how long is left', async ({ page }) => {
  await open(page)
  await expect(row(page, 'Cardio & Dinner')).toContainText('Now, 20m left')
  for (const t of ['Morning Reset', 'Yoga & Mind']) await page.getByRole('button', { name: `${t} done` }).click()
  await expect(row(page, 'Yoga & Mind')).toBeVisible() // stays put while you tick
  await page.reload()
  const fold = page.getByRole('button', { name: '2 earlier blocks marked. Show' })
  await fold.click()
  await expect(row(page, 'Yoga & Mind')).toBeVisible()
})

test('a block can be part done, missed, moved, and deleted', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: /^Bunny Time/ }).first().click()
  const dlg = page.getByRole('dialog')
  await dlg.getByRole('radio', { name: 'Done' }).check()
  await dlg.getByRole('button', { name: 'Less time' }).click()
  await dlg.getByRole('button', { name: 'Less time' }).click()
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, 'Bunny Time')).toContainText('1h of 1h 30m')
  await expect(h1(page)).toHaveText('Heading forUnbalanced by 27%')

  await page.getByRole('button', { name: /^Bunny Time/ }).first().click()
  await dlg.getByRole('radio', { name: 'Missed' }).check()
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(h1(page)).toHaveText('Heading forUnbalanced by 45%')

  await page.getByRole('button', { name: /^Reading/ }).first().click()
  await dlg.getByLabel('Name').fill('Course')
  await dlg.getByLabel('Start').fill('22:00')
  await dlg.getByLabel('End').fill('22:45')
  await dlg.getByLabel('Area').selectOption({ label: 'Family & Rest' })
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, 'Course')).toContainText('45m')
  const d = await saved(page)
  expect(d.templates.weekday.at(-1)!.title).toBe('Reading') // the routine stays as it was
  expect(d.days[TODAY].blocks.at(-1)).toMatchObject({ title: 'Course', category: 'family' })

  await page.getByRole('button', { name: /^Course/ }).first().click()
  await dlg.getByRole('button', { name: 'Delete' }).click()
  await expect(row(page, 'Course')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row(page, 'Course')).toBeVisible()
})

test('add a block', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Add a block' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Name').fill('Call home')
  await dlg.getByLabel('Area').selectOption({ label: 'Everything else' })
  await dlg.getByLabel('Start').fill('22:15')
  await dlg.getByLabel('End').fill('22:30')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(row(page, 'Call home')).toContainText('15m')
  expect((await saved(page)).days[TODAY].blocks.at(-1)!.category).toBe('other')
})

test('rebalance moves time in one click, with undo', async ({ page }) => {
  await open(page)
  await expect(page.getByText('Move 30m from Evening Sitting to Family & Rest?')).toBeVisible()
  await page.getByRole('button', { name: 'Rebalance' }).click()
  await expect(row(page, 'Bunny Time')).toContainText('2h')
  await expect(page.getByText('Move 30m')).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row(page, 'Bunny Time')).toContainText('1h 30m')
})

test('day off, back to routine, and changing the verdict', async ({ page }) => {
  await open(page)
  const menu = async (item: string) => {
    await page.getByRole('button', { name: 'More' }).click()
    await page.getByRole('menuitem', { name: item }).click()
  }
  await menu('Day off')
  await expect(h1(page)).toHaveText('Day off')
  await page.getByRole('button', { name: 'Count this day' }).click()
  await expect(h1(page)).toContainText('Balanced')
  await page.getByRole('button', { name: 'Gym done' }).click()
  await menu('Back to routine')
  await expect(page.getByRole('button', { name: 'Gym done' })).toHaveAttribute('aria-pressed', 'false')

  await page.getByRole('link', { name: /Wednesday 16/ }).click()
  await page.getByRole('button', { name: /Not productive, \d+ of 100/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Productive', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Productive, your call' })).toBeVisible()
  await expect(page.getByRole('link', { name: /Wednesday 16 December, productive/ })).toBeVisible()
})

test('the week is the navigation: clicks, keys, and the back button', async ({ page }) => {
  await open(page)
  await expect(page.getByRole('link', { name: /Friday 18/ })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('link', { name: /Tuesday 15/ }).click()
  await expect(h1(page)).toHaveText('Unbalanced by 45%')
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('heading', { name: 'Monday 14 December' })).toBeVisible()
  await page.keyboard.press('ArrowLeft') // into last week
  await expect(page.getByRole('link', { name: /Sunday 13/ })).toHaveAttribute('aria-current', 'page')
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Monday 14 December' })).toBeVisible()
  await page.keyboard.press('t')
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Cardio & Dinner done' })).toHaveAttribute('aria-pressed', 'true')
  expect(Object.values((await saved(page)).days[TODAY].statuses)).toEqual(['completed']) // the current block
  await page.keyboard.press('n')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('w')
  await expect(page.getByRole('link', { name: 'Week', exact: true })).toHaveAttribute('aria-current', 'page')
  await page.keyboard.press('p')
  await expect(page.getByRole('link', { name: 'Plan', exact: true })).toHaveAttribute('aria-current', 'page')
})

test('an empty weekend reads as empty, not as unbalanced', async ({ page }) => {
  const d = sample()
  d.templates.weekend = []
  await open(page, d, `/#/day/${day(1)}`)
  await expect(h1(page)).toHaveText('Nothing planned yet')
  await expect(page.getByText(/Unbalanced/)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Copy a day' }).first()).toBeVisible()
})

test('a first visit works with nothing saved', async ({ page }) => {
  const errors = await open(page, null)
  await expect(h1(page)).toContainText('Heading for')
  await expect(page.getByText('is not closed')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('a form left open past midnight keeps its text and saves to the day it was opened on', async ({ page }) => {
  await page.clock.install({ time: new Date(`${TODAY}T23:58:30+05:30`) })
  await open(page, sample(), '/', null)
  await page.getByRole('button', { name: 'Add a block' }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Name').fill('Late call')
  await page.clock.runFor(180_000) // now 00:01 on Saturday
  await expect(dlg.getByLabel('Name')).toHaveValue('Late call')
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect.poll(async () => (await saved(page)).days[TODAY]?.blocks.some((b) => b.title === 'Late call')).toBe(true)
  expect((await saved(page)).days[day(1)]).toBeUndefined()
  await expect(page.getByText('Yesterday is still open')).toBeVisible() // then moves on to the new day
})

test('closing a window puts the keyboard back where it was', async ({ page }) => {
  await open(page)
  const add = page.getByRole('button', { name: 'Add a block' })
  await add.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog').getByLabel('Name')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(add).toBeFocused()

  const more = page.getByRole('button', { name: 'More', exact: true })
  await more.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem').first()).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(more).toBeFocused()

  // When the button is gone afterwards, you land on the page, not back at the top of the browser
  await page.getByRole('button', { name: /^Reading, / }).focus()
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
})
