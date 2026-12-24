import { expect, test } from '@playwright/test'
import { setMinutes } from '../src/lib/dayLogic.ts'
import { createDefaultData } from '../src/data/defaults.ts'
import { fifteen, blockId, closed, day, h1, noSideScroll, open, sample } from './fixtures.ts'

function fiveWeeks() {
  const d = sample()
  for (const w of [1, 2, 3, 4])
    for (let i = 0; i < 5; i++) {
      const date = day(-4 - 7 * w + i)
      closed(d, date)
      setMinutes(d, date, blockId(d, date, 'Bunny Time'), 180)
    }
  return d
}

test('the week answers: how is it going, better or worse, and where', async ({ page }) => {
  const errors = await open(page, fiveWeeks(), '/#/week')
  await expect(h1(page)).toHaveText('You are slipping')
  await expect(page.getByRole('region', { name: 'Family & Rest' })).toContainText('Slipping')
  await expect(page.getByRole('row', { name: /Productive days/ }).getByRole('cell')).toHaveText(['5 of 7', '5 of 7', '5 of 7', '5 of 7', '2 of 4'])
  await expect(page.getByRole('row', { name: /Balanced days/ }).getByRole('cell').last()).toHaveText('2 of 4')
  await expect(page.getByText('One thing to change')).toBeVisible()
  await expect(page.getByText(/Family & Rest is .* a day short/)).toBeVisible()
  await noSideScroll(page)
  await page.getByRole('link', { name: /^Tue 15/ }).click()
  await expect(page.getByRole('heading', { name: 'Tuesday 15 December' })).toBeVisible()
  await page.goBack()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('link', { name: /^Mon 7/ })).toBeVisible()
  await page.getByRole('link', { name: 'Adjust routine' }).click()
  await expect(page.getByRole('link', { name: 'Plan', exact: true })).toHaveAttribute('aria-current', 'page')
  expect(errors).toEqual([])
})

test('with one week of data it says so instead of inventing a trend, and shows where the time went', async ({ page }) => {
  await open(page, sample(), '/#/week')
  await expect(page.getByRole('navigation', { name: 'Week', exact: true })).toContainText('14 to 20 December')
  await expect(page.getByRole('link', { name: /^Sat 19/ })).toContainText('Planned')
  const went = page.getByRole('region', { name: 'Where your time went' })
  await expect(went).toContainText('An average closed day')
  await expect(went.getByRole('listitem').filter({ hasText: 'Office' })).toContainText('6h')
  await expect(h1(page)).toHaveText('Not enough days yet')
  await expect(page.getByText(/Slipping|Improving/)).toHaveCount(0)
})

test('an empty week is calm', async ({ page }) => {
  await open(page, createDefaultData(), '/#/week')
  await expect(h1(page)).toHaveText('Not enough days yet')
  await expect(page.getByText('NaN')).toHaveCount(0)
  await expect(page.getByText('Where your time went')).toHaveCount(0)
  await page.getByRole('link', { name: 'Earlier week' }).click()
  await expect(page.getByRole('navigation', { name: 'Week', exact: true })).toContainText('7 to 13 December')
  await page.getByRole('link', { name: 'This week' }).click()
  await expect(page.getByRole('navigation', { name: 'Week', exact: true })).toContainText('14 to 20 December')
})

test('a block you keep skipping gets a suggestion', async ({ page }) => {
  const d = fiveWeeks()
  for (const n of [-7, -8, -9, -10, -11, -4, -3, -2]) setMinutes(d, day(n), blockId(d, day(n), 'Reading'), null)
  await open(page, d, '/#/week')
  await expect(page.getByText('You kept Reading 2 of the last 10 times. Move it, shorten it or drop it.')).toBeVisible()
})

test('every part of where your time went is in the bar and has its mark next to its name', async ({ page }) => {
  await open(page, fifteen(), '/#/week')
  const went = page.getByRole('region', { name: 'Where your time went' })
  const items = went.getByRole('listitem')
  await expect(items.last()).toContainText('Everything else')
  const at = await went.evaluate((s) => ({
    bar: [...s.querySelectorAll('.stack i')].map((i) => getComputedStyle(i).position),
    marks: [...s.querySelectorAll('li')].map((li) => Math.round(li.querySelector('i')!.getBoundingClientRect().left - li.getBoundingClientRect().left)),
  }))
  expect(new Set(at.bar)).toEqual(new Set(['static']))
  expect(new Set(at.marks)).toEqual(new Set([0]))
})
