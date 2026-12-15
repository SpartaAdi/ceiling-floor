import { NOT_COUNTED, dayOption, essentials, expect, markDone, moveClock, nav, openAt, openMeals, scoreCard, test, timeline, weekBar } from './fixtures'

// Wed 18 Nov 2026 is a weekday
test('real-time focus and catch-up', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T21:05:00')
  await expect(page.getByRole('heading', { name: 'Today', exact: true })).toBeVisible()

  // NOW block + Now/Next card
  const nowRow = timeline(page).locator('li[data-now]')
  await expect(nowRow).toContainText('Night Care')
  await expect(nowRow).toContainText(/now/i)
  await expect(nowRow).toContainText('9:00PM')
  await expect(timeline(page).locator('li').last()).toContainText('9:30PM10:00PMReading') // Sleep is a yes/no check, not a block
  const now = page.getByRole('region', { name: 'Now and next' })
  await expect(now).toContainText('Night Care')
  await expect(now).toContainText('9:00 PM – 9:30 PM')
  await expect(now).toContainText('25m left')
  await expect(now).toContainText('Reading')

  // Earlier today: 11 past blocks unlogged
  const catchUp = page.getByRole('region', { name: 'Earlier today' })
  await expect(catchUp).toContainText('11 unlogged')
  // Shows the 3 most recent; the rest are one tap away
  await expect(catchUp.getByRole('listitem')).toHaveCount(3)
  await catchUp.getByRole('button', { name: 'Show all 11' }).click()
  await expect(catchUp.getByRole('listitem')).toHaveCount(11)
  await catchUp.getByRole('button', { name: 'Morning Reset missed' }).click()
  await expect(catchUp).toContainText('10 unlogged')
  await catchUp.getByRole('button', { name: 'Mark all done' }).click()
  await expect(catchUp).toBeHidden()

  // No Night Care pills any more; Triphala's old 7:30 PM nudge is now a reminder time
  await expect(page.getByRole('group', { name: 'Still open habits' })).toHaveCount(0)
  await essentials(page).getByRole('button', { name: /^Meds/ }).click()
  await expect(essentials(page).getByRole('button', { name: /^Meds/ })).toHaveAttribute('aria-pressed', 'true')

  // The day scores itself from the ticks; today only counts once it's over
  await expect(scoreCard(page)).toContainText('On track for Productive')
  await expect(weekBar(page)).toContainText('0/5 productive')
})

test('Earlier today: mark all missed in one click', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T10:00:00') // 5 blocks have ended by 10:00 AM
  const card = page.getByRole('region', { name: 'Earlier today' })
  await expect(card).toContainText('5 unlogged')
  await card.getByRole('button', { name: 'Mark all missed' }).click()
  await expect(card).toBeHidden()
  for (const t of ['Morning Reset', 'Yoga & Mind', 'Gym Prep', 'Gym', 'Shake & Bath'])
    await expect(timeline(page).getByRole('button', { name: `${t} missed` })).toHaveAttribute('aria-pressed', 'true')
  await expect(timeline(page).getByRole('button', { name: 'Morning Sitting missed' })).toHaveAttribute('aria-pressed', 'false')
  // Nothing is assumed done: blocks still ahead count only once ticked
  await expect(scoreCard(page)).toContainText('70 points to Productive')
  await expect(timeline(page).getByRole('button', { name: 'Morning Sitting done' })).toHaveAttribute('aria-pressed', 'false')
})

test('Earlier today: hide is clearly separate and logs nothing', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T10:00:00')
  const card = page.getByRole('region', { name: 'Earlier today' })
  await card.getByRole('button', { name: 'Hide for now' }).click()
  await expect(card).toBeHidden()
  await expect(timeline(page).getByRole('button', { name: 'Gym missed' })).toHaveAttribute('aria-pressed', 'false')
  await expect(timeline(page).getByRole('button', { name: 'Gym done' })).toHaveAttribute('aria-pressed', 'false')
})

test('score builds as you tick: partial time on long blocks, misses, light day', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T10:00:00')
  const areas = scoreCard(page).getByRole('list', { name: 'Scored areas' })
  await expect(scoreCard(page)).toContainText('Day not started')
  await expect(areas.getByRole('listitem')).toHaveText([/^Work & Growth/, /^Fitness & Care/, /^Family & Chill/])

  // Short block: one tap
  await markDone(page, 'Reading')
  await expect(areas.getByRole('listitem').first()).toContainText('30m/2h')

  // Long block: asks how much you did
  await timeline(page).getByRole('button', { name: 'Evening Sitting done' }).click()
  const ask = page.getByRole('dialog', { name: 'How much did you get done?' })
  await expect(ask).toContainText('Evening Sitting • planned 1h 30m')
  await expect(ask.getByRole('group', { name: 'Part of it' }).getByRole('button')).toHaveText(['1h', '30m', 'Other'])
  await ask.getByRole('button', { name: '1h', exact: true }).click()
  await expect(ask).toBeHidden()
  await expect(areas.getByRole('listitem').first()).toContainText('1h 30m/2h')
  await expect(timeline(page).locator('li', { hasText: 'Evening Sitting' })).toContainText('1h of 1h 30m done')
  // Other: type the minutes
  await timeline(page).getByRole('button', { name: 'Evening Sitting done' }).click()
  await ask.getByRole('button', { name: 'Other' }).click()
  await ask.getByRole('textbox', { name: 'Minutes done' }).fill('45')
  await ask.getByRole('button', { name: 'Save time' }).click()
  await expect(areas.getByRole('listitem').first()).toContainText('1h 15m/2h')

  // Red-tick it instead
  await timeline(page).getByRole('button', { name: 'Reading missed' }).click()
  await expect(timeline(page).getByRole('heading', { name: 'Reading' })).toHaveClass(/line-through/)
  await expect(areas.getByRole('listitem').first()).toContainText('45m/2h')

  // Breakdown sheet
  await scoreCard(page).getByRole('button', { name: /^Score \d+ • .* • Open breakdown/ }).click()
  const sheet = page.getByRole('dialog', { name: /^Day score • \d+/ })
  await expect(sheet).toContainText('Time • 45m of 2h+15')
  await expect(sheet).toContainText('Productive at 70 points')
  await page.keyboard.press('Escape')

  // One usual routine, no light toggle
  await expect(page.getByText('Weekday • 13 blocks')).toBeVisible()
  await expect(scoreCard(page).getByRole('radio')).toHaveCount(0)
})

test('day navigation, past-day editing and week strip', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T12:00:00')
  await markDone(page, 'Reading') // tracking starts today
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Tuesday')
  await expect(page.getByRole('region', { name: 'Now and next' })).toBeHidden()
  await markDone(page, 'Reading')
  await expect(scoreCard(page)).toContainText('Not productive')

  await page.keyboard.press('t')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Today')
  await expect(weekBar(page).getByRole('listitem', { name: /^Tuesday, 17 Nov • Not productive • score \d+/ })).toBeVisible()
  // future days open in planning mode
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Thursday')
  await expect(page.getByRole('heading', { name: 'Plan this day' })).toBeVisible()
  await page.keyboard.press('t')

  await weekBar(page).getByRole('listitem', { name: /^Monday/ }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Monday')
})

test('Green → Amber week health with live forecast; your verdict wins', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-20T20:00:00') // Friday
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Monday')
  for (let i = 0; i < 4; i++) {
    await scoreCard(page).getByRole('button', { name: /Open breakdown/ }).click()
    const sheet = page.getByRole('dialog', { name: /^Day score/ })
    await sheet.getByRole('radiogroup', { name: 'Day result' }).getByRole('radio', { name: 'Productive', exact: true }).click()
    await expect(sheet).toContainText('Back to automatic (Missed)')
    await page.keyboard.press('Escape')
    await page.keyboard.press('ArrowRight')
  }
  await expect(weekBar(page)).toContainText('4/5 productive')
  await expect(weekBar(page)).toContainText('Green week possible')
  await expect(weekBar(page)).toContainText('1 more productive day for Green')

  // Friday ends with nothing ticked → Missed
  await moveClock(page, '2026-11-21T20:00:00')
  await expect(weekBar(page)).toContainText('Amber week')
  await expect(weekBar(page).getByRole('listitem', { name: /^Friday, 20 Nov • Missed/ })).toBeVisible()
})

test('check-in: prompts open a writing dialog, save long notes, feed tomorrow', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T22:10:00')
  const fold = page.getByRole('button', { name: /^Check-in and time invested/ })
  await expect(fold).toHaveAttribute('aria-expanded', 'false')
  await fold.click()
  const prompts = page.getByRole('list', { name: 'Reflection prompts' })
  await expect(prompts.getByRole('button')).toHaveCount(5)
  for (const t of ['Something positive today', "I'm grateful for", 'Lesson to keep', "What's bothering me & why", 'Focus for tomorrow'])
    await expect(prompts.getByRole('button', { name: new RegExp(`^${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) })).toBeVisible()

  await page.getByRole('radio', { name: /^4/ }).click()

  // Long, multi-line win
  const long = 'Shipped the review page.\n\nAlso had a calm, focused morning — no phone until 10, deep block done before lunch, and a long walk with Bunny in the evening. ' + 'More detail. '.repeat(20)
  await prompts.getByRole('button', { name: /^Something positive today/ }).click()
  const dlg = page.getByRole('dialog', { name: 'Something positive today' })
  await expect(dlg).toBeVisible()
  const pad = dlg.getByRole('textbox', { name: 'Something positive today' })
  await expect(pad).toBeFocused()
  await pad.fill(long)
  await dlg.getByRole('button', { name: 'Save' }).click()
  await expect(dlg).toBeHidden()
  await expect(prompts.getByRole('button', { name: /^Something positive today • written/ })).toContainText('Shipped the review page.')

  // Cancel discards edits
  await prompts.getByRole('button', { name: /^What's bothering me & why/ }).click()
  await page.getByRole('textbox', { name: "What's bothering me & why" }).fill('should not save')
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(prompts.getByRole('button', { name: /^What's bothering me & why/ })).toContainText('Tap to write')

  // ⌘+Enter saves
  await prompts.getByRole('button', { name: /^Focus for tomorrow/ }).click()
  await page.getByRole('textbox', { name: 'Focus for tomorrow' }).fill('Deep Block before noon')
  await page.keyboard.press('ControlOrMeta+Enter')
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(fold).toContainText('Reflection 2/5 • Energy 4/5')

  // Persists in full after reload
  await page.reload()
  await fold.click()
  await expect(page.getByRole('radio', { name: /^4/ })).toHaveAttribute('aria-checked', 'true')
  await prompts.getByRole('button', { name: /^Something positive today/ }).click()
  await expect(page.getByRole('textbox', { name: 'Something positive today' })).toHaveValue(long.trim())
  await page.keyboard.press('Escape')

  // Tomorrow's Now card shows the focus
  await moveClock(page, '2026-11-19T07:00:00')
  await expect(page.getByRole('region', { name: 'Now and next' })).toContainText('Deep Block before noon')
})

test("plan a day that doesn't count ahead; it is there when the day arrives", async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-16T20:00:00') // Monday — whole week ahead
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Tuesday')
  await expect(page.getByRole('heading', { name: 'Plan this day' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Now and next' })).toBeHidden()
  await expect(page.getByRole('region', { name: 'Diet' })).toHaveCount(0)

  await expect(page.getByText('Weekday • 13 blocks')).toBeVisible()
  await expect(timeline(page).getByRole('button', { name: 'Morning Reset done' })).toBeDisabled()
  await dayOption(page, NOT_COUNTED)
  await expect(weekBar(page).getByRole('listitem', { name: /^Tuesday, 17 Nov • Doesn't count/ })).toBeVisible()

  // Next day: it's marked, routine paused, nothing assumed done
  await moveClock(page, '2026-11-17T07:00:00')
  await expect(scoreCard(page)).toContainText("Doesn't count")
  await expect(page.getByRole('region', { name: 'Now and next' })).toContainText("Doesn't count today • Routine paused")
})

test('calendar lets you plan future days', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T12:00:00')
  await page.keyboard.press('2')
  await page.getByRole('button', { name: '2026-11-27 • Plan this day' }).click()
  await expect(page.getByRole('heading', { name: 'Plan this day' })).toBeVisible()
  await dayOption(page, NOT_COUNTED)
  await page.keyboard.press('2')
  await expect(page.getByRole('button', { name: "2026-11-27 • Doesn't count • planned" })).toBeVisible()
  await page.getByRole('button', { name: 'Next month' }).click()
  await expect(page.getByRole('button', { name: /^2026-12-15/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Next month' })).toBeDisabled()
})

test('once-a-week care sits with the essentials and counts the week', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-21T10:00:00') // Saturday
  const besan = essentials(page).getByRole('button', { name: /Besan Scrub/ })
  await expect(besan).toContainText('0/1 wk')
  await besan.click()
  await expect(besan).toHaveAttribute('aria-pressed', 'true')

  await moveClock(page, '2026-11-22T10:00:00') // Sunday: the week is already met
  await expect(besan).toHaveAttribute('aria-pressed', 'false')
  await expect(besan).toContainText('1/1 wk')
  await expect(essentials(page).getByRole('button', { name: /Oiling/ })).toContainText('0/1 wk')
})

test('a habit on chosen days rests on the others', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T12:00:00') // Wednesday
  await nav(page, 'Routine').click()
  await page.getByRole('tab', { name: 'Habits' }).click()
  await page.getByRole('button', { name: 'Add Daily Essentials habit' }).click()
  const dlg = page.getByRole('dialog', { name: 'New habit' })
  await dlg.getByLabel(/^Label/).fill('Gym')
  await dlg.getByRole('radiogroup', { name: 'How often' }).getByRole('radio', { name: 'Chosen days' }).click()
  for (const d of ['Mon', 'Wed', 'Fri']) await expect(dlg.getByRole('button', { name: d })).toHaveAttribute('aria-pressed', 'true')
  await dlg.getByRole('button', { name: 'Save habit' }).click()
  await expect(page.getByText('Mon, Wed, Fri')).toBeVisible()
  await nav(page, 'Today').click()
  await expect(essentials(page).getByRole('button', { name: /^Gym/ })).toBeVisible()
  await moveClock(page, '2026-11-19T12:00:00') // Thursday: resting
  await expect(essentials(page).getByRole('button', { name: /^Gym/ })).toBeHidden()
  await expect(essentials(page).locator('..')).toContainText('resting today')
})

test('clock refreshes every minute and moves NOW', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T21:29:30')
  await expect(timeline(page).locator('li[data-now]')).toContainText('Night Care')
  await page.clock.runFor(61_000)
  await expect(timeline(page).locator('li[data-now]')).toContainText('Reading')
})

test('keyboard shortcuts dialog and page keys', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T12:00:00')
  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toBeHidden()
  const pages: [string, string][] = [
    ['2', 'Dashboard'],
    ['3', 'Goals'],
    ['4', 'Weekly review'],
    ['5', 'Routine'],
    ['6', 'Settings'],
    ['1', 'Today'],
  ]
  for (const [k, h] of pages) {
    await page.keyboard.press(k)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(h)
  }
})

test('diet: multi-select, egg count, typed foods with quantities, estimates, eating out, water', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T21:30:00') // Wednesday night: every meal time has passed
  const { diet, meals } = await openMeals(page)
  const sheet = (name: string) => page.getByRole('dialog', { name })

  await meals.getByRole('button', { name: 'Jeera water done' }).click()
  await meals.getByRole('button', { name: 'Protein shake done' }).click()
  await expect(diet.getByRole('region', { name: 'Estimated nutrition' })).toContainText('Protein')

  await meals.getByRole('button', { name: 'Choose Pre-gym' }).click()
  await sheet('Pre-gym').getByRole('checkbox', { name: 'Black coffee' }).click()
  await sheet('Pre-gym').getByRole('button', { name: 'Save' }).click()

  // Eggs: choose the count, and multi-select with the light swap
  await meals.getByRole('button', { name: 'Choose Eggs' }).click()
  const eggs = sheet('Eggs')
  await eggs.getByRole('checkbox', { name: 'Boiled eggs' }).click()
  await eggs.getByRole('button', { name: 'More eggs' }).click()
  await expect(eggs).toContainText('4 eggs')
  await eggs.getByRole('checkbox', { name: 'Light swap' }).click()
  await eggs.getByRole('button', { name: 'Save' }).click()
  await expect(meals).toContainText('4 eggs • Light swap')

  // Salad: several salads; nuts pre-ticked
  await meals.getByRole('button', { name: 'Choose Salad & nuts' }).click()
  const salad = sheet('Salad & nuts')
  await salad.getByRole('checkbox', { name: 'Beet • Cucumber • Tomato' }).click()
  await salad.getByRole('checkbox', { name: 'Spinach & Amla' }).click()
  await expect(salad.getByRole('button', { name: /4 almonds \+ 1 walnut/ })).toHaveAttribute('aria-pressed', 'true')
  await salad.getByRole('button', { name: 'Save' }).click()
  await expect(meals).toContainText('Beet • Cucumber • Tomato • Spinach & Amla • 4 almonds + 1 walnut')

  // Lunch: pick from the dropdown, or type a whole sentence; unknown words become notes
  await meals.getByRole('button', { name: 'Choose Lunch' }).click()
  const lunch = sheet('Lunch')
  const search = lunch.getByRole('combobox', { name: 'What else did you have' })
  await search.fill('da')
  const options = lunch.getByRole('listbox', { name: 'Matching foods' })
  await expect(options.getByRole('option').first()).toContainText('Dal')
  await options.getByRole('option', { name: /^Dal\b/ }).first().click()
  await search.fill('2 roti, some dahi, zzqx')
  await lunch.getByRole('button', { name: 'Add', exact: true }).click()
  const added = lunch.getByRole('list', { name: 'Added foods' })
  await expect(added.getByRole('listitem')).toHaveCount(4)
  await expect(added).toContainText('Note • not counted in estimates') // zzqx (no AI without sign-in)
  await added.getByRole('radiogroup', { name: 'Dal quantity' }).getByRole('radio', { name: '½ katori', exact: true }).click()
  await lunch.getByRole('button', { name: 'Save' }).click()
  await expect(meals).toContainText('½ katori dal • 2 rotis • 1 katori curd • zzqx')

  await meals.getByRole('button', { name: 'Choose Dinner + veggies' }).click()
  await sheet('Dinner + veggies').getByRole('checkbox', { name: 'Chicken + veggies' }).click()
  await sheet('Dinner + veggies').getByRole('button', { name: 'Save' }).click()

  await expect(diet).toContainText('7/7 meals on plan')
  await expect(diet).toContainText('Eat right • auto')
  await expect(essentials(page).getByRole('button', { name: /Eat right/ })).toHaveAttribute('aria-pressed', 'true')
  const estimate = diet.getByRole('region', { name: 'Estimated nutrition' })
  await expect(estimate).toContainText('Calories')
  await expect(estimate).toContainText(/to go|On target|over/)

  // water
  await diet.getByRole('button', { name: 'Add a glass of water' }).first().click()
  await diet.getByRole('button', { name: 'Add a glass of water' }).first().click()
  await expect(diet).toContainText('Water 2/12')

  await page.reload()
  await expect(diet).toContainText('7/7 meals on plan')

  // Eating out: Tuesday cheat uses the 1/week allowance → a Wednesday cheat goes over
  await page.getByRole('button', { name: 'Previous day' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Tuesday')
  await openMeals(page)
  await meals.getByRole('button', { name: 'Choose Dinner + veggies' }).click()
  await sheet('Dinner + veggies').getByRole('checkbox', { name: 'Cheat meal' }).click()
  await sheet('Dinner + veggies').getByRole('button', { name: 'Save' }).click()
  await page.keyboard.press('t')
  await openMeals(page)
  await meals.getByRole('button', { name: /^Dinner \+ veggies/ }).click()
  await sheet('Dinner + veggies').getByRole('checkbox', { name: 'Cheat meal' }).click()
  await sheet('Dinner + veggies').getByRole('button', { name: 'Save' }).click()
  await expect(diet).toContainText('Over allowance')
  await expect(diet).toContainText('+1 over')
  await expect(essentials(page).getByRole('button', { name: /Eat right/ })).toHaveAttribute('aria-pressed', 'false')

  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('region', { name: 'Diet' })).toHaveCount(0)
})

test('log food: dropdown variants, quantity, time, off-plan flag, edit and delete', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T21:30:00')
  const { diet, meals } = await openMeals(page)
  await diet.getByRole('button', { name: 'Log food', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Log food or drink' })
  await expect(sheet.getByLabel('Time eaten')).toHaveValue('21:30') // defaults to now
  await sheet.getByRole('button', { name: 'Evening' }).click()
  await expect(sheet.getByLabel('Time eaten')).toHaveValue('17:00')

  // "coffee" → every kind of coffee to choose from
  const search = sheet.getByRole('combobox', { name: 'Search food or drink' })
  await search.fill('coffee')
  const list = sheet.getByRole('listbox', { name: 'Matching foods' })
  for (const n of ['Coffee with milk', 'Black coffee', 'Filter coffee', 'Cold coffee']) await expect(list).toContainText(n)
  await list.getByRole('option', { name: /Filter coffee/ }).click()
  await sheet.getByRole('radiogroup', { name: 'Filter coffee quantity' }).getByRole('radio', { name: '2 cups' }).click()
  // keyboard: arrow + enter picks from the list
  await search.fill('samo')
  await search.press('ArrowDown')
  await search.press('Enter')
  await expect(sheet.getByRole('list', { name: 'Added foods' }).getByRole('listitem')).toHaveCount(2)
  // something not on the list is offered as your own food (no AI: just arithmetic)
  await search.fill('grandma special laddoo')
  await expect(list).toContainText('Create “grandma special laddoo” as my food')
  await search.fill('')
  await expect(sheet).toContainText('2 items at 5:00 PM')
  await sheet.getByRole('button', { name: 'Log 2 items' }).click()

  // Both appear in the day's timeline at 5:00 PM, flagged off plan; totals include them
  const coffee = meals.getByRole('button', { name: 'Filter coffee at 5:00 PM • Off plan' })
  await expect(coffee).toContainText('2 cups')
  await expect(meals.getByRole('button', { name: 'Samosa at 5:00 PM • Off plan' })).toBeVisible()
  await expect(diet.getByLabel("Today's estimate")).toContainText('460')

  // Edit: change the time; delete the samosa
  await coffee.click()
  const edit = page.getByRole('dialog', { name: 'Edit food' })
  await edit.getByRole('button', { name: 'Breakfast' }).click()
  await edit.getByRole('button', { name: 'Save' }).click()
  await expect(meals.getByRole('button', { name: 'Filter coffee at 9:00 AM • Off plan' })).toBeVisible()
  await meals.getByRole('button', { name: /Samosa at/ }).click()
  await page.getByRole('dialog', { name: 'Edit food' }).getByRole('button', { name: 'Delete' }).click()
  await expect(meals.getByRole('button', { name: /Samosa at/ })).toHaveCount(0)

  // Remembered: shows under Recent next time
  await diet.getByRole('button', { name: 'Log food', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Log food or drink' }).getByRole('button', { name: 'Filter coffee' })).toBeVisible()
})

test('your own foods without AI: "like" a listed food, or built from ingredients', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T21:30:00')
  const diet = page.getByRole('region', { name: 'Diet' })
  await diet.getByRole('button', { name: 'Log food', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Log food or drink' })
  const search = sheet.getByRole('combobox', { name: 'Search food or drink' })

  // 1) "It's like…": 2 grandma laddoo counts like an Indian sweet
  await search.fill('2 grandma laddoo')
  await sheet.getByRole('option', { name: /Create “grandma laddoo” as my food/ }).click()
  const make = sheet.getByRole('group', { name: 'New food' })
  await expect(make.getByLabel('Food name')).toHaveValue('grandma laddoo')
  await make.getByRole('radio', { name: /Indian sweet/ }).click()
  await expect(make.getByRole('status')).toContainText('≈ 150 kcal')
  await make.getByRole('button', { name: 'Save to my foods & add' }).click()
  const added = sheet.getByRole('list', { name: 'Added foods' })
  await expect(added).toContainText('Grandma laddooYours')
  await expect(added).toContainText('≈ 300 kcal') // typed amount (2) kept

  // 2) From ingredients: a batch of besan laddoo that makes 4
  await search.fill('besan laddoo')
  await sheet.getByRole('option', { name: /Create “besan laddoo” as my food/ }).click()
  await make.getByRole('radio', { name: 'From ingredients' }).click()
  const ing = make.getByRole('combobox', { name: 'Add an ingredient' })
  for (const [q, name] of [['besan', /Besan/], ['ghee', /Ghee/], ['sugar', /^Sugar/]] as const) {
    await ing.fill(q)
    await make.getByRole('option', { name }).first().click()
  }
  const ingredients = make.getByRole('list', { name: 'Ingredients' })
  await ingredients.getByRole('radiogroup', { name: /Besan.*quantity/ }).getByRole('radio', { name: '2 tbsp' }).click()
  for (let i = 0; i < 3; i++) await make.getByRole('button', { name: 'More servings' }).click()
  await expect(make.getByRole('group', { name: 'Servings' })).toContainText('4 pieces')
  // (2 tbsp besan 62 + 1 tsp ghee 45 + 1 tsp sugar 16) ÷ 4 ≈ 31
  await expect(make.getByRole('status')).toContainText('Per serving: ≈ 31 kcal')
  await make.getByRole('button', { name: 'Save to my foods & add' }).click()
  await expect(added.getByRole('listitem')).toHaveCount(2)
  await sheet.getByRole('button', { name: 'Log 2 items' }).click()

  // They're remembered: searchable next time, and listed in Routine → Meals
  await diet.getByRole('button', { name: 'Log food', exact: true }).click()
  await sheet.getByRole('combobox').fill('laddoo')
  await expect(sheet.getByRole('listbox', { name: 'Matching foods' }).getByRole('option').first()).toContainText('Yours')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.keyboard.press('5')
  await page.getByRole('tab', { name: 'Meals' }).click()
  const mine = page.getByRole('region', { name: 'My foods' })
  await expect(mine).toContainText('Grandma laddoo')
  await expect(mine).toContainText('Like Indian sweet')
  await expect(mine).toContainText('3 ingredients • makes 4')
  await mine.getByRole('button', { name: 'Delete Grandma laddoo' }).click()
  await mine.getByRole('button', { name: 'Confirm delete Grandma laddoo' }).click()
  await expect(mine).not.toContainText('Grandma laddoo')
})

test('restaurants and packaged foods: browse a menu, misspell a brand, half a bar, your own restaurant dish', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T21:30:00')
  const diet = page.getByRole('region', { name: 'Diet' })
  await diet.getByRole('button', { name: 'Log food', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Log food or drink' })
  const search = sheet.getByRole('combobox', { name: 'Search food or drink' })
  const list = sheet.getByRole('listbox', { name: 'Matching foods' })
  const added = sheet.getByRole('list', { name: 'Added foods' })

  // Nothing to browse until you type: restaurants and brands come up as you search
  await expect(sheet.getByRole('group', { name: 'Eating out' })).toHaveCount(0)
  await expect(sheet.getByRole('group', { name: 'Packaged' })).toHaveCount(0)
  await search.fill('dominos farmhouse')
  await list.getByRole('option', { name: /Farmhouse pizza/ }).click()
  await added.getByRole('radiogroup', { name: /Farmhouse.*quantity/ }).getByRole('radio', { name: '3 slices' }).click()
  await expect(added).toContainText("Domino's · ≈ 570 kcal")

  // Misspelt brand + dish
  await search.fill('macdonalds fries')
  await expect(list.getByRole('option').first()).toContainText('Fries (medium)')
  await expect(list.getByRole('option').first()).toContainText("McDonald's")
  await list.getByRole('option').first().click()

  // Packaged: half a Silk
  await search.fill('dairy milk silk')
  await list.getByRole('option', { name: /Dairy Milk Silk/ }).click()
  await added.getByRole('radiogroup', { name: /Silk.*quantity/ }).getByRole('radio', { name: '½ bar', exact: true }).click()
  await expect(added).toContainText('Cadbury · ≈ 165 kcal')

  // A dish the menu doesn't have: restaurant typed first is picked up
  await search.fill('sagar ratan pineapple sheera')
  await sheet.getByRole('option', { name: /Create “sagar ratan pineapple sheera” as my food/ }).click()
  const make = sheet.getByRole('group', { name: 'New food' })
  await expect(make.getByLabel('Food name')).toHaveValue('pineapple sheera')
  await expect(make.getByLabel('From restaurant or shop (optional)')).toHaveValue('Sagar Ratna')
  await make.getByRole('textbox', { name: 'Similar food', exact: true }).fill('halwa')
  await make.getByRole('radio', { name: /Halwa/ }).click()
  await make.getByRole('button', { name: 'Save to my foods & add' }).click()
  await expect(added.getByRole('listitem')).toHaveCount(4)
  await sheet.getByRole('button', { name: 'Log 4 items' }).click()

  // In the timeline with the restaurant shown; and searchable by restaurant next time
  const { meals } = await openMeals(page)
  await expect(meals.getByRole('button', { name: /Farmhouse pizza/ })).toContainText("Domino's • 3 slices")
  await diet.getByRole('button', { name: 'Log food', exact: true }).click()
  await search.fill('sagar sheera')
  await expect(list.getByRole('option').first()).toContainText('Pineapple sheeraYours')
})

test('Exercise ticks itself from fitness blocks', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T21:00:00')
  const ex = essentials(page).getByRole('button', { name: /Exercise/ })
  await expect(ex).toHaveAttribute('aria-pressed', 'false')
  await markDone(page, 'Gym')
  await expect(ex).toHaveAttribute('aria-pressed', 'true')
  await timeline(page).getByRole('button', { name: 'Gym missed' }).click()
  await expect(ex).toHaveAttribute('aria-pressed', 'false')
})

test('finished parts of the day fold into one line, ⌘K searches everything', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T18:00:00')
  for (const t of ['Morning Reset', 'Yoga & Mind', 'Gym Prep', 'Gym', 'Shake & Bath', 'Morning Sitting', 'Breakfast & Leave', 'Office']) await markDone(page, t)
  // Still open while you're ticking — folds next time you open the day
  await expect(timeline(page).getByRole('heading', { name: 'Morning Reset' })).toBeVisible()
  await page.reload()
  const morning = timeline(page).getByRole('button', { name: /^Morning • \d of \d done/ })
  await expect(morning).toHaveAttribute('aria-expanded', 'false')
  await expect(timeline(page).getByRole('heading', { name: 'Morning Reset' })).toBeHidden()
  await morning.click()
  await expect(timeline(page).getByRole('heading', { name: 'Morning Reset' })).toBeVisible()

  await page.keyboard.press('Meta+k')
  const dialog = page.getByRole('dialog', { name: 'Search' })
  await dialog.getByRole('combobox').fill('dairy milk')
  await expect(dialog.getByRole('option', { name: /Dairy Milk/ }).first()).toContainText('kcal')
  await dialog.getByRole('combobox').fill('goals')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Goals')
})

test('quick-add a block, repeat yesterday, habit streaks', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T19:10:00')
  // Yesterday: Meds ticked
  await page.keyboard.press('ArrowLeft')
  await essentials(page).getByRole('button', { name: /^Meds/ }).click()
  await page.getByRole('button', { name: 'Next day' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Today')

  // Streak shows once it's 2+ days
  await essentials(page).getByRole('button', { name: /^Meds/ }).click()
  await expect(essentials(page).getByRole('button', { name: /^Meds/ })).toContainText('2')
  await expect(essentials(page).getByRole('button', { name: /^Meds/ })).toHaveAccessibleName(/2 day streak/)

  // Add a block: starts where the routine block that ended last ends, an hour long
  await page.getByRole('button', { name: 'Add a block', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Add a block' })
  await expect(sheet.getByLabel('Start')).toHaveValue('18:00')
  await expect(sheet.getByLabel('End')).toHaveValue('19:00')
  // Moving it later than now makes it "not done yet" until you say otherwise
  await sheet.getByLabel('End').fill('20:00')
  await expect(sheet.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  await sheet.getByLabel('End').fill('19:00')
  await sheet.getByLabel('Block title').fill('Evening walk')
  await sheet.getByRole('radio', { name: 'Fitness' }).click()
  await expect(sheet.getByRole('switch')).toHaveAttribute('aria-checked', 'true')
  await sheet.getByRole('button', { name: 'Add block' }).click()
  await expect(timeline(page).getByRole('heading', { name: 'Evening walk' })).toBeVisible()
  await expect(timeline(page).getByRole('button', { name: 'Evening walk done' })).toHaveAttribute('aria-pressed', 'true')
  // Not added to the routine; survives a reload
  await page.reload()
  await expect(timeline(page).getByRole('heading', { name: 'Evening walk' })).toBeVisible()
  // Edit → delete
  await timeline(page).getByRole('button', { name: 'Adjust Evening walk' }).click()
  const edit = page.getByRole('dialog', { name: 'Evening walk' })
  await edit.getByRole('button', { name: 'Delete Evening walk' }).click()
  await edit.getByRole('button', { name: 'Confirm delete Evening walk' }).click()
  await expect(timeline(page).getByRole('heading', { name: 'Evening walk' })).toHaveCount(0)
})

test("a day that doesn't count: week target adjusts, no nagging, undo", async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T19:10:00')
  await expect(weekBar(page)).toContainText('0/5 productive')
  const options = page.getByRole('dialog', { name: 'Day options' })
  await scoreCard(page).getByRole('button', { name: 'Day options' }).click()
  await expect(options.getByRole('button', { name: /^(Travel|Sick) day/ })).toHaveCount(0) // one choice now
  await options.getByRole('button', { name: NOT_COUNTED }).click()
  await expect(page.getByRole('status')).toContainText("Day doesn't count • Week target adjusted")
  await expect(scoreCard(page)).toContainText("Doesn't count for or against you")
  await expect(weekBar(page)).toContainText('0/4 productive')
  await expect(page.getByRole('region', { name: 'Earlier today' })).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Now and next' })).toContainText("Doesn't count today • Routine paused")
  await expect(weekBar(page).getByRole('listitem', { name: /^Wednesday, 18 Nov • Doesn't count/ })).toBeVisible()
  // Undo from the same sheet
  await scoreCard(page).getByRole('button', { name: 'Change' }).click()
  await expect(options.getByRole('button', { name: NOT_COUNTED })).toHaveAttribute('aria-pressed', 'true')
  await options.getByRole('button', { name: NOT_COUNTED }).click()
  await expect(scoreCard(page)).toContainText('Day not started')
  await expect(weekBar(page)).toContainText('0/5 productive')
})

test("same meals as yesterday copies yesterday's choices once", async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T21:30:00')
  await page.getByRole('button', { name: 'Previous day' }).click()
  const { diet, meals } = await openMeals(page)
  await meals.getByRole('button', { name: 'Choose Dinner + veggies' }).click()
  await page.getByRole('dialog', { name: 'Dinner + veggies' }).getByRole('checkbox', { name: 'Chicken + veggies' }).click()
  await page.getByRole('dialog', { name: 'Dinner + veggies' }).getByRole('button', { name: 'Save' }).click()
  await page.getByRole('button', { name: 'Next day' }).click()
  await openMeals(page)
  const repeat = diet.getByRole('button', { name: /Same meals as yesterday/ })
  await repeat.click()
  await expect(page.getByRole('status')).toContainText('Copied 1 meal from yesterday')
  await expect(meals.getByRole('button', { name: /^Dinner \+ veggies • Chicken \+ veggies/ })).toBeVisible()
  await expect(repeat).toBeHidden() // only offered while today has no meals
})

test('a block runs over: suggested plan for the rest of the day, apply, undo', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T16:30:00')
  await timeline(page).getByRole('button', { name: 'Adjust Office' }).click()
  const sheet = page.getByRole('dialog', { name: 'Office' })
  await sheet.getByRole('button', { name: 'Extend 1h' }).click()
  const plan = sheet.getByRole('region', { name: 'Suggested plan' })
  await expect(plan).toContainText('11:00 AM – 6:00 PM')
  const changes = plan.getByRole('list', { name: 'Changes' })
  await expect(changes).toContainText('Cardio & Dinner')
  await expect(changes).toContainText('6:00 PM – 7:00 PM')
  await sheet.getByRole('button', { name: 'Apply suggested plan' }).click()
  await expect(sheet).toBeHidden()
  const office = timeline(page).locator('li', { hasText: 'Office' })
  await expect(office).toContainText('6:00PM')
  await expect(timeline(page).locator('li', { hasText: 'Cardio & Dinner' })).toContainText('6:00PM7:00PM')
  await expect(page.getByText('Your plan for this day')).toBeVisible()
  // Undo puts the day back
  await page.getByRole('status').filter({ hasText: 'Day re-planned' }).getByRole('button', { name: 'Undo' }).click()
  await expect(timeline(page).locator('li', { hasText: 'Cardio & Dinner' })).toContainText('5:00PM6:00PM')

  // Running late: only move one block
  await timeline(page).getByRole('button', { name: 'Adjust Reading' }).click()
  const reading = page.getByRole('dialog', { name: 'Reading' })
  await reading.getByRole('button', { name: 'Delay 30m' }).click()
  await reading.getByRole('button', { name: /^Save$/ }).click()
  await expect(timeline(page).locator('li', { hasText: 'Reading' })).toContainText('10:00PM10:30PM')
})

test('edit day: clear all blocks, add your own, back to routine', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T08:00:00')
  await page.getByRole('button', { name: 'Edit day' }).click()
  const tools = page.getByRole('dialog', { name: 'Edit day' })
  await tools.getByRole('button', { name: 'Clear all blocks' }).click()
  await tools.getByRole('button', { name: 'Confirm clear all blocks' }).click()
  await expect(page.getByText('No blocks for this day')).toBeVisible()
  // A sick day: your own calendar
  await page.getByRole('button', { name: 'Add a block', exact: true }).click()
  const add = page.getByRole('dialog', { name: 'Add a block' })
  await add.getByLabel('Block title').fill('Doctor visit')
  await add.getByLabel('Start').fill('10:00')
  await add.getByLabel('End').fill('11:00')
  await add.getByRole('radio', { name: 'Health' }).click()
  await add.getByRole('button', { name: 'Add block' }).click()
  await expect(timeline(page).getByRole('heading')).toHaveText(['Doctor visit'])
  // Your plan for the day survives a reload
  await page.reload()
  await expect(timeline(page).getByRole('heading')).toHaveText(['Doctor visit'])
  // Delete a single block from its sheet
  await timeline(page).getByRole('button', { name: 'Adjust Doctor visit' }).click()
  const sheet = page.getByRole('dialog', { name: 'Doctor visit' })
  await sheet.getByRole('button', { name: 'Delete Doctor visit' }).click()
  await sheet.getByRole('button', { name: 'Confirm delete Doctor visit' }).click()
  await expect(page.getByText('No blocks for this day')).toBeVisible()
  // Back to routine
  await page.getByRole('button', { name: 'Edit day' }).click()
  await tools.getByRole('button', { name: 'Back to routine' }).click()
  await tools.getByRole('button', { name: 'Confirm back to routine' }).click()
  await expect(page.getByText('Weekday • 13 blocks')).toBeVisible()
  await expect(page.getByText('Your plan for this day')).toHaveCount(0)
})

test('plan a future day your way: edit details of a routine block for that day only', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T08:00:00')
  await page.getByRole('button', { name: 'Next day' }).click()
  await timeline(page).getByRole('button', { name: 'Adjust Morning Sitting' }).click()
  const sheet = page.getByRole('dialog', { name: 'Morning Sitting' })
  await sheet.getByRole('button', { name: 'Edit details' }).click()
  await sheet.getByLabel('Block title').fill('Client prep')
  await sheet.getByLabel('Block details').fill('Read the brief\nDraft three questions')
  await sheet.getByRole('button', { name: 'Save for this day' }).click()
  await expect(timeline(page).getByRole('heading', { name: 'Client prep' })).toBeVisible()
  await expect(timeline(page).getByText('Read the brief • Draft three questions')).toBeVisible()
  // Opening the block shows what to do in it
  await timeline(page).getByRole('button', { name: 'Adjust Client prep' }).click()
  const opened = page.getByRole('region', { name: 'In this block' })
  await expect(opened.getByRole('listitem')).toHaveText(['Read the brief', 'Draft three questions'])
  await page.keyboard.press('Escape')
  // The routine itself is unchanged
  await page.getByRole('button', { name: 'Previous day' }).click()
  await expect(timeline(page).getByRole('heading', { name: 'Morning Sitting' })).toBeVisible()
})

test('adding blocks one after another: the next starts where the last ended; the end follows the start', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T20:00:00')
  const add = page.getByRole('dialog', { name: 'Add a block' })
  await page.getByRole('button', { name: 'Add a block', exact: true }).click()
  await add.getByLabel('Block title').fill('Aangan build')
  await add.getByLabel('Start').fill('11:30')
  await expect(add.getByLabel('End')).toHaveValue('12:30') // moved with the start, same length (1h)
  await add.getByLabel('End').fill('13:00')
  await add.getByRole('button', { name: 'Add block' }).click()
  await expect(add).toBeHidden()
  // Score picks up the ticked time right away
  await expect(scoreCard(page).getByRole('img', { name: /Day score [1-9]/ })).toBeVisible()

  await page.getByRole('button', { name: 'Add a block', exact: true }).click()
  await expect(add.getByLabel('Start')).toHaveValue('13:00')
  await expect(add.getByLabel('End')).toHaveValue('14:00')
  await add.getByLabel('Start').fill('12:30')
  await expect(add.getByText(/Overlaps Aangan build/)).toBeVisible()
  // Something still to do tonight: asked as a plan, not ticked
  await add.getByLabel('Start').fill('21:30')
  await expect(add.getByText('What will you do?')).toBeVisible()
  await expect(add.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
  await expect(add.getByRole('switch')).toContainText('Planned')
})

test('plan a day by copying another one', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T08:00:00') // Wednesday
  // Yesterday: make it your own plan with one extra block
  await page.keyboard.press('ArrowLeft')
  await page.getByRole('button', { name: 'Edit day' }).click()
  await page.getByRole('button', { name: 'Clear all blocks' }).click()
  await page.getByRole('button', { name: 'Confirm clear all blocks' }).click()
  await page.getByRole('button', { name: 'Add a block', exact: true }).click()
  const add = page.getByRole('dialog', { name: 'Add a block' })
  await add.getByLabel('Block title').fill('Aangan build')
  await add.getByLabel('Start').fill('10:00')
  await add.getByRole('button', { name: 'Add block' }).click()
  // Tomorrow: copy yesterday
  await page.getByRole('button', { name: 'Next day' }).click()
  await page.getByRole('button', { name: 'Next day' }).click()
  await page.getByRole('button', { name: 'Edit day' }).click()
  await page.getByRole('button', { name: /^Copy another day/ }).click()
  await page.getByRole('list', { name: 'Copy from' }).getByRole('button', { name: /^Copy Tue/ }).click()
  await expect(timeline(page).getByRole('heading', { name: 'Aangan build' })).toBeVisible()
  await expect(page.getByText('Your own plan • 1 block')).toBeVisible()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(timeline(page).getByRole('heading', { name: 'Aangan build' })).toBeHidden()
})

test('daily essentials minimize to what is done and what is left', async ({ page, errors: _ }) => {
  await openAt(page, '2026-11-18T12:00:00')
  await essentials(page).getByRole('button', { name: /^Meds/ }).click()
  await page.getByRole('button', { name: 'Minimize daily essentials' }).click()
  await expect(essentials(page)).toHaveCount(0)
  const left = page.getByRole('list', { name: 'Still to do' })
  await expect(left.getByRole('button', { name: 'Meds done' })).toHaveCount(0)
  const before = await left.getByRole('listitem').count()
  await expect(page.locator('#habits-card')).toContainText(`1 done • ${before} to do`)
  // Tick one straight from the minimized view
  await left.getByRole('button', { name: 'Triphala done' }).click()
  await expect(left.getByRole('listitem')).toHaveCount(before - 1)
  await expect(page.locator('#habits-card')).toContainText(`2 done • ${before - 1} to do`)
  // Stays minimized after a reload
  await page.reload()
  await expect(page.getByRole('button', { name: 'Show daily essentials' })).toBeVisible()
  await page.getByRole('button', { name: 'Show daily essentials' }).click()
  await expect(essentials(page).getByRole('button', { name: /^Triphala/ })).toHaveAttribute('aria-pressed', 'true')
})
