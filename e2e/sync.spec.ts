import { expect, test, type Page } from '@playwright/test'
import { IPHONE_15_PRO } from '../playwright.config.ts'
import { fakeSupabase } from './fakeSupabase.ts'
import { h1, NOW, open, row, sample, saved, TODAY } from './fixtures.ts'

// Runs in the "sync" project: the app built with sync on, against an in-memory Supabase.
const EMAIL = 'me@example.com'
const PASSWORD = 'correct-horse-9'

async function signIn(page: Page, button: 'Sign in' | 'Create account', password = PASSWORD) {
  await page.goto('/#/plan')
  await page.getByRole('button', { name: 'Settings' }).click()
  const dlg = page.getByRole('dialog', { name: 'Settings' })
  await dlg.getByLabel('Email').fill(EMAIL)
  await dlg.getByLabel('Password').fill(password)
  await dlg.getByRole('button', { name: button }).click()
  return dlg
}

test('the Mac closes the day, the phone shows it, and back again', async ({ browser }) => {
  const cloud = fakeSupabase()
  const errors: string[] = []
  const device = async (opts: object, data: ReturnType<typeof sample> | null) => {
    const ctx = await browser.newContext({ timezoneId: 'Asia/Kolkata', serviceWorkers: 'block', ...opts })
    await cloud.attach(ctx)
    const page = await ctx.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    await open(page, data, '/', NOW)
    return page
  }
  const mac = await device({ viewport: { width: 1440, height: 900 } }, sample())
  const phone = await device(IPHONE_15_PRO, null)

  let dlg = await signIn(mac, 'Create account')
  await expect(dlg.getByText(EMAIL)).toBeVisible()
  await expect(dlg.getByRole('status')).toContainText('Synced')
  await dlg.getByRole('button', { name: 'Close', exact: true }).click()

  // A wrong password is explained; the right one brings the Mac's week to an empty phone
  dlg = await signIn(phone, 'Sign in', 'wrong-password')
  await expect(dlg.getByRole('alert')).toHaveText('Invalid login credentials')
  await dlg.getByLabel('Password').fill(PASSWORD)
  await dlg.getByRole('button', { name: 'Sign in' }).tap()
  await expect(dlg.getByText(EMAIL)).toBeVisible()
  await expect(dlg.getByText(/tap Share, then Add to Home Screen/)).toBeVisible()
  await expect.poll(async () => Object.keys((await saved(phone)).days).length).toBe(3)
  await dlg.getByRole('radio', { name: 'Dark' }).check() // the look is per device
  await dlg.getByRole('button', { name: 'Close', exact: true }).tap()

  await mac.goto('/?close=today')
  await mac.getByRole('dialog').getByRole('button', { name: 'Save the day' }).click()
  await expect.poll(() => cloud.row(EMAIL)?.days[TODAY]?.confirmed, { timeout: 10_000 }).toBe(true)

  await phone.goto('/')
  await phone.reload()
  await expect(h1(phone)).toHaveText('Balanced, 80%') // closed: no longer "heading for"
  await expect(phone.locator('html')).toHaveAttribute('data-theme', 'dark')

  // The phone, its clock two minutes slow, changes one block; the Mac receives it and keeps its own look
  await phone.clock.setFixedTime(new Date(Date.parse(NOW) - 120_000))
  await row(phone, 'Reading').getByRole('button', { name: 'Reading done' }).tap()
  await expect.poll(() => {
    const d = cloud.row(EMAIL)?.days[TODAY]
    return d?.statuses[d.blocks.find((b) => b.title === 'Reading')!.id] ?? 'open'
  }, { timeout: 10_000 }).toBe('open')
  await mac.goto('/')
  await mac.reload()
  await expect(row(mac, 'Reading').getByRole('button', { name: 'Reading done' })).toHaveAttribute('aria-pressed', 'false')
  await expect(mac.locator('html')).toHaveAttribute('data-theme', 'light')

  // Signing out keeps everything on the phone
  await phone.goto('/#/plan')
  await phone.getByRole('button', { name: 'Settings' }).tap()
  await phone.getByRole('button', { name: 'Sign out' }).tap()
  await expect(phone.getByRole('button', { name: 'Create account' })).toBeVisible()
  expect(Object.keys((await saved(phone)).days)).toHaveLength(4)
  expect(errors).toEqual([])
})
