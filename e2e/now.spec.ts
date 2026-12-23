import { expect, test } from '@playwright/test'
import { TODAY, closed, day, h1, nowCard, open, row, sample, saved, unfold } from './fixtures.ts'

const at = (time: string, date = TODAY) => `${date}T${time}:00+05:30`

test('the current block, with one tap for done, and what comes next', async ({ page }) => {
  const errors = await open(page)
  await expect(nowCard(page)).toContainText('Now, 20m left')
  await expect(nowCard(page).getByRole('heading')).toHaveText('Cardio & Dinner')
  await expect(nowCard(page)).toContainText('Next is Bunny Time at 6:00 pm')
  await expect(page).toHaveTitle('Cardio & Dinner, 20m left')
  await nowCard(page).getByRole('button', { name: 'Done', exact: true }).click()
  await expect(nowCard(page)).toContainText('Next, in 20m')
  await expect(nowCard(page).getByRole('heading')).toHaveText('Bunny Time')
  await expect(page.getByRole('button', { name: 'Cardio & Dinner done' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(nowCard(page).getByRole('heading')).toHaveText('Cardio & Dinner')
  expect(errors).toEqual([])
})

test('running late: the rest of the day moves in two taps, with undo', async ({ page }) => {
  await open(page)
  await nowCard(page).getByRole('button', { name: 'Running late' }).click()
  await expect(page.getByRole('menuitem')).toHaveText(['Start it now', '15m more', '30m more', '1h more'])
  await page.getByRole('menuitem', { name: '30m more' }).click()
  await expect(nowCard(page)).toContainText('Now, 50m left')
  await expect(row(page, 'Bunny Time')).toContainText('6:30 to 8:00 pm')
  await expect(page.getByRole('status')).toContainText('The rest of today moved')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row(page, 'Bunny Time')).toContainText('6:00 to 7:30 pm')
})

test('late in the evening it offers only what still fits before midnight', async ({ page }) => {
  const d = sample()
  d.settings.reminders = { morning: '10:00', evening: '21:55' }
  d.templates.weekday = [
    { id: 'a', start: '21:00', end: '22:00', title: 'Reading', details: '', category: 'deep' },
    { id: 'b', start: '22:00', end: '23:15', title: 'Film', details: '', category: 'family' },
  ]
  await open(page, d, '/', at('21:02'))
  await nowCard(page).getByRole('button', { name: 'Running late' }).click()
  await expect(page.getByRole('menuitem')).toHaveText(['15m more', '30m more'])
})

test('earlier blocks fold into one line; one tap ticks them', async ({ page }) => {
  await open(page)
  await expect(page.getByText('8 earlier, 8 not ticked')).toBeVisible()
  await expect(row(page, 'Office')).toHaveCount(0)
  await unfold(page)
  await row(page, 'Gym').getByRole('button', { name: /^Gym, / }).click()
  await page.getByRole('dialog').getByRole('radio', { name: 'Missed' }).check()
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(row(page, 'Gym')).toBeVisible() // stays put while you tick
  await expect(page.getByText('8 earlier, 7 not ticked')).toBeVisible()
  await page.getByRole('button', { name: 'All done' }).click()
  await expect(page.getByRole('status')).toContainText('7 blocks done')
  await expect(page.getByRole('button', { name: 'All done' })).toHaveCount(0)
  await expect(row(page, 'Gym')).toContainText('Missed')
  expect(Object.keys((await saved(page)).days[TODAY].statuses)).toHaveLength(8)
  await page.getByRole('button', { name: 'Hide', exact: true }).click()
  await expect(row(page, 'Gym')).toHaveCount(0)
})

test('coming back to the page folds what is over by then', async ({ page }) => {
  await page.clock.install({ time: new Date(at('17:40')) })
  await open(page, sample(), '/', null)
  await expect(row(page, 'Cardio & Dinner')).toBeVisible()
  await page.clock.runFor(30 * 60_000)
  await expect(nowCard(page).getByRole('heading')).toHaveText('Bunny Time')
  await expect(row(page, 'Cardio & Dinner')).toBeVisible() // not while you are looking
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect(row(page, 'Cardio & Dinner')).toHaveCount(0)
  await expect(page.getByText('9 earlier, 9 not ticked')).toBeVisible()
})

test('in the evening closing the day comes first; afterwards it shows tomorrow', async ({ page }) => {
  await open(page, sample(), '/', at('21:35'))
  await expect(nowCard(page).getByRole('heading')).toHaveText('How did today go?')
  await page.getByRole('button', { name: 'Close the day' }).click() // only one of them
  await page.getByRole('dialog').getByRole('button', { name: 'Save the day' }).click()
  await expect(nowCard(page)).toContainText('Day closed. Tomorrow starts with')
  await expect(nowCard(page).getByRole('heading')).toContainText(/ at \d+:\d\d am$/)
  await nowCard(page).getByRole('link', { name: 'See tomorrow' }).click()
  await expect(page.getByRole('heading', { name: 'Tomorrow' })).toBeVisible()
  await expect(nowCard(page)).toHaveCount(0)
})

test('the score speaks plainly while the day is open', async ({ page }) => {
  await open(page)
  await expect(page.getByRole('button', { name: 'Nothing ticked yet' })).toBeVisible()
  await nowCard(page).getByRole('button', { name: 'Done', exact: true }).click()
  await expect(page.getByRole('button', { name: /^\d+ of 70 to a productive day$/ })).toBeVisible()
})

test('a holiday on a weekday uses the weekend routine, and back', async ({ page }) => {
  await open(page, sample(), `/#/day/${day(3)}`) // Monday
  const menu = async (item: string) => {
    await page.getByRole('button', { name: 'More', exact: true }).click()
    await page.getByRole('menuitem', { name: item }).click()
  }
  await menu('Use the weekend routine')
  await expect(row(page, 'Slow Morning')).toBeVisible()
  await expect(row(page, 'Office')).toHaveCount(0)
  await menu('Use the weekday routine')
  await expect(row(page, 'Office')).toBeVisible()
})

test('an empty day offers the ways to fill it', async ({ page }) => {
  const d = sample()
  d.templates.weekend = []
  await open(page, d, `/#/day/${day(1)}`)
  await page.getByRole('button', { name: 'Use my weekday routine' }).click()
  await expect(row(page, 'Gym')).toBeVisible()
  expect((await saved(page)).templates.weekend).toEqual([]) // this day only
  await page.getByRole('button', { name: 'Undo' }).click()
  await page.getByRole('link', { name: 'Set up a weekend routine' }).click()
  await expect(page.getByRole('radio', { name: 'Weekend' })).toBeChecked()
  await expect(page.getByRole('button', { name: 'Start from the weekday routine' })).toBeVisible()
})

test('the block form keeps the length, offers lengths, and warns about overlaps', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: /^Reading, / }).click()
  const dlg = page.getByRole('dialog')
  await dlg.getByLabel('Start').fill('22:15')
  await expect(dlg.getByLabel('End')).toHaveValue('22:45')
  await dlg.getByRole('button', { name: '1h', exact: true }).click()
  await expect(dlg.getByLabel('End')).toHaveValue('23:15')
  await dlg.getByLabel('Start').fill('20:30')
  await expect(dlg.getByText('8:30 to 9:30 pm')).toBeVisible()
  await expect(dlg.getByText('Overlaps Evening Sitting')).toBeVisible()
  await dlg.getByRole('button', { name: 'Cancel' }).click()
  // A new block starts in the first free time
  await page.getByRole('button', { name: 'Add a block' }).click()
  await expect(dlg.getByLabel('Start')).toHaveValue('22:00')
})

test('sleep keeps its end when it starts later', async ({ page }) => {
  const d = sample()
  d.templates.weekday.push({ id: 'sleep', start: '22:30', end: '05:00', title: 'Sleep', details: '', category: 'other' })
  await open(page, d)
  await page.getByRole('button', { name: /^Sleep, / }).click()
  await page.getByRole('dialog').getByLabel('Start').fill('23:00')
  await expect(page.getByRole('dialog').getByLabel('End')).toHaveValue('05:00')
})

test('habits for any day this week sit apart, so the count is right', async ({ page }) => {
  await open(page)
  const any = page.getByRole('group', { name: 'Any day this week' })
  await expect(any.getByRole('button')).toHaveText([/Besan Scrub/, /Oiling/])
  const n = await page.getByRole('group', { name: 'Today’s habits' }).getByRole('button').count()
  await expect(page.getByText(`0 of ${n}`, { exact: true })).toBeVisible()
})

test('a tap on a habit reminder ticks it, once, with undo', async ({ page }) => {
  await open(page, sample(), `/?did=meds&on=${TODAY}`)
  await expect(page.getByRole('status')).toContainText('Meds done')
  expect((await saved(page)).days[TODAY].habits.meds).toBe(true)
  expect(page.url()).not.toContain('did=')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button', { name: 'Meds', exact: true })).toHaveAttribute('aria-pressed', 'false')
})

test('tapped after midnight it still counts for its own day; twice changes nothing', async ({ page }) => {
  const d = sample()
  closed(d, TODAY)
  await open(page, d, `/?did=meds&on=${TODAY}`, at('00:10', day(1)))
  await expect(page.getByRole('status')).toContainText('Meds is already ticked')
  expect((await saved(page)).days[TODAY].habits.meds).toBe(true)
  await page.goto(`/?did=nothere&on=${TODAY}`)
  await expect(h1(page)).toBeVisible()
  await page.goto('/?did=meds&on=soon')
  await expect(h1(page)).toBeVisible()
})

test('opened after midnight, those habits still count for the day before', async ({ page }) => {
  await open(page, sample(), `/?habits=${TODAY}`, at('00:10', day(1)))
  const list = page.getByRole('group', { name: 'Habits' })
  await expect(list).toBeInViewport({ ratio: 1 })
  await list.getByRole('button', { name: 'Meds', exact: true }).click()
  expect((await saved(page)).days[TODAY].habits.meds).toBe(true)
  await page.goto('/?habits=soon')
  await expect(h1(page)).toBeVisible()
})

test('? lists the keys', async ({ page }) => {
  await open(page)
  await page.getByRole('link', { name: 'Plan', exact: true }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByText('Press ? on any screen')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toContainText('Add a block')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('a new version loads itself when you look away, never under an open window', async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem('loads', String(Number(sessionStorage.getItem('loads') ?? 0) + 1))
    const sw = Object.assign(new EventTarget(), { controller: {}, getRegistration: async () => undefined, ready: new Promise(() => {}), register: async () => ({}) })
    Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true })
  })
  await open(page)
  const loads = () => page.evaluate(() => sessionStorage.getItem('loads'))
  const look = (state: string) =>
    page
      .evaluate((s) => {
        Object.defineProperty(document, 'visibilityState', { value: s, configurable: true })
        document.dispatchEvent(new Event('visibilitychange'))
      }, state)
      .catch(() => {}) // the page may be loading the new version already
  await page.getByRole('button', { name: 'Add a block' }).click()
  await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')))
  await look('hidden')
  expect(await loads()).toBe('1')
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click()
  await look('visible')
  await expect.poll(() => loads().catch(() => '')).toBe('2')
})

test('a block moved to later, or a new day after midnight, never hides under earlier', async ({ page }) => {
  await open(page)
  await unfold(page)
  await page.getByRole('button', { name: /^Gym, / }).click()
  await page.getByRole('dialog').getByLabel('Start').fill('22:00')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await page.getByRole('button', { name: 'Hide', exact: true }).click()
  await expect(row(page, 'Gym')).toBeVisible()
  await expect(page.getByText('7 earlier, 7 not ticked')).toBeVisible()
})

test('tomorrow left open past midnight shows the new day', async ({ page }) => {
  await page.clock.install({ time: new Date(at('23:58')) })
  await open(page, sample(), `/#/day/${day(1)}`, null)
  await expect(row(page, 'Slow Morning')).toBeVisible()
  await page.clock.runFor(5 * 60_000)
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible()
  await expect(row(page, 'Slow Morning')).toBeVisible()
})

test('by keyboard: focus stays in place after Done and All done, and Space never takes a tick back', async ({ page }) => {
  await open(page)
  await nowCard(page).getByRole('button', { name: 'Done', exact: true }).press('Enter')
  await expect(nowCard(page)).toBeFocused()
  await page.keyboard.press('Space')
  await expect(page.getByRole('button', { name: 'Cardio & Dinner done' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'All done' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Show', exact: true })).toBeFocused()
})

test('a day off tomorrow is what the card says after closing', async ({ page }) => {
  const d = sample()
  closed(d, TODAY)
  d.days[day(1)] = { date: day(1), blocks: [], statuses: {}, habits: {}, updatedAt: 1, off: 'off' }
  await open(page, d, '/', at('21:35'))
  await expect(nowCard(page).getByRole('heading')).toHaveText('Tomorrow is a day off')
})
