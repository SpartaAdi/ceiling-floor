import { expect, test, type Locator, type Page } from '@playwright/test'
import { day, fifteen, h1, noSideScroll, nowCard, open, row, sample, saved, TODAY } from './fixtures.ts'

/** A real finger: touch events through the browser, in steps. */
async function swipe(page: Page, on: Locator, dx: number, dy = 0) {
  await on.scrollIntoViewIfNeeded()
  const b = (await on.boundingBox())!
  const x = b.x + b.width / 2
  const y = b.y + b.height / 2
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 8, y: y + (dy * i) / 8 }] })
    await page.waitForTimeout(16)
  }
  await page.waitForTimeout(100) // a resting finger, so the browser sees no fling (it swallows the next tap)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}

test('swipe a block right for done, left for missed, and undo', async ({ page }) => {
  const errors = await open(page)
  const text = (t: string) => row(page, t).getByRole('button', { name: new RegExp(`^${t}, `) })
  await swipe(page, text('Bunny Time'), 150)
  await expect(row(page, 'Bunny Time').getByRole('button', { name: 'Bunny Time done' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('dialog')).toHaveCount(0) // a swipe is not a tap
  await swipe(page, text('Reading'), -150)
  await expect(row(page, 'Reading')).toContainText('Missed')
  await page.getByRole('button', { name: 'Undo' }).tap()
  await expect(row(page, 'Reading')).not.toContainText('Missed')
  // A short drag, or scrolling the page, marks nothing
  await swipe(page, text('Reading'), 40)
  await swipe(page, text('Night Care'), 20, -200)
  const d = (await saved(page)).days[TODAY]
  expect(Object.values(d.statuses)).toEqual(['completed'])
  expect(errors).toEqual([])
})

test('the strip: swipe for another week, tabs at the bottom', async ({ page }) => {
  await open(page)
  const strip = page.getByRole('navigation', { name: 'Days' })
  await swipe(page, strip, 180)
  await expect(page.getByRole('link', { name: /Friday 11/ })).toBeVisible()
  await swipe(page, strip, -180)
  await expect(page.getByRole('link', { name: /Friday 18/ })).toBeVisible()
  const tabs = page.getByRole('navigation', { name: 'Views' })
  await tabs.getByRole('link', { name: 'Week' }).tap()
  await expect(h1(page)).toHaveText('Not enough days yet')
  await tabs.getByRole('link', { name: 'Plan' }).tap()
  await expect(h1(page)).toContainText('If you do all of it')
  await tabs.getByRole('link', { name: 'Today' }).tap()
  await expect(tabs.getByRole('link', { name: 'Today' })).toHaveAttribute('aria-current', 'page')
  const b = (await tabs.boundingBox())!
  expect(b.y + b.height).toBeGreaterThan(780)
})

test('what to do now is the first thing on the screen, and a long date never pushes the buttons off', async ({ page }) => {
  await open(page)
  const card = (await nowCard(page).boundingBox())!
  const room = (await h1(page).boundingBox())!
  expect(card.y).toBeLessThan(room.y)
  await expect(nowCard(page).getByRole('button', { name: 'Done', exact: true })).toBeInViewport()
  // Then the tip, one line for your feedback and the balance, all clear of the tabs
  const tabs = (await page.getByRole('navigation', { name: 'Views' }).boundingBox())!
  const box = (await page.getByRole('region', { name: 'Your feedback' }).boundingBox())!
  expect(box.y + box.height).toBeLessThan(room.y)
  expect(room.y + room.height).toBeLessThan(tabs.y)
  await page.goto(`/#/day/${day(5)}`)
  await expect(page.getByRole('heading', { name: 'Wednesday 23 December' })).toBeVisible()
  const more = (await page.getByRole('button', { name: 'More', exact: true }).boundingBox())!
  expect(more.x + more.width).toBeLessThanOrEqual(393)
})

test('feedback on a phone: one line that opens up, asks, and stays clear of the tabs', async ({ page }) => {
  const errors = await open(page)
  const region = page.getByRole('region', { name: 'Your feedback' })
  const box = region.getByRole('textbox', { name: 'Your feedback' })
  await expect(box).toBeInViewport({ ratio: 1 })
  expect((await region.boundingBox())!.height).toBeLessThan(52)
  await box.tap()
  await expect(region.getByText('What happened, what got in the way, what helped?')).toBeVisible()
  await box.fill('Office ran over')
  await region.getByRole('button', { name: 'Save' }).tap()
  await expect(page.getByText('Feedback saved')).toBeVisible()
  expect((await saved(page)).days[TODAY].note).toBe('Office ran over')
  await noSideScroll(page)
  expect(errors).toEqual([])
})

test('closing the day on a phone from the notification', async ({ page }) => {
  await open(page, sample(), '/?close=today', `${TODAY}T21:35:00+05:30`)
  const dlg = page.getByRole('dialog', { name: /Close/ })
  await dlg.getByRole('button', { name: 'Save the day' }).tap()
  await expect(dlg).toHaveCount(0)
  await expect.poll(async () => (await saved(page)).days[TODAY]?.confirmed).toBe(true)
  expect(page.url()).not.toContain('close=')
})

test('the phone keeps the list, with the free time in it', async ({ page }) => {
  const d = sample()
  Object.assign(d.templates.weekday.find((b) => b.title === 'Bunny Time')!, { end: '18:30' })
  await open(page, d)
  await expect(page.getByRole('group', { name: 'Timeline' })).toHaveCount(0)
  const free = page.getByRole('button', { name: '1h free, 6:30 to 7:30 pm' })
  expect((await free.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await free.tap()
  await expect(page.getByRole('dialog').getByLabel('Start')).toHaveValue('18:30')
  await expect(page.getByRole('dialog').getByLabel('End')).toHaveValue('19:30')
})

for (const path of ['/', '/#/week', '/#/plan']) {
  test(`everything you tap is at least 44px and nothing runs off the side: ${path}`, async ({ page }) => {
    await open(page, sample(), path)
    await noSideScroll(page)
    const small = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('button, a[href], input, select')]
        .map((el) => {
          const box = (el.matches('input[type=radio], input[type=file]') ? el.closest('label')! : el).getBoundingClientRect()
          return { name: (el.getAttribute('aria-label') || el.textContent || el.id).trim().slice(0, 40), w: Math.round(box.width), h: Math.round(box.height) }
        })
        .filter((r) => r.w && r.h && (r.h < 44 || r.w < 40)),
    )
    expect(small).toEqual([])
  })
}

test('a reminder for several habits opens them on their own day, ready to tick', async ({ page }) => {
  await open(page, sample(), `/?habits=${TODAY}`, `${TODAY}T21:31:00+05:30`)
  const list = page.getByRole('group', { name: 'Today’s habits' })
  await expect(list).toBeInViewport({ ratio: 1 })
  expect(page.url()).not.toContain('habits=')
  await list.getByRole('button', { name: 'Meds', exact: true }).click()
  expect((await saved(page)).days[TODAY].habits.meds).toBe(true)
})

test('a finger slides the block, not the window, and the rest of the timeline still scrolls', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: /^Reading, / }).tap()
  const dlg = page.getByRole('dialog')
  const mine = dlg.getByRole('slider', { name: 'Move the block' })
  const line = dlg.locator('.slider')
  await expect(mine).toBeInViewport({ ratio: 1 })
  const at = await line.evaluate((el) => el.scrollTop)
  await swipe(page, mine, 0, 45)
  await expect(dlg.getByLabel('Start')).toHaveValue('22:15')
  await expect(dlg.getByLabel('End')).toHaveValue('22:45')
  expect(await dlg.evaluate((el) => el.scrollTop)).toBe(0)
  expect(await line.evaluate((el) => el.scrollTop)).toBe(at)
  // The lower grip is big enough for a finger, also on a short block
  await dlg.getByRole('button', { name: '15m', exact: true }).tap()
  await swipe(page, dlg.locator('.edge.down'), 0, 30)
  await expect(dlg.getByLabel('Start')).toHaveValue('22:15')
  await expect(dlg.getByLabel('End')).toHaveValue('23:00')
  // The hours beside it scroll
  const now = await line.evaluate((el) => el.scrollTop)
  await swipe(page, dlg.getByText('9 pm', { exact: true }), 0, 60)
  await expect.poll(() => line.evaluate((el) => el.scrollTop)).toBeLessThan(now)
  await expect(dlg.getByLabel('Start')).toHaveValue('22:15')
})

test('a second finger does not move the block', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: /^Reading, / }).tap()
  const dlg = page.getByRole('dialog')
  const mine = dlg.getByRole('slider', { name: 'Move the block' })
  await dlg.getByRole('button', { name: '1h 30m', exact: true }).tap()
  await expect(mine).toBeInViewport({ ratio: 1 })
  const b = (await mine.boundingBox())!
  const [one, two] = [{ x: b.x + 40, y: b.y + 30, id: 1 }, { x: b.x + 40, y: b.y + 75, id: 2 }]
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: { x: number; y: number; id: number }[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints })
  await touch('touchStart', [one])
  await touch('touchStart', [one, two])
  await touch('touchMove', [one, { ...two, y: two.y + 6 }])
  await expect(dlg.getByLabel('Start')).toHaveValue('21:30')
  await touch('touchMove', [{ ...one, y: one.y - 30 }]) // the second is lifted, the first still holds it
  await expect(dlg.getByLabel('Start')).toHaveValue('21:00')
  await touch('touchEnd', [])
  await expect(dlg.getByLabel('End')).toHaveValue('22:30')
})

test('the review and last night fit a phone, every button big enough', async ({ page }) => {
  await open(page, fifteen(), '/', `${TODAY}T07:10:00+05:30`)
  await page.getByRole('region', { name: 'Last night' }).getByRole('button', { name: 'Save' }).tap()
  await expect(page.getByRole('region', { name: 'Last night' })).toBeHidden()
  await page.getByRole('link', { name: 'See your routine review' }).tap()
  await page.getByRole('button', { name: 'See the review' }).tap()
  const dlg = page.getByRole('dialog', { name: 'Routine review' })
  await dlg.getByRole('button', { name: /^Evening Sitting/ }).tap()
  await noSideScroll(page)
  const small = await dlg.evaluate((d) => [...d.querySelectorAll('button')].map((b) => ({ name: b.textContent, h: Math.round(b.getBoundingClientRect().height) })).filter((b) => b.h < 44))
  expect(small).toEqual([])
  await expect(dlg.getByRole('button', { name: 'Use this routine' })).toBeInViewport({ ratio: 1 })
})
