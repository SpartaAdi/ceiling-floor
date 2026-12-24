import { expect, test, type Browser, type Page } from '@playwright/test'
import { IPHONE_15_PRO } from '../playwright.config.ts'
import { fakeSupabase } from './fakeSupabase.ts'
import { blockId, day, fifteen, h1, NOW, open, row, sample, saved, TODAY, unfold } from './fixtures.ts'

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
    await row(mac, title).evaluate((e) => e.scrollIntoView({ block: 'center' })) // near the edge the page scrolls on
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

test('Gemini writes tomorrow’s tip from your note, on both devices; the day stays closed and undo still works', async ({ browser }) => {
  const cloud = fakeSupabase()
  const errors: string[] = []
  const mac = await device(browser, cloud, errors, MAC, sample())
  const dlg = await signIn(mac, 'Create account')
  await expect(dlg.getByRole('status')).toContainText('Synced')
  await expect(dlg.getByRole('switch', { name: 'Use Gemini' })).toBeChecked()
  await dlg.getByRole('button', { name: 'Close', exact: true }).click()
  let note: string | undefined
  cloud.coach.answer = (q, state) => {
    note = state.days[q.date]?.note // it has the note already: synced before asking
    return { text: 'A late call cost you Gym. Today at 6:30 am, leave before you open mail.' }
  }
  await mac.goto('/?close=today')
  const close = mac.getByRole('dialog', { name: 'Close the day' })
  await close.getByRole('button', { name: 'Gym', exact: true }).click()
  await close.getByLabel('Your feedback').fill('Late call')
  await close.getByRole('button', { name: 'Save the day' }).click()
  await expect.poll(async () => (await saved(mac)).days[TODAY].next?.text).toContain('A late call cost you Gym')
  expect(note).toBe('Late call')
  expect(cloud.coach.asked).toMatchObject([{ kind: 'tip', date: TODAY }])
  await expect(mac.getByRole('button', { name: 'Undo' })).toBeVisible()
  await expect.poll(() => cloud.row(EMAIL)?.days[TODAY]?.next?.text, { timeout: 10_000 }).toContain('A late call')

  const phone = await device(browser, cloud, errors, IPHONE_15_PRO, null)
  const p = await signIn(phone, 'Sign in')
  await expect(p.getByRole('status')).toContainText('Synced')
  await phone.clock.setFixedTime(new Date(`${day(1)}T07:00:00+05:30`))
  await phone.goto('/')
  await phone.reload()
  await expect(phone.getByRole('region', { name: 'Tip for today' })).toContainText('A late call cost you Gym.')

  // Last night belongs in today's tip: saving it brings a new one
  let slept: unknown
  cloud.coach.answer = (_q, state) => {
    slept = state.days[day(1)]?.sleep
    return { text: 'You slept 5h 30m after a late call. Today, do the first block at half effort.' }
  }
  const night = phone.getByRole('region', { name: 'Last night' })
  await night.getByLabel('Slept at').fill('01:00')
  await night.getByLabel('Woke at').fill('06:30')
  await night.getByRole('button', { name: 'Save' }).tap()
  await expect(phone.getByRole('region', { name: 'Tip for today' })).toContainText('You slept 5h 30m after a late call.')
  expect(slept).toEqual({ bed: '01:00', wake: '06:30' })
  expect(errors).toEqual([])
})

test('what Gemini learns about you shows in Week on both devices, and one tap takes a wrong line out for good', async ({ browser }) => {
  const cloud = fakeSupabase()
  const errors: string[] = []
  const mac = await device(browser, cloud, errors, MAC, sample())
  const dlg = await signIn(mac, 'Create account')
  await expect(dlg.getByRole('status')).toContainText('Synced')
  await dlg.getByRole('button', { name: 'Close', exact: true }).click()
  const film = { id: '', kind: 'trap', text: 'A film after 11 pm costs you the next Gym', days: [TODAY, day(-2), '2020-01-01'] }
  const side = { id: '', kind: 'about', text: 'Your side project takes the evenings', days: [TODAY] }
  cloud.coach.answer = () => ({ patterns: [film, side], text: 'The film cost you Gym. Today at 9:00 pm, choose one episode and set an alarm for its end.' })
  await mac.goto('/?close=today')
  const close = mac.getByRole('dialog', { name: 'Close the day' })
  await close.getByLabel('Your feedback').fill('Watched a film until 1')
  await close.getByRole('button', { name: 'Save the day' }).click()
  await expect.poll(async () => (await saved(mac)).days[TODAY].next?.text).toContain('The film cost you Gym')
  await expect.poll(() => cloud.row(EMAIL)?.days[TODAY]?.knows?.patterns.length, { timeout: 10_000 }).toBe(2)

  const phone = await device(browser, cloud, errors, IPHONE_15_PRO, null)
  const p = await signIn(phone, 'Sign in')
  await expect(p.getByRole('status')).toContainText('Synced')
  await phone.goto('/#/week')
  await phone.reload()
  const knows = phone.getByRole('region', { name: 'What your coach knows about you' })
  await expect(knows).toContainText('Seen on 2 days, last on 18 Dec') // the day that never was does not count
  await expect(knows).toContainText('Your side project takes the evenings')
  await knows.getByRole('button', { name: `Not true: ${film.text}` }).tap()
  await expect(knows).not.toContainText(film.text)

  // Gemini hears it, and cannot bring it back
  await expect.poll(() => cloud.row(EMAIL)?.days[TODAY]?.knows?.notTrue, { timeout: 10_000 }).toEqual([film.text])
  await mac.goto('/')
  await mac.reload()
  const box = mac.getByRole('region', { name: 'Your feedback' })
  await box.getByRole('textbox').fill('One more thing')
  cloud.coach.answer = () => ({ patterns: [film], text: 'Tomorrow is a new day, and Gym is at 6:30 am. Put your shoes at the door tonight.' })
  await box.getByRole('button', { name: 'Send to your coach' }).click()
  await expect.poll(async () => (await saved(mac)).days[TODAY].next?.text).toContain('shoes at the door')
  expect((await saved(mac)).days[TODAY].knows).toMatchObject({ patterns: [{ text: side.text }], notTrue: [film.text] })
  expect(errors).toEqual([])
})

test('feedback during the day rewrites today’s tip; when Gemini is busy it says so and keeps your words', async ({ browser }) => {
  const cloud = fakeSupabase()
  const errors: string[] = []
  const mac = await device(browser, cloud, errors, MAC, sample())
  const dlg = await signIn(mac, 'Create account')
  await expect(dlg.getByRole('status')).toContainText('Synced')
  await dlg.getByRole('button', { name: 'Close', exact: true }).click()
  await mac.goto('/')
  const box = mac.getByRole('region', { name: 'Your feedback' }).getByRole('textbox')
  const tip = mac.getByRole('region', { name: 'Tip for today' })
  let heard: string | undefined
  cloud.coach.answer = () => undefined
  await box.fill('Office runs until nine tonight')
  await mac.getByRole('button', { name: 'Send to your coach' }).click()
  await expect(mac.getByText('Gemini is busy and reads it later')).toBeVisible()
  await expect(box).toHaveValue('Office runs until nine tonight')

  cloud.coach.answer = (_q, state) => {
    heard = state.days[TODAY]?.note
    return { text: 'Nine at the office leaves no room for a full Evening Sitting. Do 20 minutes of it at 9:30 pm and drop the rest without guilt.' }
  }
  await box.fill('Office runs until nine tonight, big release')
  await mac.getByRole('button', { name: 'Send to your coach' }).click()
  await expect(tip).toContainText('Nine at the office leaves no room')
  await expect(tip).toContainText('Tip for today')
  expect(heard).toBe('Office runs until nine tonight, big release')
  expect(cloud.coach.asked.at(-1)).toMatchObject({ kind: 'tip', date: day(-1), now: 1060 })
  expect((await saved(mac)).days[TODAY].confirmed).toBeUndefined()
  expect(errors).toEqual([])
})

test('a tip that did not arrive at night is asked for once more in the morning', async ({ browser }) => {
  const cloud = fakeSupabase()
  const errors: string[] = []
  const mac = await device(browser, cloud, errors, MAC, sample())
  const dlg = await signIn(mac, 'Create account')
  await expect(dlg.getByRole('status')).toContainText('Synced')
  cloud.coach.answer = () => undefined // the phone was locked, or Gemini was busy
  await mac.goto('/?close=today')
  await mac.getByRole('dialog', { name: 'Close the day' }).getByLabel('Your feedback').fill('Late call')
  await mac.getByRole('button', { name: 'Save the day' }).click()
  await expect.poll(() => cloud.coach.asked.length).toBe(1)
  cloud.coach.answer = () => ({ text: 'A late call cost you the evening. Today, end the last call at 6:00 pm.' })
  await mac.clock.setFixedTime(new Date(`${day(1)}T07:00:00+05:30`))
  await mac.goto('/')
  await mac.reload()
  await expect(mac.getByRole('region', { name: 'Tip for today' })).toContainText('A late call cost you the evening.')
  await mac.reload()
  await expect(mac.getByRole('region', { name: 'Tip for today' })).toContainText('A late call cost you the evening.')
  expect(cloud.coach.asked).toMatchObject([{ date: TODAY }, { date: TODAY }])
})

test('a tip Gemini was too busy for after you added your sleep comes the next time you open the app', async ({ browser }) => {
  const cloud = fakeSupabase()
  const errors: string[] = []
  const mac = await device(browser, cloud, errors, MAC, sample())
  const dlg = await signIn(mac, 'Create account')
  await expect(dlg.getByRole('status')).toContainText('Synced')
  cloud.coach.answer = () => undefined
  await mac.goto('/?close=today')
  await mac.getByRole('button', { name: 'Save the day' }).click()
  await expect.poll(() => cloud.coach.asked.length).toBe(1)
  await mac.clock.setFixedTime(new Date(`${day(1)}T07:00:00+05:30`))
  await mac.goto('/')
  await mac.reload()
  await mac.getByRole('region', { name: 'Last night' }).getByRole('button', { name: 'Save' }).click()
  await expect.poll(() => cloud.coach.asked.length).toBe(2)
  cloud.coach.answer = () => ({ text: 'You slept well. Today, start the first block on the minute and tick it.' })
  await mac.reload()
  await expect(mac.getByRole('region', { name: 'Tip for today' })).toContainText('You slept well.')
  expect(cloud.coach.asked).toHaveLength(3)
})

test('Gemini’s routine is used only when it is sound; its own rules step in otherwise', async ({ browser }) => {
  const cloud = fakeSupabase()
  const errors: string[] = []
  const mac = await device(browser, cloud, errors, MAC, fifteen())
  const dlg = await signIn(mac, 'Create account')
  await expect(dlg.getByRole('status')).toContainText('Synced')
  await dlg.getByRole('button', { name: 'Close', exact: true }).click()
  const answer = (end: string) => (_q: unknown, state: ReturnType<typeof sample>) => ({
    wake: '05:00', bed: '22:00',
    blocks: state.templates.weekday.map((b) => ({ id: b.id, title: b.title, area: '', start: b.start, end: b.title === 'Evening Sitting' ? end : b.end, why: b.title === 'Evening Sitting' ? 'You wrote that evenings are for family.' : '' })),
  })
  const review = mac.getByRole('dialog', { name: 'Routine review' })
  cloud.coach.answer = answer('20:00')
  await mac.getByRole('button', { name: 'See the review' }).click()
  await expect(review).toContainText('You wrote that evenings are for family.')
  await expect(review).toContainText('Written by Gemini')

  // Your answer reaches it before it is asked again; an overlap in its next version is refused
  let heard: unknown
  cloud.coach.answer = (q, state) => {
    heard = state.settings.coach?.answers?.map((a) => a.text)
    return answer('21:20')(q, state)
  }
  await review.getByRole('button', { name: /^Evening Sitting/ }).click()
  await review.getByLabel('In your own words').fill('Mondays are full')
  await review.getByRole('button', { name: 'Another version' }).click()
  await expect(review).toContainText('Shorter is easier to keep.')
  await expect(review).toContainText('it did not answer this time')
  expect(heard).toEqual(['Mondays are full'])

  // Not reachable at all: the review still opens
  await review.getByRole('button', { name: 'Close', exact: true }).click()
  cloud.coach.answer = () => undefined
  await mac.getByRole('button', { name: 'See the review' }).click()
  await expect(review.getByRole('button', { name: 'Use this routine' })).toBeVisible()
  expect(blockId(await saved(mac), day(-1), 'Gym')).toBeTruthy()
  expect(errors).toEqual([])
})
