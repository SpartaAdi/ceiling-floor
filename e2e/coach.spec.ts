import { expect, test, type Page } from '@playwright/test'
import { addDays } from '../supabase/functions/_shared/rules.ts'
import { setSleep } from '../src/lib/dayLogic.ts'
import { blockId, closed, day, fifteen, open, sample, saved, TODAY } from './fixtures.ts'

const sleep = (page: Page) => page.getByRole('region', { name: 'Last night' })
const tip = (page: Page) => page.getByRole('region', { name: 'Tip for today' })
const feedback = (page: Page) => page.getByRole('region', { name: 'Your feedback' }).getByRole('textbox')
const review = (page: Page) => page.getByRole('dialog', { name: 'Routine review' })
test('last night is one tap in the morning, filled in with the usual times', async ({ page }) => {
  const d = sample()
  for (const n of [-3, -2, -1]) setSleep(d, day(n), { bed: '23:15', wake: '06:20' })
  const errors = await open(page, d, '/', `${TODAY}T08:00:00+05:30`)
  await expect(sleep(page).getByLabel('Slept at')).toHaveValue('23:15')
  await expect(sleep(page).getByLabel('Woke at')).toHaveValue('06:20')
  await sleep(page).getByLabel('Woke at').fill('05:15')
  await sleep(page).getByRole('button', { name: 'Save' }).click()
  await expect(sleep(page)).toBeHidden()
  await expect(page.getByText('Slept 6h', { exact: true })).toBeVisible()
  expect((await saved(page)).days[TODAY].sleep).toEqual({ bed: '23:15', wake: '05:15' })
  // A short night changes the tip at once
  await expect(tip(page)).toContainText('You slept 6h.')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(sleep(page)).toBeVisible()
  await sleep(page).getByRole('button', { name: 'Save' }).click()
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('menuitem', { name: 'Change last night' }).click()
  await expect(sleep(page).getByLabel('Slept at')).toHaveValue('23:15')
  expect(errors).toEqual([])
})

test('a missed block takes a reason, the day takes a note, and tomorrow’s tip uses it', async ({ page }) => {
  await open(page, sample(), '/?close=today')
  const dlg = page.getByRole('dialog', { name: 'Close the day' })
  await expect(dlg.getByLabel('Why Gym')).toBeHidden() // only for what you missed
  await dlg.getByRole('button', { name: 'Gym', exact: true }).click()
  await dlg.getByLabel('Why Gym').selectOption('Too tired')
  // Always in view, below the list, and it asks about what you just changed
  await expect(dlg.getByLabel('Your feedback')).toBeInViewport({ ratio: 1 })
  await expect(dlg.getByText('Why did Gym not happen?')).toBeVisible()
  await dlg.getByRole('button', { name: 'More Office' }).click()
  await dlg.getByRole('button', { name: 'More Office' }).click()
  await expect(dlg.getByText('What made Office run 30m over? Why did Gym not happen?')).toBeVisible()
  await dlg.getByLabel('Your feedback').fill('Late call the night before')
  await expect(dlg.getByLabel('Your feedback')).toHaveJSProperty('tagName', 'TEXTAREA') // room for the whole story
  await dlg.getByRole('button', { name: 'Save the day' }).click()
  const d = await saved(page)
  expect(d.days[TODAY]).toMatchObject({ note: 'Late call the night before', why: { [blockId(d, TODAY, 'Gym')]: 'tired' }, minutes: { [blockId(d, TODAY, 'Office')]: 390 } })
  await expect(feedback(page)).toHaveValue('Late call the night before')
  // Opened again, it is still there to change
  await page.getByRole('button', { name: 'Change it' }).click()
  await expect(dlg.getByLabel('Why Gym')).toHaveValue('tired')
  await dlg.getByRole('button', { name: 'Cancel' }).click()

  await page.clock.setFixedTime(new Date(`${addDays(TODAY, 3)}T07:00:00+05:30`))
  await page.reload()
  await expect(tip(page)).toBeVisible()
})

test('the reason it can see is filled in, and there is one for every kind of day', async ({ page }) => {
  const d = sample()
  setSleep(d, TODAY, { bed: '01:30', wake: '09:00' })
  await open(page, d, '/?close=today')
  const dlg = page.getByRole('dialog', { name: 'Close the day' })
  await dlg.getByRole('button', { name: 'Gym', exact: true }).click()
  await expect(dlg.getByLabel('Why Gym')).toHaveValue('woke') // over at 8:30, awake from 9
  await expect(dlg.getByLabel('Why Gym').getByRole('option')).toHaveText(['Why?', 'Woke up late', 'Earlier block ran over', 'Busy elsewhere', 'Something urgent', 'Too tired', 'Distracted', 'Wrong time', 'Forgot'])
  await dlg.getByRole('button', { name: 'Bunny Time', exact: true }).click()
  await expect(dlg.getByLabel('Why Bunny Time')).toHaveValue('')
  await dlg.getByLabel('Why Bunny Time').selectOption('Busy elsewhere')
  await dlg.getByRole('button', { name: 'Save the day' }).click()
  const after = await saved(page)
  expect(after.days[TODAY].why).toEqual({ [blockId(after, TODAY, 'Gym')]: 'woke', [blockId(after, TODAY, 'Bunny Time')]: 'busy' })
})

test('feedback has its own box on the day: kept when you leave it, and there when you close the day', async ({ page }) => {
  const errors = await open(page)
  await expect(feedback(page)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeHidden() // nothing written yet
  await feedback(page).fill('Office call ran over, no energy left')
  await page.getByRole('heading', { level: 1 }).click()
  await expect.poll(async () => (await saved(page)).days[TODAY]?.note).toBe('Office call ran over, no energy left')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Feedback saved')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeHidden()
  await page.reload()
  await expect(feedback(page)).toHaveValue('Office call ran over, no energy left')
  await page.goto('/?close=today')
  await expect(page.getByRole('dialog', { name: 'Close the day' }).getByLabel('Your feedback')).toHaveValue('Office call ran over, no energy left')
  // Another day of the strip, straight from the box: nothing is lost. A future day has nothing to tell yet
  await page.getByRole('button', { name: 'Cancel' }).click()
  await feedback(page).fill('Office call ran over')
  await page.evaluate((k) => (location.hash = `#/day/${k}`), day(1))
  await expect(feedback(page)).toBeHidden()
  expect((await saved(page)).days[TODAY].note).toBe('Office call ran over')
  expect(errors).toEqual([])
})

test('a day that does not count can still tell why', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Day off' }).click()
  await feedback(page).fill('Travelled all day')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  expect((await saved(page)).days[TODAY]).toMatchObject({ off: 'off', note: 'Travelled all day' })
})

test('one tip a day, from what went wrong yesterday; it can be switched off', async ({ page }) => {
  const d = sample()
  closed(d, day(-1), ['Gym'])
  d.days[day(-1)].why = { [blockId(d, day(-1), 'Gym')]: 'late' }
  await open(page, d)
  await expect(tip(page)).toContainText('You ran late for Gym yesterday. Today stop Gym Prep at 6:20 am, ten minutes early.')
  await page.goto('/#/plan')
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('switch', { name: 'A tip every day' }).click()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await page.goto('/#/')
  await expect(page.getByRole('region', { name: 'Right now' })).toBeVisible()
  await expect(tip(page)).toBeHidden()
})

test('no review before fifteen days; then it says why, and one click takes it over', async ({ page }) => {
  const errors = await open(page, sample(), '/#/plan')
  await expect(page.getByText(/^Day \d+ of 15 before your first routine review/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'See the review' })).toBeHidden()

  await page.evaluate((x) => localStorage.setItem('cfm:data:v1', JSON.stringify(x)), fifteen())
  await page.goto('/#/')
  await page.reload()
  await page.getByRole('link', { name: 'See your routine review' }).click()
  await page.getByRole('button', { name: 'See the review' }).click()
  await expect(review(page).getByRole('heading', { level: 2 })).toHaveText('1 change to your weekdays')
  await expect(review(page)).toContainText(/Up at 5:00 am, in bed by 10:00 pm/)
  const row = review(page).getByRole('listitem').filter({ hasText: 'Evening Sitting' })
  await expect(row).toContainText('7:30 to 8:15 pm')
  await expect(row).toContainText('was 7:30 to 9:00 pm')
  await expect(row).toContainText(/Done 0 of \d+ times\. Shorter is easier to keep\./)
  await review(page).getByRole('button', { name: 'Use this routine' }).click()
  await expect(page.getByText('New weekday routine')).toBeVisible()
  const d = await saved(page)
  expect(d.templates.weekday.find((b) => b.title === 'Evening Sitting')).toMatchObject({ start: '19:30', end: '20:15' })
  expect(d.settings.coach).toMatchObject({ since: TODAY })
  await expect(page.getByText('Up at 5:00 am, in bed by 10:00 pm')).toBeVisible()
  await expect(page.getByText(/^Day 0 of 15/)).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button', { name: 'See the review' })).toBeVisible()
  expect(errors).toEqual([])
})

test('say what does not work: another version now, or ask again in a week', async ({ page }) => {
  await open(page, fifteen(), '/#/plan')
  await page.getByRole('button', { name: 'See the review' }).click()
  await review(page).getByRole('button', { name: /Evening Sitting/ }).click()
  await review(page).getByRole('button', { name: 'Leave it alone' }).click()
  await review(page).getByRole('button', { name: /Reading/ }).click()
  await review(page).getByRole('button', { name: 'Too long' }).click()
  await expect(review(page).getByRole('button', { name: 'Use this routine' })).toBeHidden()
  await review(page).getByRole('button', { name: 'Another version' }).click()
  await expect(review(page).getByRole('listitem').filter({ hasText: 'Evening Sitting' })).toContainText('7:30 to 9:00 pm')
  await expect(review(page).getByRole('listitem').filter({ hasText: 'Reading' })).toContainText('You said it is too long.')

  // Own words are kept, and it is honest about who can read them
  await review(page).getByRole('button', { name: /Cardio/ }).click()
  await review(page).getByLabel('In your own words').fill('School pick-up is at 5')
  await review(page).getByRole('button', { name: 'Another version' }).click()
  await expect(review(page)).toContainText('Only Gemini can read your own words')

  await review(page).getByRole('button', { name: 'Ask in a week' }).click()
  await expect(page.getByText('Next routine review on Friday 25 December')).toBeVisible()
  const { coach } = (await saved(page)).settings
  expect(coach!.answers!.map((a) => [a.title, a.why])).toEqual([['Evening Sitting', 'fixed'], ['Reading', 'long'], ['Cardio & Dinner', 'text']])
  await page.clock.setFixedTime(new Date(`${addDays(TODAY, 7)}T09:00:00+05:30`))
  await page.reload()
  await expect(page.getByRole('button', { name: 'See the review' })).toBeVisible()
})

test('a routine that fits stays as it is, and the reviews can stop', async ({ page }) => {
  await open(page, fifteen([]), '/#/plan')
  await page.getByRole('button', { name: 'See the review' }).click()
  await expect(review(page).getByRole('heading', { level: 2 })).toHaveText('Your routine fits you')
  await review(page).getByRole('button', { name: 'My routine is set, stop the reviews' }).click()
  await expect(page.getByText('Your routine is set. From here on, only tips.')).toBeVisible()
  await page.getByRole('button', { name: 'Review it anyway' }).click()
  await expect(review(page)).toBeVisible()
  await review(page).getByRole('button', { name: 'Close', exact: true }).click()

  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('switch', { name: 'Routine reviews' }).click()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(page.getByText('Your routine is set')).toBeHidden()
})

test('the week says what your coach counted, without an account too', async ({ page }) => {
  const d = sample()
  const about = (p: Page) => p.getByRole('region', { name: 'What your coach knows about you' })
  const empty = await page.context().newPage()
  await open(empty, d, '/#/week')
  await expect(about(empty)).toHaveCount(0) // nothing to say yet
  for (const n of [-4, -3, -2]) d.days[day(n)].why = { [blockId(d, day(n), 'Gym')]: 'busy' }
  await open(page, d, '/#/week')
  await expect(about(page)).toContainText('Most common reason for a missed block: busy elsewhere, on 3 of')
})

test('the week compares sleep too', async ({ page }) => {
  const d = sample()
  for (const n of [-4, -3, -2]) setSleep(d, day(n), { bed: '23:00', wake: '06:10' })
  await open(page, d, '/#/week')
  await expect(page.getByRole('row', { name: /Sleep a night/ })).toContainText('7h 10m')
})

test('in the afternoon it no longer asks for last night; the menu still takes it', async ({ page }) => {
  await open(page, sample(), '/', `${TODAY}T14:55:00+05:30`)
  const night = page.getByRole('region', { name: 'Last night' })
  await expect(night).toBeVisible()
  await open(page, sample())
  await expect(page.getByRole('region', { name: 'Tip for today' })).toBeVisible()
  await expect(night).toHaveCount(0)
  await page.getByRole('button', { name: 'More', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Add last night' }).click()
  await night.getByRole('button', { name: 'Save' }).click()
  await expect(night).toHaveCount(0)
  expect((await saved(page)).days[TODAY].sleep).toEqual({ bed: '22:00', wake: '05:00' })
})
