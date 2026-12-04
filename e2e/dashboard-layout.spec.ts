import { test, expect, openAt, nav } from './fixtures'

test('dashboard: pin, hide and reorder widgets, and it sticks', async ({ page, errors }) => {
  void errors
  await openAt(page, '2026-11-25T20:00')
  await nav(page, 'Dashboard').click()
  const order = () => page.locator('[data-widget]').evaluateAll((els) => els.map((e) => e.getAttribute('data-widget')))
  await expect.poll(async () => (await order())[0]).toBe('kpis')

  await page.getByRole('button', { name: 'Customize', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Customize dashboard' })
  await sheet.getByRole('button', { name: 'Pin Calendar' }).click()
  await expect(sheet.getByRole('list', { name: 'Pinned widgets' })).toContainText('Calendar')
  await sheet.getByRole('button', { name: 'Move Calendar up' }).click()
  await sheet.getByRole('button', { name: 'Hide Insights' }).click()
  await sheet.getByRole('button', { name: 'Done', exact: true }).click()

  await expect.poll(async () => (await order()).slice(0, 2)).toEqual(['calendar', 'kpis'])
  await expect.poll(order).not.toContain('insights')
  await page.reload()
  await nav(page, 'Dashboard').click()
  await expect.poll(async () => (await order()).slice(0, 2)).toEqual(['calendar', 'kpis'])

  await page.getByRole('button', { name: 'Customize', exact: true }).click()
  await sheet.getByRole('button', { name: 'Reset' }).click()
  await sheet.getByRole('button', { name: 'Done', exact: true }).click()
  await expect.poll(async () => (await order())[0]).toBe('kpis')
  await expect.poll(order).toContain('insights')
})
