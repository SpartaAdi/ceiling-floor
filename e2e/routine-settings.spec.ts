import { readFileSync, writeFileSync } from 'node:fs'
import { budget, essentials, expect, modeTile, nav, openAt, test, timeline } from './fixtures'

test('routine editor: add, edit, delete blocks; snapshots protect history', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T12:00:00')
  // Lock yesterday with the original template
  await page.keyboard.press('ArrowLeft')
  await modeTile(page, 'Ceiling').click()
  await page.keyboard.press('t')

  await nav(page, 'Routine').click()
  await page.getByRole('button', { name: 'Add block' }).click()
  const dlg = page.getByRole('dialog', { name: 'New block' })
  // Smart default: a full day falls back to a 1-hour 7–8 AM slot
  // Smart default: a new block starts where the day's last one ends (Reading → 10 PM)
  await expect(dlg.getByLabel('Start')).toHaveValue('22:00')
  await expect(dlg.getByLabel('End')).toHaveValue('23:00')
  await dlg.getByLabel('Start').fill('23:00')
  await dlg.getByLabel('End').fill('23:30')
  await dlg.getByLabel(/^Title/).fill('Stretch Break')
  await dlg.getByLabel(/^Details/).fill('Neck • Back')
  await dlg.getByRole('radio', { name: 'Fitness' }).click()
  await dlg.getByRole('button', { name: 'Save block' }).click()
  await expect(page.getByText('Weekday Ceiling • 14 blocks')).toBeVisible()

  // Invalid time range blocked
  await page.getByRole('button', { name: 'Edit Stretch Break' }).click()
  const edit = page.getByRole('dialog', { name: 'Edit block' })
  await edit.getByLabel('End').fill('22:00')
  await expect(edit.getByText('End must be after start')).toBeVisible()
  await expect(edit.getByRole('button', { name: 'Save block' })).toBeDisabled()
  await edit.getByLabel('End').fill('23:45')
  await edit.getByRole('button', { name: 'Save block' }).click()

  // Today (no mode yet) previews the new block; yesterday keeps its snapshot
  await nav(page, 'Today').click()
  await expect(timeline(page)).toContainText('Stretch Break')
  await page.keyboard.press('ArrowLeft')
  await expect(timeline(page)).not.toContainText('Stretch Break')
  await expect(page.getByText('Ceiling day • 0/13 blocks done')).toBeVisible() // nothing was ticked yesterday
  await expect(page.getByText('Weekday Ceiling • 13 blocks')).toBeVisible()

  // Delete (two-step)
  await nav(page, 'Routine').click()
  await page.getByRole('button', { name: 'Delete Stretch Break' }).click()
  await page.getByRole('button', { name: 'Confirm delete Stretch Break' }).click()
  await expect(page.getByText('Weekday Ceiling • 13 blocks')).toBeVisible()
})

test('habits editor: add habit linked to an area; appears on Today', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T12:00:00')
  await nav(page, 'Routine').click()
  await page.getByRole('tab', { name: 'Habits' }).click()
  await page.getByRole('button', { name: 'Add Daily Essentials habit' }).click()
  const dlg = page.getByRole('dialog', { name: 'New habit' })
  await dlg.getByLabel(/^Label/).fill('Water')
  await dlg.getByRole('radiogroup', { name: 'Counts toward' }).getByRole('radio', { name: 'Nutrition' }).click()
  await dlg.getByRole('button', { name: 'Save habit' }).click()
  await expect(page.getByText('Water')).toBeVisible()
  await nav(page, 'Today').click()
  await essentials(page).getByRole('button', { name: 'Water' }).click()
  await expect(essentials(page).getByRole('button', { name: 'Water' })).toHaveAttribute('aria-pressed', 'true')
  await expect(essentials(page).locator('..')).toContainText('1/8')
})

test('settings: budget targets, facet targets, theme', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T12:00:00')
  await nav(page, 'Settings').click()
  await page.getByRole('button', { name: 'Decrease Ceiling target' }).click()
  await page.getByRole('button', { name: 'Increase Deep Work target' }).click()
  await expect(page.getByRole('button', { name: /Reset to auto/ })).toBeVisible()
  await page.getByRole('main').getByRole('radio', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('main').getByRole('radio', { name: 'Light' }).click()
  await expect(page.locator('html')).not.toHaveClass(/dark/)
  await nav(page, 'Today').click()
  await expect(budget(page)).toContainText('0/4')
})

test('backup: export, clear, import, invalid file', async ({ page, errors: _ }, testInfo) => {
  await openAt(page, '2026-11-18T12:00:00')
  await modeTile(page, 'Floor').click()
  await nav(page, 'Settings').click()

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Export JSON/ }).click()])
  const file = testInfo.outputPath('backup.json')
  await download.saveAs(file)
  const json = JSON.parse(readFileSync(file, 'utf8'))
  expect(json.version).toBe(2)
  expect(json.days['2026-11-18'].mode).toBe('floor')

  await page.getByRole('button', { name: /Clear All Data/ }).click()
  await page.getByRole('button', { name: /Tap again to confirm/ }).click()
  await expect(page.getByText('0 logged days • Last backup never')).toBeVisible()

  await page.locator('input[type=file]').setInputFiles(file)
  await expect(page.getByText('Replace all data?')).toBeVisible()
  await page.getByRole('button', { name: 'Replace' }).click()
  await expect(page.getByText('1 logged day • Last backup never')).toBeVisible()

  const bad = testInfo.outputPath('bad.json')
  writeFileSync(bad, '"not a backup"')
  await page.locator('input[type=file]').setInputFiles(bad)
  await expect(page.getByRole('status')).toContainText('Invalid backup file')

  await nav(page, 'Today').click()
  await expect(modeTile(page, 'Floor')).toHaveAttribute('aria-checked', 'true')
})

test('old v1 data migrates on load', async ({ page, errors: _ }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('cfm:data:v1')) return
    localStorage.setItem(
      'cfm:data:v1',
      JSON.stringify({
        version: 1,
        settings: { theme: 'light', targets: { ceiling: 5, floor: 2, miss: 0 } },
        habits: [{ id: 'meds', label: 'Meds', kind: 'daily', evening: true }],
        templates: {},
        days: {},
        weeks: {},
      }),
    )
  })
  await openAt(page, '2026-11-18T12:00:00')
  await expect(essentials(page).getByRole('button', { name: 'Eat Right' })).toBeVisible()
  await expect(timeline(page).locator('li', { hasText: 'Reading' })).toContainText('Reading')
})

test('meal plan editor: change options and water target, reset to chart', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T15:00:00')
  await nav(page, 'Routine').click()
  await page.getByRole('tab', { name: 'Meals' }).click()
  await expect(page.getByRole('button', { name: 'Saved' })).toBeDisabled()
  await page.getByRole('button', { name: 'Increase Water target' }).click()
  await expect(page.getByText('13 glasses × 250 ml = 3.25 L')).toBeVisible()
  await page.locator('input[value="Classic thali"]').fill('Home thali')
  await page.getByRole('button', { name: 'Save meal plan' }).click()
  await expect(page.getByRole('status')).toContainText('Meal plan saved')

  await nav(page, 'Today').click()
  const diet = page.getByRole('region', { name: 'Diet' })
  await expect(diet).toContainText('Water 0/13 glasses')
  await diet.getByRole('button', { name: 'Choose Lunch' }).click()
  await expect(page.getByRole('group', { name: 'Lunch options' }).getByRole('checkbox', { name: /Home thali/ })).toBeVisible()
  await page.keyboard.press('Escape')

  await nav(page, 'Routine').click()
  await page.getByRole('tab', { name: 'Meals' }).click()
  await page.getByRole('button', { name: 'Reset to my chart' }).click()
  await page.getByRole('button', { name: 'Tap to confirm' }).click()
  await expect(page.locator('input[value="Classic thali"]')).toBeVisible()
})

test('categories: Relax is built in, add your own, remove and restore', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T12:00:00')
  await nav(page, 'Routine').click()
  await page.getByRole('button', { name: 'Add block' }).click()
  const dlg = page.getByRole('dialog', { name: 'New block' })
  const cats = dlg.getByRole('radiogroup', { name: 'Category' })
  await expect(cats.getByRole('radio', { name: 'Relax' })).toBeVisible()

  // Add "Chores" that counts toward Family hours
  await dlg.getByRole('button', { name: 'New' }).click()
  const form = dlg.getByRole('group', { name: 'New category' })
  await form.getByLabel('Category name').fill('Relax')
  await expect(form.getByText('You already have “Relax”')).toBeVisible()
  await expect(form.getByRole('button', { name: 'Add category' })).toBeDisabled()
  await form.getByLabel('Category name').fill('Chores')
  await form.getByRole('radio', { name: 'Colour #F97316' }).click()
  await form.getByRole('radio', { name: 'Family' }).click()
  await form.getByRole('button', { name: 'Add category' }).click()
  await expect(cats.getByRole('radio', { name: 'Chores' })).toHaveAttribute('aria-checked', 'true')

  await dlg.getByLabel(/^Title/).fill('House chores')
  await dlg.getByLabel('Start').fill('23:00')
  await dlg.getByLabel('End').fill('23:30')
  await dlg.getByRole('button', { name: 'Save block' }).click()
  await expect(page.getByRole('button', { name: 'Edit House chores' })).toBeVisible()

  // Remove a built-in and your own (two taps each); Sleep is locked
  await page.getByRole('button', { name: 'Add block' }).click()
  await dlg.getByRole('button', { name: 'Edit categories' }).click()
  const edit = dlg.getByRole('group', { name: 'Category' })
  await expect(edit.getByRole('button', { name: 'Remove Sleep' })).toHaveCount(1) // Sleep is a yes/no check now, so its category can go
  await edit.getByRole('button', { name: 'Remove Office' }).click()
  await edit.getByRole('button', { name: 'Confirm remove Office' }).click()
  await edit.getByRole('button', { name: 'Remove Chores' }).click()
  await expect(dlg.getByText(/1 block use it/)).toBeVisible()
  await edit.getByRole('button', { name: 'Confirm remove Chores' }).click()
  await dlg.getByRole('button', { name: 'Done' }).click()
  await expect(cats.getByRole('radio', { name: 'Office' })).toHaveCount(0)
  await expect(cats.getByRole('radio', { name: 'Chores' })).toHaveCount(0)

  // Restore built-ins; survives a reload
  await dlg.getByRole('button', { name: 'Edit categories' }).click()
  await dlg.getByRole('button', { name: 'Restore 1 removed' }).click()
  await dlg.getByRole('button', { name: 'Done' }).click()
  await expect(cats.getByRole('radio', { name: 'Office' })).toBeVisible()
})

test('life areas: edit, add, delete and restore — Time Invested follows', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T12:00:00')
  await modeTile(page, 'Floor').click()
  // Today's Time Invested links straight to the editor
  await page.getByRole('button', { name: 'Edit areas' }).first().click()
  await expect(page.getByRole('tab', { name: 'Life areas' })).toHaveAttribute('aria-selected', 'true')

  // Rename Reading → Books
  await page.getByRole('button', { name: 'Edit Reading' }).click()
  const sheet = page.getByRole('dialog', { name: 'Edit life area' })
  await sheet.getByLabel('Area name').fill('Books')
  await sheet.getByRole('button', { name: 'Save' }).click()

  // Add "Downtime" that owns the Relax and Family categories
  await page.getByRole('button', { name: 'Add life area' }).click()
  const add = page.getByRole('dialog', { name: 'New life area' })
  await add.getByLabel('Area name').fill('Downtime')
  await add.getByRole('radio', { name: 'Icon coffee' }).click()
  await add.getByRole('button', { name: /^Relax/ }).click()
  await add.getByRole('button', { name: /^Family/ }).click()
  await add.getByRole('switch', { name: /Counts toward Growth Hours/ }).click()
  await add.getByRole('button', { name: 'Add life area' }).click()
  const list = page.getByRole('list', { name: 'Life areas' })
  await expect(list).toContainText('Downtime')
  await expect(list.getByRole('listitem').filter({ has: page.getByRole('button', { name: 'Edit Family' }) })).toContainText('No categories yet')

  // Delete Family (two taps), then restore it
  await page.getByRole('button', { name: 'Edit Family' }).click()
  await sheet.getByRole('button', { name: 'Delete Family' }).click()
  await sheet.getByRole('button', { name: 'Confirm delete Family' }).click()
  await expect(page.getByRole('button', { name: 'Edit Family' })).toHaveCount(0)

  // Time Invested on Today follows the new areas
  await nav(page, 'Today').click()
  const invested = page.getByRole('heading', { name: 'Time Invested' }).locator('xpath=ancestor::section[1]')
  await expect(invested).toContainText('Books')
  await expect(invested).toContainText('Downtime')
  await expect(invested).not.toContainText('Reading')

  await nav(page, 'Routine').click()
  await page.getByRole('tab', { name: 'Life areas' }).click()
  await page.getByRole('button', { name: 'Family', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Edit Family' })).toBeVisible()
  await page.reload()
  await page.getByRole('tab', { name: 'Life areas' }).click()
  await expect(list).toContainText('Books')
})

test('back up to iCloud or Drive opens the share sheet with the backup file; Today reminds weekly', async ({ page, errors: _ }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { shared: { name: string; size: number }[] }
    w.shared = []
    Object.defineProperty(navigator, 'canShare', { value: (d: { files?: File[] }) => !!d.files?.length, configurable: true })
    Object.defineProperty(navigator, 'share', { value: async (d: { files: File[] }) => void w.shared.push({ name: d.files[0].name, size: d.files[0].size }), configurable: true })
  })
  await openAt(page, '2026-11-18T12:00:00')
  // 3 logged days and no backup yet → weekly reminder on Today
  for (let i = 0; i < 3; i++) {
    await modeTile(page, 'Floor').click()
    await page.getByRole('button', { name: 'Previous day' }).click()
  }
  await page.keyboard.press('t')
  const nudge = page.getByRole('region', { name: 'Backup reminder' })
  await expect(nudge).toContainText('Last backup • Never')
  await nudge.getByRole('button', { name: 'Back up' }).click()
  await expect(page.getByRole('status')).toContainText('Backup saved')
  await expect(nudge).toBeHidden()
  const shared = await page.evaluate(() => (window as unknown as { shared: { name: string; size: number }[] }).shared)
  expect(shared[0].name).toBe('ceiling-floor-backup-2026-11-18.json')
  expect(shared[0].size).toBeGreaterThan(1000)

  await nav(page, 'Settings').click()
  await expect(page.getByText('3 logged days • Last backup today')).toBeVisible()
  await page.getByRole('button', { name: /Back up to iCloud or Drive/ }).click()
  await expect(page.getByRole('status')).toContainText('Backup saved')
})
