import type { Food } from './data/foods'
/** Legacy (before auto-scoring): the day mode you picked by hand. Read only by the migration. */
export type DayMode = 'ceiling' | 'floor' | 'miss'
/** How a day went, scored automatically from what you did (you can change it). */
export type DayResult = 'productive' | 'unproductive' | 'missed'
/** Rewards you spend on a day: light = a tired day that doesn't count, break = day fully off, cheat = diet slack */
export type PassKind = 'light' | 'break' | 'cheat'
export type DayType = 'weekday' | 'weekend'
/** Your usual weekday and weekend routines */
export type TemplateKey = 'weekday' | 'weekend'
export type BlockStatus = 'completed' | 'missed'

/** Built-in block categories; your own categories use ids like "cat-…". */
export type BuiltInCategory =
  | 'deep'
  | 'fitness'
  | 'mind'
  | 'learning'
  | 'health'
  | 'care'
  | 'family'
  | 'meal'
  | 'work'
  | 'rest'
  | 'relax'

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export type Category = BuiltInCategory | (string & {})

/** A category you added in Routine (synced with settings). */
export interface CustomCategory {
  id: string
  label: string
  color: string // hex
  /** Life area its hours count toward on the dashboard (optional) */
  facet?: FacetId
}

/** Major life areas the dashboard reports on. */
export type BuiltInFacet = 'deep' | 'fitness' | 'mind' | 'learning' | 'family' | 'health' | 'nutrition' | 'sleep'
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export type FacetId = BuiltInFacet | (string & {})

/** A life area as you've set it up (synced). Deleting hides it so old goals still show. */
export interface LifeArea {
  id: FacetId
  label: string
  sub?: string
  /** hours = time invested; adherence = % kept (blocks + linked habits) */
  metric: 'hours' | 'adherence'
  /** Block categories whose time counts here */
  categories: string[]
  color: string
  /** Counts toward "Growth Hours" */
  growth: boolean
  /** Key into AREA_ICONS */
  icon: string
  hidden?: boolean
  /** Share of the day score (0 or missing = tracked, not scored) */
  weight?: number
  /** Daily goal in minutes (missing = 70% of what your routine plans) */
  goal?: { weekday?: number; weekend?: number }
}

export interface Block {
  id: string
  start: string // HH:MM
  end: string // HH:MM ("23:59" = end of day)
  title: string
  details: string
  category: Category
  /** Added on the day itself (quick add) — kept when you pick a mode */
  adhoc?: boolean
}

/** 'weekly' is legacy (old 1x-a-week care): moved to 'daily' with perWeek 1 on load */
export type HabitKind = 'daily' | 'weekly'

export interface Habit {
  id: string
  label: string
  kind: HabitKind
  /** Reminder times through the day (HH:MM), e.g. Meds at 9 AM, 2 PM and 9 PM */
  times?: string[]
  /** Legacy: Night Care pill (removed on load) */
  evening?: boolean
  /** Legacy: nudge time (becomes a reminder time on load) */
  nudgeAfter?: string
  /** Life facet this habit feeds into */
  facet?: FacetId
  /** Only on these weekdays (0 = Mon … 6 = Sun); unset = every day */
  days?: number[]
  /** A number of times a week, any days (instead of `days`) */
  perWeek?: number
}

export interface Reflection {
  win?: string // something positive today
  grateful?: string
  lesson?: string // a lesson to keep
  bother?: string // something bothering me
  why?: string // why it bothers me
  focus?: string // tomorrow's one focus
}

/** A day that doesn't count: travel, sick, a planned day out */
export type OffDay = 'off'

export interface DayLog {
  date: string // YYYY-MM-DD
  /** Legacy hand-picked mode (migrated to `light` / `result` on load) */
  mode?: DayMode
  /** Legacy planned mode for a future day (migrated to `light`) */
  plan?: DayMode
  /** Legacy: the old Light routine (removed on load) */
  light?: boolean
  /** Your own verdict when you changed the automatic one */
  result?: DayResult
  /** You saw and agreed with (or changed) this day's result the next morning */
  confirmed?: boolean
  /** Minutes actually done for blocks you only partly finished (block id → minutes) */
  minutes?: Record<string, number>
  /** A reward spent on this day */
  pass?: PassKind
  /** You planned this day yourself (edited, moved, cleared blocks): picking a mode keeps your blocks */
  custom?: boolean
  /** A day off your routine: doesn't count against the week, streaks or diet */
  off?: OffDay
  missReason?: string
  /** Template the snapshot came from */
  template?: TemplateKey
  /** Snapshot of blocks for this day — protects history from template edits */
  blocks: Block[]
  statuses: Record<string, BlockStatus>
  habits: Record<string, boolean>
  /** Meal plan check-offs by slot id */
  meals?: Record<string, MealLog>
  /** Anything eaten outside the plan's meals, with the time you had it */
  foodLog?: FoodEntry[]
  /** Water glasses (250 ml) */
  water?: number
  /** 1 (drained) – 5 (great) */
  energy?: number
  reflection?: Reflection
  updatedAt: number
  /** Created by the demo-data loader */
  demo?: boolean
}

export interface WeekReview {
  /** 1–5 overall week rating */
  rating?: number
  wentWell?: string
  blockers?: string
  change?: string
  completedAt?: number
  demo?: boolean
}

export interface WeekPriority {
  facet: FacetId
  note: string
}

export interface WeekPlan {
  /** Up to 3 focus areas for this week, set during the previous week's review */
  priorities: WeekPriority[]
  demo?: boolean
}

export interface WeekLog {
  weekStart: string // Monday YYYY-MM-DD
  /** Set automatically on change; used to merge across devices */
  updatedAt?: number
  /** weekly habit id -> date it was done */
  care: Record<string, string | undefined>
  review?: WeekReview
  plan?: WeekPlan
}

/** hours = facet time • sessions = days with a done facet block • habit = days a habit was kept • manual = you count */
export type GoalKind = 'hours' | 'sessions' | 'habit' | 'manual'
export type GoalPeriod = 'week' | 'month' | 'custom'

export interface Goal {
  id: string
  facet: FacetId
  title: string
  kind: GoalKind
  target: number
  period: GoalPeriod
  /** For kind = habit */
  habitId?: string
  /** For period = custom */
  start?: string
  end?: string
  /** Manual progress keyed by period start date ('custom' for custom goals) */
  manual?: Record<string, number>
  createdAt: string
  archived?: boolean
  demo?: boolean
}

/** Weekly targets. `ceiling` = Productive days for a Green week, `miss` = Missed days allowed. `floor` is unused (legacy). */
export interface Targets {
  ceiling: number
  floor: number
  miss: number
}

export type Theme = 'light' | 'dark' | 'system'

export interface Settings {
  targets: Targets
  theme: Theme
  /** Weekly hour targets per hours-facet; missing = auto from templates */
  facetTargets: Partial<Record<FacetId, number>>
  /** Daily reminder times (synced) */
  reminders?: Reminders
  /** Default habits already offered once (so deleting one sticks) */
  addedHabits?: string[]
  /** First-run checklist dismissed */
  onboardingDone?: boolean
  demoLoaded?: boolean
  /** When you last saved a backup file (ms) */
  lastBackupAt?: number
  /** Your life areas (undefined = the defaults) */
  lifeAreas?: LifeArea[]
  /** Categories you added for routine blocks */
  categories?: CustomCategory[]
  /** Built-in categories you removed from the picker */
  hiddenCategories?: string[]
  /** Dashboard widget layout (synced, so it matches on every device) */
  dashboard?: DashboardLayout
  /** Day score rules (missing = 70% and a third of each area) */
  scoring?: ScoringRules
  /** Version of the life-area layout (2 = scored areas) */
  areasVersion?: number
}

export interface ScoringRules {
  /** Day score (0–100) needed for a Productive day */
  threshold: number
  /** Every scored area must reach this share of its goal (0–1) */
  minShare: number
}

export type WidgetId = 'kpis' | 'facets' | 'goals' | 'insights' | 'trend' | 'calendar' | 'habits' | 'weekday' | 'mix' | 'wins' | 'blocks' | 'patterns'

export interface DashboardLayout {
  /** Every widget in the user's order */
  order: WidgetId[]
  /** Kept at the top, in order */
  pinned: WidgetId[]
  hidden: WidgetId[]
  /** Unpinned widgets move up when they need attention */
  smart: boolean
  /** Layout version (2 = minimal default) */
  v?: number
}

/** Bookkeeping for cross-device sync (set automatically, never by hand). */
export interface SyncMeta {
  /** Last-change time per whole section */
  sections: Partial<Record<'templates' | 'habits' | 'goals' | 'settings' | 'mealPlan' | 'myFoods', number>>
  /** Deletion times, e.g. "day:2026-11-18" or "week:2026-11-16" */
  tombstones: Record<string, number>
}

export interface Reminders {
  morning: string // HH:MM
  evening: string // HH:MM
  /** Remind before blocks in these life areas start */
  blockAreas?: FacetId[]
  /** How many minutes before a block starts (default 5) */
  blockLead?: number
  /** Block categories in those areas (kept up to date by the app; the server reads this) */
  blockCats?: string[]
  /** Names for those categories and for habits' areas, so notifications can say them (kept by the app) */
  labels?: Record<string, string>
}

/** One choice within a meal slot (no calories/grams by design: this is an adherence check). */
export interface MealOption {
  id: string
  label: string
  details?: string
  /** Not part of the plan (e.g. "Something else") */
  offPlan?: boolean
  /** Counts against the weekly eating-out allowance */
  eatingOut?: boolean
  /** Planned light meal for after eating out */
  afterEatingOut?: boolean
  /** What it's made of (food id + quantity in that food's unit) — used for estimates */
  items?: { food: string; qty: number }[]
  /** Food whose count the user adjusts directly (e.g. eggs: 2, 3, 4) */
  adjust?: string
}

export interface MealSlot {
  id: string
  time: string // HH:MM
  title: string
  details?: string
  options: MealOption[]
  /** Optional extras ticked alongside, e.g. the nuts with the salad */
  addOns?: { id: string; label: string; items?: { food: string; qty: number }[] }[]
  /** Skipping or going off-plan here means Eat Right is not met */
  main?: boolean
}

export interface MealPlan {
  slots: MealSlot[]
  /** Daily water target in 250 ml glasses */
  waterGlasses: number
  /** Eating-out / cheat meals allowed per week */
  eatOutPerWeek: number
  /** Daily estimate targets (from the meal cheat sheet) */
  targets?: { kcal: [number, number]; protein: [number, number]; carbs: [number, number]; fat: [number, number] }
}

export interface LoggedFood {
  /** Food list id when recognised; otherwise just a note */
  food?: string
  name: string
  qty: number
}

/** A food logged at a time of day, outside the planned meals (snacks, cheat meals, anything). */
export interface FoodEntry extends LoggedFood {
  id: string
  time: string // HH:MM
}

export interface MealLog {
  status: 'done' | 'skipped'
  /** Selected plan options (multi-select) */
  optionIds?: string[]
  /** Older single-choice logs */
  optionId?: string
  /** Per option: count of its adjustable food, or a serving multiplier */
  servings?: Record<string, number>
  addOns?: string[]
  /** Foods typed in your own words */
  extras?: LoggedFood[]
  text?: string
}

export interface AppData {
  version: 2
  meta?: SyncMeta
  mealPlan: MealPlan
  /** Your own foods: built from ingredients or "like" a listed food (searchable like the built-in list) */
  myFoods?: Food[]
  templates: Record<TemplateKey, Block[]>
  habits: Habit[]
  days: Record<string, DayLog>
  weeks: Record<string, WeekLog>
  goals: Goal[]
  settings: Settings
}

export type WeekHealth = 'green' | 'amber' | 'red'
