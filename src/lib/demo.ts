import type { AppData, BlockStatus, DayLog, DayMode, Goal } from '../types'
import { addDays, fromKey, templateFor, weekStartOf } from './time'
import { syncEatRight, syncExercise } from './diet'

export const DEMO_DAYS = 42

/** Small seeded PRNG so demo data is stable per load. */
const mulberry32 = (seed: number) => () => {
  let t = (seed += 0x6d2b79f5)
  t = Math.imul(t ^ (t >>> 15), t | 1)
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const MISS_REASONS = ['Late night', 'Travel', 'Sick', 'Late night', 'Work crunch']
const WINS = ['Shipped GoML module', 'Gym PR on squats', 'Read 40 pages', 'Calm, focused morning', 'Long park walk with Bunny']
const LESSONS = ['Phone out of bedroom', 'Prep gym bag at night', 'Start sitting before email', 'Eat dinner by 6']
const FOCUS = ['Deep Block before noon', 'Gym, no excuses', 'Finish chapter 4', 'Lights out at 10', 'Speech practice']

/** Returns a copy of `data` with 6 weeks of demo logs ending yesterday, with visible trends. */
export function withDemoData(data: AppData, todayKey: string): AppData {
  const rand = mulberry32(Number(todayKey.replace(/-/g, '')))
  const next: AppData = structuredClone(data)
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)]

  for (let i = DEMO_DAYS; i >= 1; i--) {
    const key = addDays(todayKey, -i)
    const progress = (DEMO_DAYS - i) / DEMO_DAYS // 0 → 1 over time: improving trend
    const weekend = [0, 6].includes(fromKey(key).getDay())
    const r = rand()
    const ceilP = 0.45 + progress * 0.25 - (weekend ? 0.15 : 0)
    const mode: DayMode = r < ceilP ? 'ceiling' : r < 0.88 ? 'floor' : 'miss'
    const tk = templateFor(key)
    const blocks = structuredClone(next.templates[tk])
    // Per-category slip chance: deep work improves, reading slips over time
    const slip = (cat: string, title: string) => {
      if (cat === 'deep') return 0.35 - progress * 0.25
      if (cat === 'learning') return 0.15 + progress * 0.35
      if (cat === 'fitness') return weekend ? 0.3 : 0.12
      if (cat === 'mind') return 0.25
      if (title === 'Sleep') return 0.3 - progress * 0.15
      return 0.05
    }
    const statuses: Record<string, BlockStatus> = {}
    for (const b of blocks) {
      if (mode === 'miss') statuses[b.id] = rand() < 0.25 ? 'completed' : 'missed'
      else statuses[b.id] = rand() < slip(b.category, b.title) + (mode === 'floor' ? 0.35 : 0) ? 'missed' : 'completed'
    }
    const habits: Record<string, boolean> = {
      meds: rand() < 0.92,
      triphala: rand() < 0.65,
      steam: rand() < 0.55,
      brush: rand() < 0.96,
      eatright: rand() < (mode === 'ceiling' ? 0.8 : 0.45),
      sleep: rand() < 0.6 + progress * 0.25,
    }
    // Diet: mostly on plan, the odd skip, eating out about once a week (lunch on Saturdays)
    const meals: NonNullable<DayLog['meals']> = {}
    for (const slot of next.mealPlan.slots) {
      const r2 = rand()
      const skipP = mode === 'miss' ? 0.4 : mode === 'floor' ? 0.15 : 0.06
      if (r2 < skipP) {
        meals[slot.id] = { status: 'skipped' }
        continue
      }
      const planned = slot.options.filter((o) => !o.offPlan && !o.eatingOut && !o.afterEatingOut)
      let opt = planned[Math.floor(rand() * planned.length)] ?? slot.options[0]
      if (slot.id === 'lunch' && fromKey(key).getDay() === 6) opt = slot.options.find((o) => o.eatingOut) ?? opt
      if (rand() < 0.05) opt = slot.options.find((o) => o.offPlan) ?? opt
      meals[slot.id] = { status: 'done', optionIds: [opt.id], ...(slot.addOns ? { addOns: rand() < 0.8 ? slot.addOns.map((x) => x.id) : [] } : {}) }
    }
    const water = Math.max(4, Math.min(14, Math.round(9 + rand() * 5 - (mode === 'miss' ? 3 : 0))))

    const energyBase = mode === 'ceiling' ? 4 : mode === 'floor' ? 3 : 2
    const energy = Math.max(1, Math.min(5, energyBase + (rand() < 0.3 ? -1 : rand() < 0.3 ? 1 : 0)))
    const day: DayLog = {
      date: key,
      mode,
      template: tk,
      blocks,
      statuses,
      habits,
      energy,
      meals,
      water,
      updatedAt: fromKey(key).getTime(),
      demo: true,
      ...(rand() < 0.6 ? { reflection: { win: pick(WINS), lesson: rand() < 0.5 ? pick(LESSONS) : undefined, focus: pick(FOCUS) } } : {}),
    }
    next.days[key] = day

    const dow = fromKey(key).getDay()
    const ws = weekStartOf(key)
    const week = (next.weeks[ws] ??= { weekStart: ws, care: {} })
    if (dow === 6 && rand() < 0.8) week.care.besan = key
    if (dow === 0 && rand() < 0.7) week.care.oiling = key
  }
  // Sample goals across areas
  const start = addDays(todayKey, -DEMO_DAYS)
  const monthKey = todayKey.slice(0, 8) + '01'
  const goals: Goal[] = [
    { id: 'demo-g1', facet: 'deep', title: 'Deep work 20h', kind: 'hours', target: 20, period: 'week', createdAt: start, demo: true },
    { id: 'demo-g2', facet: 'fitness', title: 'Gym 5x', kind: 'sessions', target: 5, period: 'week', createdAt: start, demo: true },
    { id: 'demo-g3', facet: 'fitness', title: 'Eat right 6 days', kind: 'habit', habitId: 'eatright', target: 6, period: 'week', createdAt: start, demo: true },
    { id: 'demo-g4', facet: 'deep', title: 'Finish 2 books', kind: 'manual', target: 2, period: 'month', manual: { [monthKey]: 1 }, createdAt: start, demo: true },
    { id: 'demo-g5', facet: 'family', title: 'Family time 10h', kind: 'hours', target: 10, period: 'week', createdAt: start, demo: true },
  ]
  next.goals = [...next.goals.filter((g) => !g.demo), ...goals]

  // Past weekly reviews + this week's priorities
  const thisWeek = weekStartOf(todayKey)
  for (let w = 1; w <= 5; w++) {
    const ws = addDays(thisWeek, -7 * w)
    const week = (next.weeks[ws] ??= { weekStart: ws, care: {} })
    if (w === 1 || week.review) continue // leave last week unreviewed so the nudge shows; never overwrite real reviews
    week.review = {
      rating: 3 + Math.round(rand()),
      wentWell: pick(WINS),
      blockers: pick(MISS_REASONS),
      change: pick(LESSONS),
      completedAt: fromKey(addDays(ws, 6)).getTime(),
      demo: true,
    }
  }
  const tw = (next.weeks[thisWeek] ??= { weekStart: thisWeek, care: {} })
  tw.plan ??= {
    priorities: [
      { facet: 'deep', note: 'Ship GoML module • Read 20 min daily' },
      { facet: 'fitness', note: 'Gym 5 days' },
    ],
    demo: true,
  }

  for (let i = DEMO_DAYS; i >= 1; i--) syncExercise(next, addDays(todayKey, -i))
  // Eat Right follows the logged meals (same rule as the app)
  for (let i = DEMO_DAYS; i >= 1; i -= 7) syncEatRight(next, addDays(todayKey, -i))
  syncEatRight(next, addDays(todayKey, -1))

  next.settings.demoLoaded = true
  return next
}

export function withoutDemoData(data: AppData): AppData {
  const next: AppData = structuredClone(data)
  for (const [k, d] of Object.entries(next.days)) if (d.demo) delete next.days[k]
  next.goals = next.goals.filter((g) => !g.demo)
  for (const w of Object.values(next.weeks)) {
    if (w.review?.demo) delete w.review
    if (w.plan?.demo) delete w.plan
  }
  next.settings.demoLoaded = false
  return next
}
