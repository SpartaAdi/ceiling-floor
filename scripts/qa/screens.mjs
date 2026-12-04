// Screenshots of the main screens and sheets: phone + desktop, light + dark, demo data, fixed clock.
// Usage: node scripts/qa/screens.mjs   (needs `npx vite build` first) → test-results/screens/*.png
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
const OUT = 'test-results/screens'
mkdirSync(OUT, { recursive: true })
const srv = spawn('npx', ['vite', 'preview', '--port', '4180', '--strictPort', '--host', '127.0.0.1'], { stdio: 'ignore' })
process.on('exit', () => srv.kill())
await new Promise((r) => setTimeout(r, 2500))
const b = await chromium.launch({ channel: 'chrome' })
const devices = {
  phone: { viewport: { width: 393, height: 852 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
}
const runs = [['phone', 'light'], ['phone', 'dark'], ['desktop', 'light'], ['desktop', 'dark']]
for (const [dev, scheme] of runs) {
  const ctx = await b.newContext({ ...devices[dev], colorScheme: scheme, serviceWorkers: 'block' })
  const p = await ctx.newPage()
  await p.clock.install({ time: new Date('2026-12-04T19:40:00+05:30') })
  await p.goto('http://127.0.0.1:4180/')
  await p.getByRole('heading', { level: 1 }).waitFor()
  const nav = async (name) => {
    await p.mouse.wheel(0, -5000); await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300) // the phone tab bar hides while scrolled down
    const bar = p.getByRole('navigation', { name: 'Main' }).first()
    if (dev === 'phone' && ['Routine', 'Settings'].includes(name)) {
      await bar.getByRole('button', { name: 'More' }).click()
      await p.getByRole('dialog', { name: 'More' }).getByRole('button', { name: new RegExp('^' + name) }).click()
    } else await bar.getByRole('button', { name: new RegExp('^' + name) }).click()
    await p.waitForTimeout(500)
    await p.evaluate(() => scrollTo(0, 0))
  }
  // Theme follows the app setting: set it explicitly
  await nav('Settings')
  await p.getByRole('main').getByRole('radio', { name: scheme === 'dark' ? 'Dark' : 'Light' }).first().click().catch(() => {})
  await p.getByRole('button', { name: /Load 6-Week Demo Data/ }).click()
  await p.waitForTimeout(1500)
  await nav('Today')
  // A few real ticks today so the score card has something to show
  for (const t of ['Morning Reset', 'Yoga & Mind', 'Gym Prep', 'Shake & Bath', 'Morning Sitting']) {
    await p.getByRole('list', { name: 'Timeline' }).getByRole('button', { name: `${t} done` }).click()
    const ask = p.getByRole('dialog', { name: 'How much did you get done?' })
    if (await ask.waitFor({ timeout: 600 }).then(() => true, () => false)) await ask.getByRole('button', { name: /^All of it/ }).click()
  }
  await p.getByRole('button', { name: 'Hide for now' }).click().catch(() => {})
  await p.evaluate(() => scrollTo(0, 0))
  await p.waitForTimeout(400)
  const shot = async (name, full = false) => (await p.clock.runFor(6000), p.screenshot({ path: `${OUT}/${dev}-${scheme}-${name}.png`, fullPage: full }))
  await shot('today', dev === 'desktop')
  if (dev === 'phone') {
    await p.evaluate(() => scrollTo(0, 900)); await p.waitForTimeout(300); await shot('today-2')
    await p.evaluate(() => scrollTo(0, 1800)); await p.waitForTimeout(300); await shot('today-3')
    await p.evaluate(() => scrollTo(0, 0))
  }
  const sheet = async (name, open) => { await open(); await p.waitForTimeout(450); await shot(name); await p.keyboard.press('Escape'); await p.waitForTimeout(300) }
  const card = p.getByRole('region', { name: 'Day score' })
  await sheet('score-sheet', () => card.getByRole('button', { name: /Open breakdown/ }).click())
  await sheet('day-options', () => card.getByRole('button', { name: 'Day options' }).click())
  await sheet('progress', () => p.getByRole('button', { name: /Open progress/ }).first().click())
  await sheet('how-much', () => p.getByRole('list', { name: 'Timeline' }).getByRole('button', { name: 'Evening Sitting done' }).click())
  if (dev === 'phone') {
    await p.getByRole('region', { name: 'Diet' }).getByRole('button', { name: /^Meals/ }).click()
    await p.getByRole('region', { name: 'Diet' }).scrollIntoViewIfNeeded(); await p.waitForTimeout(300); await shot('diet-open')
  }
  for (const s of ['Dashboard', 'Review', 'Settings']) { await nav(s); await shot(s.toLowerCase(), dev === 'desktop') }
  await nav('Routine')
  for (const t of ['Weekday', 'Weekend']) {
    await p.getByRole('tab', { name: t, exact: true }).click(); await p.waitForTimeout(250)
    await shot(`routine-${t.toLowerCase().replace(' ', '-')}`, dev === 'desktop')
  }
  await ctx.close()
}
await b.close()
srv.kill()
console.log('done')
