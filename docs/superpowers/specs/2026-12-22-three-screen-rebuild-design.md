# Three-screen rebuild: design

Status: waiting for approval. Items marked **(my call)** were not decided by the owner.

## Why
The app has grown to 6 pages with diet, XP, levels, passes, goals and widgets, and it now feels overwhelming.
The owner wants to organise the day, see where time goes, build discipline, and know when a day was out of balance.

**Success:** a normal day takes under a minute to log, and one look at Today answers two questions:
1. Did I do what I planned? → **Productive / Not productive / Missed**
2. Was it the right mix? → **Balanced / Unbalanced by N%**

**Not goals:** calories, gamification, timers, calendar import, more analytics.
**Would make it a failure:** a second score that adds clutter; losing history; needing to mark every block.

## The idea: floor and ceiling
Each life area has a **floor** (least healthy time) and a **ceiling** (most healthy time) per day.
This gives the app's name its meaning. The one graphic is a room with a floor line and a ceiling line, and one column per area.
A column that stops below the floor or goes through the ceiling shows the imbalance.

## Life areas
| Area | What counts (existing categories) | Weekday floor–ceiling | Weekend floor–ceiling |
|---|---|---|---|
| Work & Growth | deep, learning | 1h 30m – 3h | 2h – 4h |
| Body & Mind | fitness, mind | 1h 30m – 3h | 1h 30m – 3h 30m |
| Family & Rest | family, relax | 2h – 4h | 3h – 7h |
| Everything else | work (office), meal, rest, health, care | none: shown, never judged | none |

- The numbers are starting values the owner edits **(my call)**.
- Baths, meds and night care move out of fitness into Everything else **(my call)**. Otherwise 1h 45m of upkeep each weekday would read as too much fitness.
- Areas can be renamed, recoloured, added (up to 5 judged) and removed. An area without a range is not judged.

## Rules
**Time done** = minutes of ticked blocks. A part-done block counts the minutes chosen.

**Productive score** (0–100)
- 75%: time done ÷ time planned, over blocks in judged areas. 25%: due habits ticked ÷ due habits.
- If one part has nothing planned, the other counts for 100%. If neither has, the score is 0.
- Productive = 70 or more. Missed = a past day with nothing ticked. Otherwise Not productive.
- The owner can tap the verdict and change it. Existing changed verdicts are kept.
- This replaces the weighted area score **(my call)**: productive is now about following through, balance is about the mix.

**Balance**
- Off = minutes above each ceiling + minutes below each floor, over all judged areas.
- Percent = off ÷ the larger of (time done in judged areas, sum of floors), capped at 100.
- 25% or less is **Balanced**, shown as "Balanced, 80%" (100 minus percent). More is **Unbalanced by 45%**.
- Always name the cause: "Body & Mind 1h 15m over, Family & Rest 30m under". Never a bare number.
- Past day: uses time done. Future day: uses the plan.
- Today: uses time done plus planned blocks that have not ended, worded "Heading for". There is still time to fix it.
  Ended blocks with no tick are left out and counted in a line: "2 blocks not ticked".
- Missed days and days off have no balance.

**Week:** aim for 5 productive and 5 balanced days of 7. Both fixed **(my call)**.

**Worked examples** (built-in weekday; use as tests)
- Everything done: growth 3h, body 4h 15m, family 1h 30m. Off = 1h 15m + 30m = 1h 45m of 8h 45m = 20% → Balanced, 80%.
- Same day without family: off = 1h 15m + 2h = 3h 15m of 7h 15m = 45% → Unbalanced by 45%.
- Only 1h of gym: off = 1h 30m + 30m + 2h = 4h of 5h (floors) = 80% → Unbalanced by 80%.

## Screens
Phone: three bottom tabs. Mac: the same three in a top bar.

**Today**
1. Seven-day strip with a verdict mark per day. Tap a day, or swipe the strip for other weeks. Future days can be planned.
2. The room graphic with both verdicts and the cause.
3. Timeline. One tick button per block. Swipe right = done, left = missed. Tap a block to set part-done time, move, edit or delete.
   Finished blocks earlier today fold into one line. The current block stands out.
4. Habit chips. Tap to tick.
5. One optional line: "Anything to remember?"
- A "…" menu holds: add a block, copy another day, back to routine, day off.
- Mac: room, habits and note on the left; timeline on the right.

**Week**
1. "4 productive, 3 balanced" and seven days, each with verdict and balance.
2. The same room graphic, using the average day.
3. One suggestion: the area most often out of range, by how much, and a button to that routine.
4. Up to three habits that are slipping. Last five weeks as a grid of verdict marks.
- Swipe or arrows for earlier weeks.

**Plan**
1. Weekday / Weekend switch. The room graphic previews that routine, so a lopsided plan shows before it is lived.
2. Floors and ceilings, the routine's blocks, habits (every day, chosen days, or times a week, with reminder times).
3. Settings behind a gear: sign-in and sync, reminders and devices, backup and restore, theme, clear data.

**Swipes always have a button equivalent.** Row swipes mark blocks; strip swipes change week; tabs are never swiped, so gestures don't clash.

## Look
- White page, one deep green panel for the room, one typeface. Light, dark and system themes.
- Colour belongs to the life areas only. Orange-red marks only what is over or under.
- Verdicts use shape, not colour: filled = productive, half = not productive, empty = missed, dash = day off.
- Sentence case, no explanatory paragraphs on screens. 44px targets, WCAG AA contrast, reduced motion respected.

## Removed
Diet (meals, food log, water, food database), XP, levels, streak rewards, passes, Goals, Dashboard widgets, weekly review form, energy and reflection prompts, search, morning confirm card, catch-up card, category editor, demo data.
"Eat right" stays as an ordinary one-tap habit **(my call)**; delete it in Plan if unwanted.

## Data and sync
- Same document shape (`version: 2`), same Supabase tables, same merge rules. No database migration.
- Removed features' data (`mealPlan`, `myFoods`, `goals`, `weeks`, meals, water, energy, passes) passes through untouched, so nothing is lost and the current version can be restored.
- New: `range` on each life area (`{ weekday: {floor, ceiling}, weekend: {…} }`, minutes) and `areasVersion: 3`.
  With no customised areas, the new defaults apply. With customised areas, their categories stay and ranges are added by area id.
- Past light and break passes count as days off. The one-line note is stored in `reflection.win`.
- Past days are recalculated with the new rules **(my call)**, so some verdicts may change. Ticks do not.
- Life area names, categories and colours a block already uses keep working. Picking an area for a block stores that area's first category, so block reminders keep working.

## Reminders
Morning, evening, block and habit reminders stay. The evening text must stop mentioning the check-in and weekly review, and the review-day shift goes.
That is a change to the Supabase function, so it has to be redeployed at launch. The current connection cannot see the project; the owner reconnects it or runs the deploy command in SETUP-SYNC.md.

## Approaches considered
1. **New screens and scoring, keep sync, storage and reminders (picked).** Clean result, history safe, old version restorable. Keeps an older data shape underneath.
2. **Trim the current screens.** Fastest, but keeps the layout that caused the overwhelm, and the score still cannot see overdoing.
3. **Everything new, including database.** Cleanest code, but risks history and working sync for no visible gain.

Balance against the owner's own routine was also considered and rejected by the owner: a lopsided plan would score as balanced.

## Build and release
- Same stack: React, TypeScript, Tailwind, Vite PWA, Supabase. Remove the chart library.
- Rules are pure functions, tested first, including the worked examples. Sync and storage tests stay; screen tests are rewritten for phone and Mac.
- Work stays on the branch with a Vercel preview. The owner saves a backup from the live app and tries the preview before anything reaches `main`.

## Left to the builder
File layout, component structure, animation details, exact spacing, wording of the week suggestion within the rule above.
