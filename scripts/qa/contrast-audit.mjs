// QA sweep: every screen + sheet, phone & desktop, dark & light. Flags text,
// focused fields and placeholders below WCAG AA contrast. Usage: node scripts/qa/contrast-audit.mjs
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
const srv = spawn('npx', ['vite', '--port', '5199', '--strictPort'], { stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 2500))
const b = await chromium.launch({ channel: 'chrome' })
process.on('exit', () => srv.kill())
process.on('uncaughtException', (e) => { console.error(e); srv.kill(); process.exit(1) })
const SCAN = () => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1
  const g = cv.getContext('2d', { willReadFrequently: true }); const cache = new Map()
  const parse = (c) => { if (!c || c === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }; if (cache.has(c)) return cache.get(c); g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; const v = { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }; cache.set(c, v); return v }
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const bgOf = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0) { layers.push(c); if (c.a >= 0.99) break } } let base = document.documentElement.classList.contains('dark') ? { r: 18, g: 17, b: 16 } : { r: 250, g: 250, b: 249 }; for (const l of layers.reverse()) base = { r: l.r * l.a + base.r * (1 - l.a), g: l.g * l.a + base.g * (1 - l.a), b: l.b * l.a + base.b * (1 - l.a) }; return base }
  const ratio = (fg, bg) => { const f = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) }; const a = lum(f), c = lum(bg); return (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05) }
  const out = []; const root = document.querySelector('[role=dialog]') ?? document.body
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const seen = new Set()
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const el = n.parentElement; if (!el || seen.has(el) || !n.textContent.trim()) continue; seen.add(el)
    const cs = getComputedStyle(el); if (!el.getBoundingClientRect().width || cs.visibility === 'hidden' || el.closest('[aria-hidden="true"],svg,.sr-only')) continue
    let op = 1; for (let e = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity); if (op < 0.5) continue
    const r = ratio(parse(cs.color), bgOf(el)); const big = parseFloat(cs.fontSize) >= 18.6 || (parseFloat(cs.fontSize) >= 14 && Number(cs.fontWeight) >= 700)
    if (r < (big ? 3 : 4.5)) out.push(`${r.toFixed(2)} "${n.textContent.trim().slice(0, 40)}"`)
  }
  for (const el of root.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]),textarea,select')) {
    if (!el.getBoundingClientRect().width) continue
    el.focus({ preventScroll: true }); const bg = bgOf(el)
    const r = ratio(parse(getComputedStyle(el).color), bg); const pr = ratio(parse(getComputedStyle(el, '::placeholder').color), bg)
    if (r < 4.5) out.push(`FIELD ${r.toFixed(2)} typed text [${el.getAttribute('aria-label') || el.placeholder || el.type}]`)
    if (el.placeholder && pr < 3) out.push(`FIELD ${pr.toFixed(2)} placeholder [${el.getAttribute('aria-label') || el.placeholder}]`)
    el.blur()
  }
  // Touch targets: anything you can press should be at least 44px tall (WCAG 2.5.5 / Calm UI)
  for (const el of root.querySelectorAll('button,a[href],input:not([type=hidden]),select,[role=radio],[role=tab],[role=switch],[role=checkbox]')) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height || el.disabled || el.closest('[aria-hidden="true"]')) continue
    if (r.height < 43.5 && !(el.tagName === 'A' && getComputedStyle(el).display === 'inline')) out.push(`TARGET ${Math.round(r.width)}x${Math.round(r.height)} [${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}]`)
  }
  return [...new Set(out)]
}
const report = {}
for (const [dev, vp] of [['phone', { width: 393, height: 852 }], ['desktop', { width: 1440, height: 900 }]])
  for (const scheme of ['dark', 'light']) {
    const ctx = await b.newContext({ viewport: vp, colorScheme: scheme, ...(dev === 'phone' ? { isMobile: true, hasTouch: true } : {}) })
    const p = await ctx.newPage()
    await p.clock.install({ time: new Date('2026-12-01T14:10:00+05:30') })
    await p.goto('http://localhost:5199/'); await p.waitForTimeout(700)
    const click = (loc) => loc.first().evaluate((el) => el.click())
    const go = async (name) => {
      const bar = p.getByRole('navigation', { name: 'Main' })
      if (dev === 'phone' && ['Routine', 'Settings'].includes(name)) { await click(bar.getByRole('button', { name: 'More' })); await p.waitForTimeout(300); await click(p.getByRole('dialog', { name: 'More' }).getByRole('button', { name: new RegExp('^' + name) })) }
      else await click(bar.getByRole('button', { name: new RegExp('^' + name) }))
      await p.waitForTimeout(600); await p.evaluate(() => scrollTo(0, 0))
    }
    await go('Settings'); await click(p.getByRole('button', { name: /Load 6-Week Demo Data/ })); await p.waitForTimeout(3200)
    const scan = async (label) => { const r = await p.evaluate(SCAN); if (r.length) report[`${dev}/${scheme}/${label}`] = r }
    const sheet = async (label, open) => { try { await open(); await p.waitForTimeout(500); await scan(label); await p.keyboard.press('Escape'); await p.waitForTimeout(400) } catch (e) { report[`${dev}/${scheme}/${label}`] = ['COULD NOT OPEN ' + e.message.split('\n')[0]] } }
    for (const s of ['Today', 'Dashboard', 'Goals', 'Review', 'Routine', 'Settings']) { await go(s); await scan(s) }
    await go('Today')
    await sheet('BlockSheet', async () => { await click(p.getByRole('button', { name: 'Adjust Office' })); await p.waitForTimeout(300); await click(p.getByRole('dialog').getByRole('button', { name: 'Extend 1h' })) })
    await sheet('EditDay', () => click(p.getByRole('button', { name: 'Edit day' })))
    await sheet('ScoreSheet', () => click(p.getByRole('region', { name: 'Day score' }).getByRole('button', { name: /Open breakdown/ })))
    await sheet('DayOptions', () => click(p.getByRole('button', { name: 'Day options' })))
    await sheet('Progress', () => click(p.getByRole('button', { name: /Open progress/ })))
    await sheet('HowMuch', () => click(p.getByRole('button', { name: 'Evening Sitting done' })))
    await click(p.getByRole('region', { name: 'Diet' }).getByRole('button', { name: /^Meals/ })); await p.waitForTimeout(300)
    await click(p.getByRole('button', { name: /^Check-in and time invested/ })); await p.waitForTimeout(300); await scan('TodayExpanded')
    await sheet('QuickAdd', () => click(p.getByRole('button', { name: 'Add a block', exact: true })))
    await sheet('LogFood', () => click(p.getByRole('button', { name: 'Log food', exact: true })))
    await click(p.getByRole('button', { name: 'Day options' })); await p.waitForTimeout(300); await click(p.getByRole('dialog').getByRole('button', { name: /^Doesn't count/ })); await p.waitForTimeout(400); await scan('TodayTravel')
    await click(p.getByRole('region', { name: 'Day score' }).getByRole('button', { name: 'Change' })); await p.waitForTimeout(300); await click(p.getByRole('dialog').getByRole('button', { name: /^Doesn't count/ })); await p.waitForTimeout(400)
    await sheet('CheckinNote', () => click(p.getByRole('button', { name: /^Something positive today/ })))
    await go('Review')
    await sheet('ReviewNote', () => click(p.getByRole('button', { name: /^What went well\?/ })))
    await go('Dashboard')
    await sheet('Customize', () => click(p.getByRole('button', { name: 'Customize' })))
    await sheet('DayPeek', () => click(p.locator('[data-widget="calendar"] button[aria-label^="2026-12-01"]')))
    await sheet('Search', async () => { await p.keyboard.press('Meta+k'); await p.waitForTimeout(200); await p.keyboard.type('gym') })
    await go('Goals')
    await sheet('NewGoal', () => click(p.getByRole('button', { name: /New goal/ })))
    await go('Routine')
    await sheet('EditBlock', () => click(p.getByRole('button', { name: /^Edit / })))
    await click(p.getByRole('tab', { name: 'Life areas' })); await p.waitForTimeout(400); await scan('LifeAreas')
    await sheet('EditArea', () => click(p.getByRole('button', { name: 'Edit Work & Growth' })))
    await sheet('NewArea', () => click(p.getByRole('button', { name: 'Add life area' })))
    await ctx.close()
  }
console.log(JSON.stringify(report, null, 1))
await b.close(); srv.kill()
