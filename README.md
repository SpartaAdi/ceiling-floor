# Ceiling Floor

A personal day planner that answers two questions: **was the day productive, and was it balanced?** Installable web app, works offline, optional Mac and iPhone sync with notifications.

- **Day**: your blocks, one tap for done, habits, and the balance of the day against your floors and ceilings. **Close the day** starts with everything done, so you only change what was different. **Copy a day** brings blocks from the last week. With a mouse, the day is a timeline from 6 am to midnight: slide a block to move it, pull an edge to change its length, click free time to fill it. On a phone it is a list; a tapped block slides on its own timeline.
- **Week**: how it is going, better or worse than the four weeks before, area by area.
- **Plan**: weekday and weekend routine (with a mouse on the same timeline), floors and ceilings, habits, notifications, settings.

## How a day is judged
- **Productive**: 75% follow-through on planned time, 25% habits due. 70 or more is productive. Nothing ticked by the end of the day is missed.
- **Balanced**: how far the areas fall outside their floor and ceiling, as a share of the total. Up to 25% off is balanced.

The rules live in one place, `supabase/functions/_shared/rules.ts`, used by both the app and the notifications.

## Develop
```bash
npm install
npm run dev       # http://localhost:5173
npm test          # unit tests
npm run test:e2e  # browser tests: desktop, iPhone, two-device sync (run npm run build first)
npm run test:all  # everything
npm run icons     # regenerate the app icons
node scripts/qa/contrast-audit.mjs   # contrast and tap sizes, light and dark
```

## Structure
- `supabase/functions/_shared/`: `rules.ts` (scores), `reminders.ts` (what is worth a notification), `run.ts` (one scheduled run), `coach.ts` (sleep, tips, routine reviews), `gemini.ts` (what Gemini is asked)
- `src/lib/`: day edits, habits, week trend, wording
- `src/screens/`, `src/components/`: Day, Week, Plan and their dialogs
- `src/store/`, `src/services/`: local data, backup and restore
- `src/sync/`: merge rules, sync loop, Supabase adapter
- `src/lib/__tests__/`, `e2e/`: tests
- `docs/superpowers/`: the design and the plan

## Keys
Left and right: day or week. `T` today, `W` week, `P` plan, `N` new block, space marks the current block done.

## Deploy
Pushing to `main` deploys on Vercel. Sync and notifications: [SETUP-SYNC.md](SETUP-SYNC.md).

## Your data
It lives unencrypted in the browser and, if you sign in, in your own Supabase project. Backups are plain text, so keep them somewhere private. Days logged in the previous version keep their data; the parts this version no longer shows are kept too.
