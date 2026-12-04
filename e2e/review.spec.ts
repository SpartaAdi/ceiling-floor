import { expect, loadDemo, nav, openAt, test } from './fixtures'

test('weekly review: nudge, scorecard, reflect, plan next week', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-23T09:00:00') // Monday after a demo week
  await loadDemo(page)
  await nav(page, 'Today').click()
  await expect(page.getByText('Weekly review due')).toBeVisible()
  await expect(nav(page, 'Review')).toContainText('Due')

  await page.getByRole('button', { name: 'Start review' }).click()
  const main = page.getByRole('main')
  await expect(main.getByRole('heading', { name: 'Weekly review' })).toBeVisible()
  await expect(main.locator('header').getByText('Last week', { exact: true })).toBeVisible()
  await expect(main.getByText('Not reviewed')).toBeVisible()
  // Calm brief: three numbers, the details folded away
  const glance = main.getByLabel('Week at a glance')
  for (const k of ['Productive days', 'Average day score', 'Growth hours']) await expect(glance).toContainText(k)
  await expect(main.getByRole('table')).toHaveCount(0)
  await main.getByRole('button', { name: /^Life areas/ }).click()
  await expect(main.getByRole('table')).toContainText('Work & Growth')
  await main.getByRole('button', { name: /^Day by day/ }).click()
  await expect(main.getByText('Productive').first()).toBeVisible()
  await main.getByRole('button', { name: /^Weekly goals/ }).click()
  await expect(main.getByText('Gym 5x')).toBeVisible()

  // Reflect
  await main.getByRole('radiogroup', { name: 'Week rating' }).getByRole('radio', { name: /^4/ }).click()
  const answers: [string, string][] = [
    ['What went well?', 'Deep blocks before noon'],
    ['What got in the way?', 'Late nights'],
    ['One change for next week', 'Phone out by 21:30'],
  ]
  for (const [q, a] of answers) {
    await main.getByRole('button', { name: q, exact: true }).click()
    const sheet = page.getByRole('dialog', { name: q })
    await sheet.getByRole('textbox', { name: q }).fill(a)
    await sheet.getByRole('button', { name: 'Save' }).click()
    await expect(sheet).toBeHidden()
    await expect(main.getByRole('button', { name: `${q} • written` })).toContainText(a)
  }

  // Plan next week: only scored areas are offered; replace demo priorities with Fitness & Care
  const plan = main.getByRole('region', { name: 'Plan next week' })
  await expect(plan.getByRole('button', { name: 'Office', exact: true })).toHaveCount(0)
  for (const name of ['Work & Growth', 'Fitness & Care']) {
    const chip = plan.getByRole('button', { name, exact: true })
    if ((await chip.getAttribute('aria-pressed')) === 'true') await chip.click()
  }
  await plan.getByRole('button', { name: 'Fitness & Care', exact: true }).click()
  await main.getByLabel('Fitness & Care intention').fill('Gym 5x')
  await main.getByLabel('Fitness & Care intention').press('Enter')

  await main.getByRole('button', { name: 'Complete review' }).click()
  await expect(page.getByRole('status')).toContainText('Review complete')
  await expect(main.getByText(/^Reviewed/)).toBeVisible()
  await expect(nav(page, 'Review')).not.toContainText('Due')

  // Persisted + priorities show on Today
  await page.reload()
  await expect(main.getByRole('button', { name: 'What went well? • written' })).toContainText('Deep blocks before noon')
  await nav(page, 'Today').click()
  await expect(page.getByText('Weekly review due')).toBeHidden()
  await page.getByRole('button', { name: /^Check-in and time invested/ }).click()
  await expect(page.getByRole('heading', { name: 'Week priorities' })).toBeVisible()
  await expect(page.getByText('• Gym 5x')).toBeVisible()

  // Week navigation
  await nav(page, 'Review').click()
  await main.getByRole('button', { name: 'Previous week', exact: true }).click()
  await expect(main.getByText(/^Reviewed/)).toBeVisible() // demo week 2 back is reviewed
  await main.getByRole('button', { name: 'Next week', exact: true }).click()
  await main.getByRole('button', { name: 'Next week', exact: true }).click()
  await expect(main.locator('header').getByText('This week', { exact: true })).toBeVisible()
  await expect(main.getByRole('button', { name: 'Next week', exact: true })).toBeDisabled()
})

test('review on an empty week explains what to do', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T12:00:00')
  await nav(page, 'Review').click()
  await expect(page.getByText('Nothing logged this week yet')).toBeVisible()
  await page.getByRole('button', { name: 'Log today' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today')
})
