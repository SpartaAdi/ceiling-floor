# Three-screen rebuild Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the six-page app with Day, Week and Plan, a balance verdict against healthy ranges, close the day, copy a day, five-week progress and smart phone notifications.

**Architecture:** All judging rules live in one pure file used by the app and the Supabase function. Sync, storage and the document shape stay; screens, store and styles are rewritten. Removed features' data passes through untouched.

**Tech Stack:** React 19, TypeScript, Vite 8 PWA, Tailwind 4 (reset and small utilities) plus app CSS, Supabase, Vitest, Playwright.

**Spec:** docs/superpowers/specs/2026-12-22-three-screen-rebuild-design.md

## Global Constraints
- Document stays `version: 2`; tables `app_state` and `push_subscriptions` unchanged; one new table `reminder_log`.
- `mealPlan`, `myFoods`, `goals`, `weeks`, meals, water, energy, reflections, passes, weights are never deleted or changed.
- Migrations are deterministic (same input, same output on every device) or two devices sync forever.
- Productive at 70. Balanced at 25% or less. Aim 5 of 7. Not configurable.
- Default ranges in minutes, weekday / weekend: deep 90-180 / 120-240, fitness 90-180 / 90-210, family 120-240 / 180-420.
- Area ids stay `deep`, `fitness`, `family`. At most 5 judged areas.
- At most four notifications a day, none from 22:00 to 05:00; habit times are exempt.
- 44px targets, WCAG AA text, reduced motion respected, no horizontal scroll at 390px and 1440px.
- Sentence case. No check-in, diet, XP or journaling wording anywhere, notifications included.
- Look follows the approved mockup: Figtree, white page, one deep green panel (`#12382f`), area colours only on areas.
- Nothing on `main`, no change to the live Supabase project before the owner approves the launch.

## Review Focus
1. Empty weekend routine: no blocks must read "Nothing planned yet", never "Unbalanced by 100%" (Task 1, Task 3).
2. The owner's own categories, including deleted ones still used by old blocks: count toward the area they were linked to, else Everything else (Task 1, Task 2).
3. A phone still on the old version syncing with the new one: no data lost, no endless syncing (Task 2).
4. Closing the day while the other device changed it, or Undo after a sync: only the changed day is restored (Task 2).
5. Blocks past midnight and blocks longer than planned: minutes stay right in balance and Close the day (Task 1, Task 4).

---

### Task 1: Shared rules
**Files:** Create `supabase/functions/_shared/rules.ts`; Test `src/lib/__tests__/rules.test.ts`

**Interfaces - Produces** (pure, no imports, structural types so `AppData` fits `RState`):
- `interface Range { floor: number; ceiling: number }`, `interface RArea { id; label; categories: string[]; color: string; range?: { weekday: Range; weekend: Range }; hidden?: boolean }`
- `DEFAULT_AREAS: RArea[]`, `upgradeSettings<T>(settings: T): T` (areas v3 + `rangeLog`, idempotent), `rangesOn(settings, date): Record<string, Range>`, `withRangeLog(settings, today)`, `areaOf(settings, category, date?): string | null`
- `blocksOf(state, date): RBlock[]`, `blockLen(b): number`, `habitState`, `dueHabits`, `weekTicks`, `addDays`, `weekStartOf`, `dow`, `dayTypeOf`
- `interface Clock { date: string; minutes: number }`
- `evaluate(state, date, clock): DayEval` with `{ date, phase: 'past'|'today'|'future', closed, off, planned: number, done, plan, use: Record<string, number>, open: string[], score, result: 'productive'|'unproductive'|'missed'|'open'|'off'|'none', changed: boolean, logged: boolean, ranges, balance: Balance | null }`
- `interface Balance { pct: number; ok: boolean; off: { id: string; min: number }[] }` (signed minutes, largest first)
- `balanceOf(minutes, ranges): Balance`, `suggestMove(state, date, clock): Move | null` with `{ to: string; from: RBlock; minutes: number; into?: RBlock }`
- `keepRate(state, title, before, n = 10): { kept: number; of: number }`

- [ ] **Step 1:** Write failing tests: the three worked examples (20% balanced, 45%, 80%); 25% is balanced and 26% is not; gym 2h planned with 150 minutes done counts 150 in balance and 120 in score; empty day has `balance: null` and result `open`; past day with nothing is `missed`, before the first logged day `none`, with only meals `unproductive`; off, light and break passes are `off`; legacy `result` wins and sets `changed`; unticked ended block today stays in `use` and is listed in `open`; missed block leaves `use`; `22:00-06:00` counts 480; custom category follows its `facet`, deleted one gives `null`; `health` and `care` are `null`; range change on day D leaves D-1 as before; `upgradeSettings` twice equals once; suggestMove gives 30m from Evening Sitting to family at 17:40, never leaves the block under 30m, null when nothing is ahead.
- [ ] **Step 2:** Run `npx vitest run src/lib/__tests__/rules.test.ts`. Expected: FAIL, module not found.
- [ ] **Step 3:** Implement `rules.ts`.
- [ ] **Step 4:** Same command. Expected: PASS.
- [ ] **Step 5:** Commit "Shared day rules: follow-through score and balance".

### Task 2: Data layer
**Files:** Modify `src/types.ts`, `src/data/defaults.ts`, `src/services/storageService.ts`, `src/sync/merge.ts`, `src/lib/dayLogic.ts`, `src/lib/habits.ts`, `src/store/AppStore.tsx`; Create `src/lib/areas.ts`; Delete old screens, components, diet, XP, goals, review, insights, demo code and their tests; Test `src/lib/__tests__/{storage,sync,dayLogic,habits,time}.test.ts`

**Interfaces - Consumes:** Task 1. **Produces:**
- `dayLogic`: `setMinutes(d, date, id, minutes | null | undefined)` (number done, null missed, undefined clears), `closeDay(d, date, { minutes: Record<string, number>, habits: string[] })`, `copyBlocks(d, from, to, ids): number`, `applyMove(d, date, move)`, `addDayBlock`, `editDayBlock`, `removeDayBlock`, `resetDayToRoutine`, `setDayOff`, `setDayResult`
- Store: `data, ready, toast, notify(msg), change(fn, undoLabel?), undo(), setTheme, replaceAll, clearAll, applyRemote`. `undo` restores only the days and sections that change touched.
- `areas.ts`: `areaList(data)`, `areaLabel(data, id)`, `areaColor(hex): { light; dark }`, `AREA_COLORS`

- [ ] **Step 1:** Write failing tests: normalize keeps `mealPlan`, `myFoods`, `goals`, `weeks`, meals and reflections byte for byte; normalize twice equals once and equals on two devices; new device without `mealPlan` never erases the cloud's; two devices settle with no further pushes; copy keeps marked blocks, skips overlaps, new ids, returns the count; closeDay sets `confirmed`, over-length minutes and misses; applyMove shifts the neighbour or adds a block; undo restores one day while keeping another day changed since.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL on the new tests.
- [ ] **Step 3:** Implement; reduce `App.tsx` to a placeholder until Task 3.
- [ ] **Step 4:** Run `npm test && npx tsc -b`. Expected: PASS, no type errors.
- [ ] **Step 5:** Commit "Simpler data layer, old features removed, history kept".

### Task 3: Shell and Day
**Files:** Create `src/lib/format.ts`, `src/components/{ui,Room,WeekStrip,BlockRow,BlockDialog}.tsx`, `src/screens/DayScreen.tsx`; Rewrite `src/App.tsx`, `src/index.css`, `src/main.tsx`; Test `src/lib/__tests__/format.test.ts`, `e2e/day.spec.ts`

**Interfaces - Produces:** `dur(min)`, `clockLabel(hhmm)`, `balanceText(b)`, `causeParts(data, b)`; `<Room title sub evalDay footer />`; `<Sheet open onClose title>`; `useView()` giving `{ view, date, go(view), openDay(date) }`.

- [ ] **Step 1:** Write failing tests: `dur(105) === '1h 45m'`; e2e: tick, part-done, missed, edit, delete, undo, add, habit tick, rebalance, day off, change verdict, keys (arrows, T, W, P, N, Space), empty weekend reads "Nothing planned yet".
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement from the mockup.
- [ ] **Step 4:** Run `npm test && npm run build && npx playwright test day --trace off`. Expected: PASS.
- [ ] **Step 5:** Commit "New look, week navigation and Day screen".

### Task 4: Close the day and copy a day
**Files:** Create `src/components/{CloseDay,CopyDay}.tsx`; Test `e2e/close-copy.spec.ts`

- [ ] **Step 1:** Write failing e2e: everything starts selected; family 1h 30m to 1h reads "Unbalanced by 27%" on the built-in weekday; gym +30m saved as 150; Everything else is one line; saved day says "Day closed"; reopen keeps values; undo; yesterday not closed shows one line on Today that opens it; copy lists 7 days, deselect one, marked blocks stay; copying onto an empty weekend; `/?close=today` opens it.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement on `closeDay` and `copyBlocks`.
- [ ] **Step 4:** Run `npx playwright test close-copy --trace off`. Expected: PASS.
- [ ] **Step 5:** Commit "Close the day in one go, copy a day".

### Task 5: Week
**Files:** Create `src/lib/week.ts`, `src/screens/WeekScreen.tsx`; Test `src/lib/__tests__/week.test.ts`, `e2e/week.spec.ts`

**Interfaces - Produces:** `weekSummary(data, weekStart, clock)` giving `{ closed, logged, productive, balanced, avg, ranges }`; `trend(data, weekStart, clock)` giving `{ weeks, headline: 'improving'|'steady'|'slipping'|null, areas: { id, status: 'On target'|'Improving'|'Steady'|'Slipping'|null }[] }`; `oneThing(data, weekStart, clock): string`; `habitsSlipping(data, weekStart, clock)`.

- [ ] **Step 1:** Write failing tests for the spec's thresholds: 15m, 10 points, fewer than 2 logged days gives null, empty weeks are gaps, part week compares fairly, days off are skipped.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test && npx playwright test week --trace off`. Expected: PASS.
- [ ] **Step 5:** Commit "Week with five-week progress".

### Task 6: Plan and settings
**Files:** Create `src/screens/PlanScreen.tsx`, `src/components/{AreaDialog,HabitDialog,Notifications,SettingsDialog,Account}.tsx`; Delete `src/components/{SyncCard,Backup}.tsx`; Test `e2e/plan.spec.ts`

- [ ] **Step 1:** Write failing e2e: range steppers change the preview and stop at floor + 15; add, rename and remove an area; add, edit and delete a routine block; add a habit on chosen days with a time; notification switches persist; backup download, import and restore; clear data asks first; theme.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npx playwright test plan --trace off`. Expected: PASS.
- [ ] **Step 5:** Commit "Plan screen and settings".

### Task 7: Smart notifications
**Files:** Rewrite `supabase/functions/_shared/reminders.ts`, `supabase/functions/send-reminders/index.ts`; Modify `supabase/schema.sql`, `public/push-sw.js`; Test `src/lib/__tests__/reminders.test.ts`

**Interfaces - Produces:** `type Kind = 'morning'|'slip'|'nudge'|'close'|'week'`; `interface Sent { date: string; kind: Kind; cause: string }`; `interface Note { kind: Kind | 'habit'; cause: string; title: string; body: string; tag: string; url: string }`; `planNotes(state, sent: Sent[], clock): Note[]`; `previewNote(state, kind, clock): Note | null` (used by Plan).

- [ ] **Step 1:** Write failing tests, one per rule in the spec's table and list, plus: a day with no ticks at 15:00 sends no nudge; a full simulated week with a cron run every 5 minutes never exceeds four a day, never repeats a morning message, sends nothing from 22:00 to 05:00 except habits.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement; the function claims a row in `reminder_log` (unique user, date, kind, cause) before sending.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit "Phone notifications that say something new or stay quiet".

### Task 8: Phone, sync, polish and docs
**Files:** Rewrite `e2e/{mobile,sync}.spec.ts`, `README.md`, `SETUP-SYNC.md`; Modify `vite.config.ts`, `index.html`, `scripts/generate-icons.mjs`, `scripts/qa/contrast-audit.mjs`; remove `recharts`, `react-is`, `@fontsource-variable/geist`

- [ ] **Step 1:** Write failing e2e: swipe right done, left missed, strip swipe changes week, 44px targets, no horizontal scroll; Mac closes the day and the phone shows it.
- [ ] **Step 2:** Run. Expected: FAIL where not yet supported.
- [ ] **Step 3:** Implement, new icon, manifest names, docs.
- [ ] **Step 4:** Run `npm run test:all` and `node scripts/qa/contrast-audit.mjs`. Expected: PASS, no contrast findings.
- [ ] **Step 5:** Commit "Phone gestures, sync tests, icon and docs".
