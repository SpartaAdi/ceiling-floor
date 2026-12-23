import { expect, test, type Browser, type Page } from '@playwright/test'
import { IPHONE_15_PRO } from '../playwright.config.ts'
import { fakeSupabase } from './fakeSupabase.ts'
import { h1, NOW, open, row, sample, saved, TODAY, unfold } from './fixtures.ts'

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

type Cloud = ReturnType<typeof fakeSupabase>
async function device(browser: Browser, cloud: Cloud, errors: string[], opts: object, data: ReturnType<typeof sample> | null) {
  const ctx = await browser.newContext({ timezoneId: 'Asia/Kolkata', serviceWorkers: 'block', ...opts })
  await cloud.attach(ctx)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await open(page, data, '/', NOW)
  return page
}
const MAC = { viewport: { width: 1440, height: 900 } }

test('the Mac closes the day, the phone shows it, and back again', async ({ browser }) => {
  const cloud = fakeSupabase()
  const errors: string[] = []
  const mac = await device(browser, cloud, errors, MAC, sample())
  const phone = await device(browser, cloud, errors, IPHONE_15_PRO, null)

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

test('closing from the notification waits for the Mac’s marks and keeps them', async ({ browser }) => {
  const cloud = fakeSupabase()
  const errors: string[] = []
  const mac = await device(browser, cloud, errors, MAC, sample())
  await expect((await signIn(mac, 'Create account')).getByRole('status')).toContainText('Synced')
  const phone = await device(browser, cloud, errors, IPHONE_15_PRO, null)
  await expect((await signIn(phone, 'Sign in')).getByRole('status')).toContainText('Synced')
  await phone.goto('about:blank')

  // Later, on the Mac: Gym missed, and one more block
  await mac.goto('/')
  await mac.reload()
  await unfold(mac)
  await mac.getByRole('button', { name: /^Gym, / }).click()
  await mac.getByRole('dialog').getByRole('radio', { name: 'Missed' }).check()
  await mac.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await mac.getByRole('button', { name: 'Add a block' }).click()
  await mac.getByRole('dialog').getByLabel('Name').fill('Call mum')
  await mac.getByRole('dialog').getByLabel('Area').selectOption({ label: 'Family & Rest' })
  await mac.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect.poll(() => cloud.row(EMAIL)?.days[TODAY]?.blocks.some((b) => b.title === 'Call mum'), { timeout: 10_000 }).toBe(true)

  // The phone opens Close the day before its first sync is back
  await phone.context().route('**/rest/v1/app_state*', async (route) => {
    if (route.request().method() === 'GET') await new Promise((r) => setTimeout(r, 1200))
    await route.fallback()
  })
  await phone.goto('/?close=today')
  const dlg = phone.getByRole('dialog', { name: 'Close the day' })
  const pressed = (name: string) => dlg.getByRole('button', { name, exact: true })
  await expect(dlg.getByRole('button', { name: 'Getting the latest' })).toBeDisabled()
  await pressed('Reading').tap() // a change made meanwhile stays
  await expect(pressed('Gym')).toHaveAttribute('aria-pressed', 'false')
  await expect(pressed('Call mum')).toHaveAttribute('aria-pressed', 'true')
  await expect(pressed('Reading')).toHaveAttribute('aria-pressed', 'false')
  await dlg.getByRole('button', { name: 'Save the day' }).tap()
  await expect.poll(() => cloud.row(EMAIL)?.days[TODAY]?.confirmed, { timeout: 10_000 }).toBe(true)
  const d = cloud.row(EMAIL)!.days[TODAY]
  const status = (t: string) => d.statuses[d.blocks.find((b) => b.title === t)!.id]
  expect([status('Gym'), status('Reading'), status('Call mum'), status('Office')]).toEqual(['missed', 'missed', 'completed', 'completed'])
  expect(errors).toEqual([])
})

test('a change from the phone while a block is held on the Mac is kept', async ({ browser }) => {
  const cloud = fakeSupabase()
  const errors: string[] = []
  const mac = await device(browser, cloud, errors, MAC, sample())
  await expect((await signIn(mac, 'Create account')).getByRole('status')).toContainText('Synced')
  const phone = await device(browser, cloud, errors, IPHONE_15_PRO, null)
  await expect((await signIn(phone, 'Sign in')).getByRole('status')).toContainText('Synced')
  await phone.goto('/')
  await phone.reload()
  await mac.goto('/')
  await mac.reload()
  const hold = async (title: string) => {
    const b = (await row(mac, title).boundingBox())!
    await mac.mouse.move(b.x + 120, b.y + b.height / 2)
    await mac.mouse.down()
    await mac.mouse.move(b.x + 120, b.y + b.height / 2 + 60, { steps: 4 })
  }
  const onPhone = async (done: () => boolean | undefined) => {
    await expect.poll(done, { timeout: 10_000 }).toBe(true)
    await mac.evaluate(() => dispatchEvent(new Event('online')))
  }
  const block = (title: string) => cloud.row(EMAIL)?.days[TODAY]?.blocks.find((b) => b.title === title)

  await expect(row(mac, 'Reading')).toBeVisible()
  await hold('Reading')
  await expect(row(mac, 'Reading')).toContainText('10:30 to 11:00 pm')
  await phone.getByRole('button', { name: /^Reading, / }).tap()
  await phone.getByRole('dialog').getByLabel('Name').fill('Novel')
  await phone.getByRole('dialog').getByRole('button', { name: 'Save' }).tap()
  await onPhone(() => !!block('Novel'))
  await expect(row(mac, 'Novel')).toContainText('10:30 to 11:00 pm') // the new name, still in hand
  await mac.mouse.up()
  await expect.poll(() => block('Novel')?.start, { timeout: 10_000 }).toBe('22:30')

  // Ticked on the phone meanwhile: it stays where it was done
  await phone.reload()
  await hold('Night Care')
  await expect(row(mac, 'Night Care')).toContainText('10:00 to 10:30 pm')
  await row(phone, 'Night Care').getByRole('button', { name: 'Night Care done' }).tap()
  await onPhone(() => !!cloud.row(EMAIL)?.days[TODAY]?.statuses[block('Night Care')!.id])
  await expect(row(mac, 'Night Care').getByRole('button', { name: 'Night Care done' })).toHaveAttribute('aria-pressed', 'true')
  await mac.mouse.up()
  await expect(mac.getByText('Untick Night Care to move it')).toBeVisible()
  await expect(row(mac, 'Night Care')).toContainText('9:00 to 9:30 pm')
  expect(errors).toEqual([])
})

test('starting fresh on the Mac clears the phone too, and it stays cleared', async ({ browser }) => {
  const cloud = fakeSupabase()
  const errors: string[] = []
  const old = sample()
  old.templates.weekend = []
  old.habits = [{ id: 'old', label: 'Old habit', kind: 'daily' }]
  const mac = await device(browser, cloud, errors, MAC, old)
  await expect((await signIn(mac, 'Create account')).getByRole('status')).toContainText('Synced')
  const phone = await device(browser, cloud, errors, IPHONE_15_PRO, null)
  await expect((await signIn(phone, 'Sign in')).getByRole('status')).toContainText('Synced')
  await expect.poll(async () => Object.keys((await saved(phone)).days).length).toBe(3)

  const dlg = mac.getByRole('dialog', { name: 'Settings' })
  await dlg.getByRole('button', { name: 'Clear data' }).click()
  await dlg.getByRole('button', { name: 'Clear everything' }).click()
  await expect.poll(() => Object.keys(cloud.row(EMAIL)?.days ?? { x: 1 }).length, { timeout: 10_000 }).toBe(0)

  // The phone still holds the old days when it opens
  await phone.goto('/')
  await phone.reload()
  await expect.poll(async () => Object.keys((await saved(phone)).days).length, { timeout: 10_000 }).toBe(0)
  await mac.reload()
  await expect(h1(mac)).toBeVisible()
  for (const d of [cloud.row(EMAIL)!, await saved(phone), await saved(mac)]) {
    expect(Object.keys(d.days)).toHaveLength(0)
    expect(d.habits.some((h) => h.id === 'old')).toBe(false)
    expect(d.templates.weekend.length).toBeGreaterThan(0)
  }
  expect(errors).toEqual([])
})

test('ticks made on both devices at the same time all survive, and a tapped habit waits for the latest', async ({ browser }) => {
  const cloud = fakeSupabase()
  const errors: string[] = []
  const mac = await device(browser, cloud, errors, MAC, sample())
  await expect((await signIn(mac, 'Create account')).getByRole('status')).toContainText('Synced')
  const phone = await device(browser, cloud, errors, IPHONE_15_PRO, null)
  await expect((await signIn(phone, 'Sign in')).getByRole('status')).toContainText('Synced')
  await phone.goto('/')
  await expect(phone.getByRole('button', { name: 'Bunny Time done' })).toBeVisible()

  // The phone loses its connection and is ticked anyway; the Mac carries on
  await phone.context().setOffline(true)
  await phone.getByRole('button', { name: 'Bunny Time done' }).tap()
  await mac.goto('/')
  await mac.getByRole('button', { name: 'Reading done' }).click()
  await mac.getByRole('button', { name: 'Meds', exact: true }).click()
  await expect.poll(() => cloud.row(EMAIL)?.days[TODAY]?.habits.meds, { timeout: 10_000 }).toBe(true)
  await phone.context().setOffline(false)

  // Tapping the reminder on the phone: Meds is already ticked on the Mac, so nothing flips
  await phone.goto(`/?did=meds&on=${TODAY}`)
  await expect(phone.getByRole('status').filter({ hasText: 'Meds is already ticked' })).toBeVisible()
  const ticked = () => {
    const d = cloud.row(EMAIL)!.days[TODAY]
    return ['Bunny Time', 'Reading'].map((t) => d.statuses[d.blocks.find((b) => b.title === t)!.id])
  }
  await expect.poll(ticked, { timeout: 10_000 }).toEqual(['completed', 'completed'])
  await expect(mac.getByRole('button', { name: 'Bunny Time done' })).toHaveAttribute('aria-pressed', 'true')
  expect(cloud.row(EMAIL)!.days[TODAY].habits.meds).toBe(true)
  expect(errors).toEqual([])
})
