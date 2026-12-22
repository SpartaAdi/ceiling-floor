# Three-screen rebuild: design

Status: approved by the owner on 22 December 2026. Items marked **(my call)** were not decided by the owner.

## Why
The app has grown to 6 pages with diet, XP, levels, passes, goals and widgets, and it now feels overwhelming.
The owner wants to organise the day, see where time goes, build discipline, and know when a day was out of balance.
The Mac is where the app is used; the phone is mainly for notifications and quick ticks.

**Success:** a normal day is logged in one short sitting in the evening, under a minute, because the owner is too busy to tick through the day, and one look at Today answers two questions:
1. Did I do what I planned? → **Productive / Not productive / Missed**
2. Was it the right mix? → **Balanced / Unbalanced by N%**

**Not goals:** calories, journaling or mood check-ins, gamification, timers, calendar import, more analytics.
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
- Each added area gets its own hidden category, so its blocks and reminders work.

## Rules
**Time done** = minutes of ticked blocks. A part-done block counts the minutes chosen. A block can also run longer than planned (up to 3h more), so overdoing shows in the balance; for the productive score it counts up to its planned time.

**Productive score** (0–100)
- 75%: time done ÷ time planned, over blocks in judged areas. 25%: due habits ticked ÷ due habits.
- If one part has nothing planned, the other counts for 100%. If neither has, the score is 0.
- Productive = 70 or more. Missed = a past day with no block or habit done (all blocks swiped as missed counts as Missed). Otherwise Not productive.
- Today shows "49 of 100, productive at 70" and an open mark until it reaches 70. It is never called Not productive before the day ends.
- An unticked block on a past day counts as not done. **Close the day** is how forgotten ticks get fixed.
- The owner can tap the verdict and change it. Existing changed verdicts are kept.
- This replaces the weighted area score **(my call)**: productive is now about following through, balance is about the mix.

**Balance**
- Off = minutes above each ceiling + minutes below each floor, over all judged areas.
- Percent = off ÷ the larger of (time done in judged areas, sum of floors), capped at 100.
- 25% or less is **Balanced**, shown as "Balanced, 80%" (100 minus percent). More is **Unbalanced by 45%**.
- Always name the cause: "Body & Mind 1h 15m over, Family & Rest 30m under". Never a bare number.
- Past day: uses time done. Future day: uses the plan.
- Today: uses everything except blocks marked missed, worded "Heading for". There is still time to fix it.
  Ended blocks with no tick count as expected, the same as Close the day does, and show faintly in the room and in the "not ticked yet" line.
  Reason: the owner rarely ticks during work, so leaving them out would show a false imbalance (and send false nudges) every afternoon.
- A day with no blocks has no balance: "Nothing planned yet" with Copy a day. The owner's weekend routine is empty, so this is common.
- A finished day with no time done has no balance either.
- Missed days and days off have no balance.
- Changing a floor or ceiling applies from that day on and never rewrites earlier days: settings keep a dated list of ranges (`rangeLog`). Days before the first change use the starting ranges.

**Week:** aim for 5 productive and 5 balanced days of 7. Both fixed **(my call)**.

**Worked examples** (built-in weekday; use as tests)
- Everything done: growth 3h, body 4h 15m, family 1h 30m. Off = 1h 15m + 30m = 1h 45m of 8h 45m = 20% → Balanced, 80%.
- Same day without family: off = 1h 15m + 2h = 3h 15m of 7h 15m = 45% → Unbalanced by 45%.
- Only 1h of gym: off = 1h 30m + 30m + 2h = 4h of 5h (floors) = 80% → Unbalanced by 80%.

## Close the day
The main way of logging. Ticking during the day is optional.
1. A **Close the day** button sits under the timeline. The evening notification opens the same screen. A day left open can be closed later.
2. Every block and habit starts as done. Anything already ticked, missed or part-done keeps what was set.
3. The owner changes only the exceptions: tap to mark missed, or − / + in 15m steps for less or more time (family 1h instead of 1h 30m, gym 2h 30m instead of 2h).
4. Office, bath and other unjudged blocks are one single line.
5. The verdict at the top updates live: "Productive. Unbalanced by 27%". One **Save the day** button, with undo.
- A closed day is final: "Heading for" becomes the verdict. It can be reopened. Stored in the existing `confirmed` flag.
- Old days from before the rebuild count as closed.

## Copy a day
**Copy a day**, beside Add a block, lists the last seven days with their verdicts, yesterday first. Pick one, leave out any blocks not wanted, and use them.
Works for today and future days. Blocks already marked stay; copied blocks replace the unmarked ones, skip any that overlap a marked one, and arrive unticked. Undo restores the day.

## Navigation
The week is the navigation. No sidebar, no menus of pages.
- **Mac:** one top bar with the seven days in the middle and Week and Plan on the right. Click a day to open it.
- **Phone:** the same seven days on top, and three tabs at the bottom: Today, Week, Plan.
- **Keys:** left and right for days, T today, W week, P plan, N new block, Space ticks the current block.
- **Swipes (phone):** on a block, right = done and left = missed; on the day strip, other weeks. Tabs are never swiped, so gestures don't clash. Every swipe has a button equivalent.

## Screens
**Day**
1. The room graphic with the balance verdict, its cause and the productive score.
2. **Rebalance:** when an area is heading under its floor, one suggestion such as "Move 30m from Evening Sitting to Family & Rest?" One click applies it, with undo.
   It only takes time from a block still ahead, never pushes the giving area below its floor, moves at least 15m, and leaves the block at least 30m.
3. Timeline. One tick button per block. Click a block to set part-done time, move, edit or delete it. Earlier marked blocks fold into one line. The current block stands out.
4. Habit chips with a small run count. Tap to tick.
- A "…" menu holds: back to routine, day off.
- Mac: room and habits on the left, timeline on the right.

**Week**
1. Seven days, each with its verdict mark and balance.
2. **Five weeks side by side.** One headline: "You are improving", "holding steady" or "slipping". One sentence on each area.
   Per area, five small columns (one per week, average day) against its floor and ceiling lines, with its status in words. Below, productive and balanced days per week.
3. One thing to change, with a button to the routine. Up to three habits that are slipping.
- **Area status:** On target = this week's average is inside the range. Otherwise compare the time outside the range with the average of the previous four weeks:
  15m or more better = Improving, 15m or more worse = Slipping, else Steady.
- **Headline:** the average of the productive share and the balanced share of closed days, against the previous four weeks. 10 points up = improving, 10 down = slipping.
- Only closed, logged days count, so a part-finished week compares fairly. With fewer than 2 logged days this week, or no earlier week, it says "Not enough days yet" and shows no trend.
- Weeks with no logged days are left as gaps. Weekday and weekend ranges are averaged by the days logged.
- Selecting a column opens that week.

**Plan**
1. Weekday / Weekend switch. The room graphic previews that routine, so a lopsided plan shows before it is lived.
2. Floors and ceilings, routine blocks, habits (every day, chosen days, or times a week, with reminder times), phone notifications.
3. Settings: sign-in and sync, devices, backup and restore, theme, clear data.

## Phone notifications
Principle: send one only when it can change what happens next, and always say something specific to today. Silence means things are on track.

| Kind | When | Says | Silent when |
|---|---|---|---|
| Morning plan | the morning time set | what is different about today: the area that is short or over in the plan, and the block to protect | the plan is balanced and nothing is slipping |
| Blocks you tend to skip | 5 minutes before | how often it slipped, and a smaller first step | the block was done on 60% or more of its last 10 planned days, or is already ticked |
| Balance nudge | when an area passes its ceiling or can no longer reach its floor without a change | the one move that fixes it | nothing left today can fix it |
| Close the day | the evening time set | how many blocks are open; opens the Close the day screen | the day is already closed |
| Week in one line | Sunday 7 pm | productive and balanced counts, and the area to fix | fewer than 3 days logged |

- Habit times the owner sets (such as meds) always come unless ticked. They don't count toward the cap.
- **Cap:** four a day. If more qualify, balance nudge wins, then close the day, blocks, morning plan. None from 10 pm to 5 am.
- **No repeats:** the same morning message is not sent again within six days; the same nudge or block is not sent two days running. Close the day may come daily, because it is the main way of logging, but it goes silent once the day is closed and its wording follows the day.
- An evening time set after 9:55 pm is sent at 9:55 pm.
- **It gives up:** after three nudges for a block with no tick, that block goes quiet for two weeks and Week suggests moving, shortening or dropping it.
- Ticking on the Mac syncs first, so the phone stays quiet about finished things.
- Each kind has a switch. Each device can be removed, so the Mac can stay silent. Days off send nothing.
- iPhone needs the app added to the Home Screen, as today.
- The balance rules live in one shared file used by the app and the server, so both always agree.
- The caps, thresholds and times above are starting values **(my call)**.

## Look
- As in the clickable mockup: white page, one deep green panel for the room, one typeface. Light, dark and system themes.
- Colour belongs to the life areas only: blue, green and yellow, checked for colour-blind separation. Names always sit beside them. Orange-red marks only what is over or under.
- Verdicts use shape, not colour: filled = productive, half = not productive, empty = missed, dash = day off.
- Sentence case, no explanatory paragraphs on screens. 44px targets, WCAG AA contrast, reduced motion respected.

## Removed
Diet (meals, food log, water, food database), XP, levels, streak rewards, passes, Goals, Dashboard widgets, weekly review form, the whole check-in (energy, notes, reflection), search, morning confirm card, catch-up card, category editor, demo data.
"Eat right" stays as an ordinary one-tap habit **(my call)**; delete it in Plan if unwanted.

## Data and sync
- Same document shape (`version: 2`), same Supabase tables, same merge rules.
- One small new table, `reminder_log` (user, date, kind, cause, sent time), so the server can cap and avoid repeats. Row-level security on; only the server writes.
- Removed features' data (`mealPlan`, `myFoods`, `goals`, `weeks`, meals, water, energy, reflections, area weights, passes) passes through untouched, so nothing is lost and the current version can be restored.
- New: `range` on each life area (`{ weekday: {floor, ceiling}, weekend: {…} }`, minutes) and `areasVersion: 3`.
  With no customised areas, the new defaults apply. With customised areas, names, colours and order stay; ranges are added by area id; `health` and `care` move out of `fitness`; Office and Routine & Chores merge into Everything else.
  `rangeLog` holds the dated ranges, so no old day has to be rewritten.
- Past light and break passes count as days off. Past days that only have meals logged count as Not productive, not Missed.
- Past days are recalculated with the new rules **(my call)**, so some verdicts may change. Ticks do not.
- Life area names, categories and colours a block already uses keep working. Picking an area for a block stores that area's own category; Everything else uses a neutral `other`.

## Server change needed at launch
The notification rules above replace the current Supabase function and need the new table. The project is now reachable, so this is one step at launch, done together with the release and only with the owner's go-ahead. Until then the old notifications keep coming, including check-in and review wording.
The old choice of which areas get block reminders is retired; the app now works that out.

## Approaches considered
1. **New screens and scoring, keep sync, storage and reminders (picked).** Clean result, history safe, old version restorable. Keeps an older data shape underneath.
2. **Trim the current screens.** Fastest, but keeps the layout that caused the overwhelm, and the score still cannot see overdoing.
3. **Everything new, including database.** Cleanest code, but risks history and working sync for no visible gain.

Balance against the owner's own routine was also considered and rejected by the owner: a lopsided plan would score as balanced.

## Build and release
- Same stack: React, TypeScript, Tailwind, Vite PWA, Supabase. Remove the chart library.
- Rules are pure functions, tested first, including the worked examples. Sync and storage tests stay; screen tests are rewritten for phone and Mac.
- Work stays on the branch with a Vercel preview. The owner saves a backup from the live app, then tries the preview signed out with that backup imported, so testing never touches live data. Nothing reaches `main` before that.

## Left to the builder
File layout, component structure, animation details, exact spacing, wording of suggestions and notifications within the rules above.

## Later, not now
Showing calendar meetings inside the Office block. Useful, but only worth it once daily logging has stuck.
