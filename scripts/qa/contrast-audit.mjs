// Contrast and tap-size sweep: every screen and dialog, phone and desktop, light and dark.
// Usage: npm run build && node scripts/qa/contrast-audit.mjs   → prints {} when nothing is wrong
import { chromium } from '@playwright/test'
import { spawn } from 'node:child_process'
const URL = 'http://127.0.0.1:4180'
const srv = spawn('node', ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4180', '--strictPort'], { stdio: 'ignore' })
process.on('exit', () => srv.kill())
for (let i = 0; i < 50 && !(await fetch(URL).catch(() => null)); i++) await new Promise((r) => setTimeout(r, 100))
const b = await chromium.launch({ channel: 'chrome' })
const SCAN = () => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1
  const g = cv.getContext('2d', { willReadFrequently: true }); const cache = new Map()
  const parse = (c) => { if (!c || c === 'transparent') return { r: 0, g: 0, b: 0, a: 0 }; if (cache.has(c)) return cache.get(c); g.clearRect(0, 0, 1, 1); g.fillStyle = '#000'; g.fillStyle = c; g.fillRect(0, 0, 1, 1); const d = g.getImageData(0, 0, 1, 1).data; const v = { r: d[0], g: d[1], b: d[2], a: d[3] / 255 }; cache.set(c, v); return v }
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
  const bgOf = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0) { layers.push(c); if (c.a >= 0.99) break } } let base = document.documentElement.dataset.theme === 'dark' ? { r: 11, g: 19, b: 17 } : { r: 255, g: 255, b: 255 }; for (const l of layers.reverse()) base = { r: l.r * l.a + base.r * (1 - l.a), g: l.g * l.a + base.g * (1 - l.a), b: l.b * l.a + base.b * (1 - l.a) }; return base }
  const ratio = (fg, bg) => { const f = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) }; const a = lum(f), c = lum(bg); return (Math.max(a, c) + 0.05) / (Math.min(a, c) + 0.05) }
  const out = []; const root = document.querySelector('dialog[open]') ?? document.body
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); const seen = new Set()
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const el = n.parentElement; if (!el || seen.has(el) || !n.textContent.trim()) continue; seen.add(el)
    const cs = getComputedStyle(el); if (!el.getBoundingClientRect().width || cs.visibility === 'hidden' || el.closest('[aria-hidden="true"],svg,.sr-only')) continue
    let op = 1; for (let e = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity); if (op < 0.5) continue
    const r = ratio(parse(cs.color), bgOf(el)); const big = parseFloat(cs.fontSize) >= 18.6 || (parseFloat(cs.fontSize) >= 14 && Number(cs.fontWeight) >= 700)
    if (r < (big ? 3 : 4.5)) out.push(`${r.toFixed(2)} "${n.textContent.trim().slice(0, 40)}"`)
  }
  for (const el of root.querySelectorAll('input:not([type=radio]):not([type=file]),textarea,select')) {
    if (!el.getBoundingClientRect().width) continue
    el.focus({ preventScroll: true }); const bg = bgOf(el)
    const r = ratio(parse(getComputedStyle(el).color), bg); const pr = ratio(parse(getComputedStyle(el, '::placeholder').color), bg)
    if (r < 4.5) out.push(`FIELD ${r.toFixed(2)} typed text [${el.getAttribute('aria-label') || el.placeholder || el.type}]`)
    if (el.placeholder && pr < 3) out.push(`FIELD ${pr.toFixed(2)} placeholder [${el.getAttribute('aria-label') || el.placeholder}]`)
    el.blur()
  }
  // Touch targets: anything you can press should be at least 44px tall (WCAG 2.5.5 / Calm UI)
  for (const el of root.querySelectorAll('button,a[href],input:not([type=hidden]),select,[role=radio],[role=tab],[role=switch],[role=checkbox]')) {
    const r = (el.matches('input[type=radio],input[type=file]') ? el.closest('label') : el).getBoundingClientRect(); if (!r.width || !r.height || el.disabled || el.closest('[aria-hidden="true"]')) continue
    if (r.height < 43.5 && !(el.tagName === 'A' && getComputedStyle(el).display === 'inline')) out.push(`TARGET ${Math.round(r.width)}x${Math.round(r.height)} [${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}]`)
  }
  return [...new Set(out)]
}
const report = {}
async function sweep(dev, viewport, scheme) {
  const ctx = await b.newContext({ viewport, colorScheme: scheme, serviceWorkers: 'block', timezoneId: 'Asia/Kolkata', ...(dev === 'phone' ? { isMobile: true, hasTouch: true } : {}) })
  const p = await ctx.newPage()
  await p.clock.setFixedTime(new Date('2026-12-18T17:40:00+05:30'))
  const scan = async (name) => {
    await p.waitForTimeout(250)
    const r = await p.evaluate(SCAN)
    if (r.length) report[`${dev}/${scheme}/${name}`] = r
  }
  const dialog = async (name, open) => {
    await open()
    await p.locator('dialog[open]').waitFor()
    await scan(name)
    await p.keyboard.press('Escape')
    await p.locator('dialog[open]').waitFor({ state: 'detached' })
  }
  const button = (name) => p.getByRole('button', { name }).first()
  // Three closed days to look at
  for (const d of ['2026-12-14', '2026-12-15', '2026-12-16']) {
    await p.goto(`${URL}/?close=${d}`)
    await p.locator('dialog[open]').waitFor()
    if (d === '2026-12-15') await scan('Close the day')
    await button('Save the day').click()
    await p.waitForTimeout(150)
  }
  await p.goto(`${URL}/`)
  await p.reload()
  await button('Bunny Time done').click()
  await scan('Day')
  await dialog('Block', () => button(/^Evening Sitting, /).click())
  await p.goto(`${URL}/#/day/2026-12-19`)
  await scan('Future day')
  await p.goto(`${URL}/#/week`)
  await scan('Week')
  await p.goto(`${URL}/#/plan`)
  await scan('Plan')
  await dialog('Area', () => button('Edit Work & Growth').click())
  await dialog('Habit', () => button('Add a habit').click())
  await dialog('Settings', () => button('Settings').click())
  await ctx.close()
}
await Promise.all(['light', 'dark'].flatMap((s) => [sweep('phone', { width: 393, height: 852 }, s), sweep('desktop', { width: 1440, height: 900 }, s)]))
console.log(JSON.stringify(report, null, 1))
await b.close()
srv.kill()
process.exit(Object.keys(report).length ? 1 : 0)
