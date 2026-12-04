import { expect, loadDemo, nav, openAt, test } from './fixtures'

const scored = async (sub: import('@playwright/test').Locator) => Number(((await sub.innerText()).match(/(\d+) days? scored/) ?? [])[1])

test('dashboard with demo data: KPIs, areas, insights, more reports, drill-down', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-21T13:30:00')
  await loadDemo(page)
  await nav(page, 'Dashboard').click()
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { name: 'Dashboard' })).toBeVisible()

  for (const k of ['Productive days', 'Average day score', 'Productive streak', 'Level']) await expect(main.getByText(k, { exact: true })).toBeVisible()
  for (const f of ['Work & Growth', 'Fitness & Care', 'Family & Chill', 'Office', 'Routine & Chores'])
    await expect(main.getByRole('heading', { name: f, exact: true })).toBeVisible()
  await expect(main.getByText('Job hours • Not scored')).toBeVisible()
  await expect(main.getByText('Falling behind').or(main.getByText("What's working")).first()).toBeVisible()

  // Minimal by default: four reports, the rest one tap away
  await expect(main.locator('[data-widget]')).toHaveCount(4)
  await main.getByRole('button', { name: /^More reports \(\d+\)/ }).click()
  await expect(main.getByText('Deep work 20h')).toBeVisible()
  await expect(main.locator('.recharts-bar-rectangle').first()).toBeVisible()
  await main.getByRole('button', { name: 'Fewer reports' }).click()
  await expect(main.locator('[data-widget]')).toHaveCount(4)

  // Timeframes change the scored-day count
  const sub = main.locator('header p').first()
  await expect(sub).toContainText('5 days scored')
  await main.getByRole('radio', { name: '30 Days' }).click()
  await expect(sub).not.toContainText('5 days scored')
  const d30 = await scored(sub)
  await main.getByRole('radio', { name: 'All Time' }).click()
  await expect.poll(() => scored(sub)).toBeGreaterThan(d30)
  await main.getByRole('radio', { name: 'This Month' }).click()
  await expect.poll(() => scored(sub)).toBeLessThan(d30)

  // Block report and habit grid live under More reports
  await main.getByRole('button', { name: /^More reports/ }).click()
  await main.getByRole('button', { name: /^All \d+ blocks/ }).click()
  await expect(main.getByRole('button', { name: 'Hide', exact: true })).toBeVisible()
  const dot = main.getByRole('button', { name: /^Eat right 2026-11-16/ })
  const before = await dot.getAttribute('aria-pressed')
  await dot.click()
  await expect(dot).toHaveAttribute('aria-pressed', before === 'true' ? 'false' : 'true')

  // Calendar: results by colour; drill-down opens the day on Today
  await expect(main.getByRole('button', { name: '2026-11-21 • Today' })).toBeVisible()
  await main.getByRole('button', { name: /^2026-11-10 •/ }).click()
  const peek = page.getByRole('dialog', { name: /10 Nov/ })
  await expect(peek.getByRole('list', { name: 'Blocks that day' })).toBeVisible()
  await peek.getByRole('button', { name: 'Open this day' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Tuesday')
})

test('dashboard empty state is calm: nothing counts as missed before you start', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T12:00:00')
  await nav(page, 'Dashboard').click()
  const main = page.getByRole('main')
  await expect(main.getByText('Insights unlock after 3 logged days')).toBeVisible()
  await expect(main.locator('header p').first()).toContainText('0 days scored')
  await expect(main.getByText('A missed day in the last 3 days')).toHaveCount(0)
  await expect(main.getByRole('button', { name: /^2026-11-1\d • Missed/ })).toHaveCount(0)
  await expect(main.getByRole('button', { name: '2026-11-17 • Not tracked' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Log today' }).first()).toBeVisible()
})

test('review brief and energy patterns come from your own data', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-25T20:00')
  await loadDemo(page)
  await nav(page, 'Review').click()
  const brief = page.getByRole('region', { name: 'Your week in brief' })
  await expect(brief.getByRole('listitem').first()).toContainText(/productive|missed/)
  expect(await brief.getByRole('listitem').count()).toBeGreaterThanOrEqual(2)
  await nav(page, 'Dashboard').click()
  await page.getByRole('main').getByRole('button', { name: /^More reports/ }).click()
  const patterns = page.locator('[data-widget="patterns"]')
  await expect(patterns).toContainText('What lifts your energy')
  await expect(patterns).toContainText(/Energy is [\d.]+ points? (higher|lower) on days with/)
})
