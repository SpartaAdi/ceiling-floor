import type { CoachSettings, DayRanges, Knows, RangeEntry, Reason, RoutineEntry, Sleep } from '../supabase/functions/_shared/rules.ts'

export type { Answer, CoachSettings, DayRanges, Knows, Pattern, Range, RangeEntry, Reason, Sleep } from '../supabase/functions/_shared/rules.ts'

/** How a day went, scored from what you did (you can change it). */
export type DayResult = 'productive' | 'unproductive' | 'missed'
export type DayType = 'weekday' | 'weekend'
/** Your usual weekday and weekend routines */
export type TemplateKey = DayType
export type BlockStatus = 'completed' | 'missed'

export interface Block {
  id: string
  start: string // HH:MM
  end: string // HH:MM ("23:59" = end of day)
  title: string
  details: string
  /** Decides the life area ("other" = Everything else) */
  category: string
  /** Added on the day itself */
  adhoc?: boolean
}

export interface Habit {
  id: string
  label: string
  /** 'weekly' is legacy: moved to 'daily' with perWeek 1 on load */
  kind: 'daily' | 'weekly'
  /** Reminder times through the day (HH:MM), e.g. Meds at 9 AM and 9 PM */
  times?: string[]
  /** Only on these weekdays (0 = Mon … 6 = Sun); unset = every day */
  days?: number[]
  /** A number of times a week, any days (instead of `days`) */
  perWeek?: number
  /** From the previous version */
  facet?: string
}

export interface DayLog {
  date: string // YYYY-MM-DD
  /** The day's own copy of its blocks: protects history from routine edits */
  blocks: Block[]
  statuses: Record<string, BlockStatus>
  /** Minutes actually done, when they differ from the block's length */
  minutes?: Record<string, number>
  habits: Record<string, boolean>
  /** Your own verdict when you changed the automatic one */
  result?: DayResult
  /** The day is closed: nothing left to confirm */
  confirmed?: boolean
  /** Touched but not closed yet */
  draft?: boolean
  /** You planned this day yourself, so an empty day stays empty */
  custom?: boolean
  /** A day that doesn't count: travel, sick, a planned day out */
  off?: 'off'
  template?: TemplateKey
  /** The night before this day */
  sleep?: Sleep
  /** Why a block was missed, by block */
  why?: Record<string, Reason>
  /** What happened, in your own words */
  note?: string
  /** The tip Gemini wrote for the next day */
  next?: { text: string }
  /** What the coach knows about you; only the latest day that has it counts */
  knows?: Knows
  updatedAt: number
  /** When each tick, each block and the plan as a whole last changed, so two devices can fill in the same day (sync only) */
  edits?: Record<string, number>

  // Kept from the previous version and never changed
  pass?: string
  meals?: Record<string, unknown>
  foodLog?: unknown[]
  water?: number
  energy?: number
  reflection?: unknown
}

/** Kept from the previous version and never changed */
export interface WeekLog {
  weekStart: string
  updatedAt?: number
  care?: Record<string, string | undefined>
  [key: string]: unknown
}

export interface LifeArea {
  id: string
  label: string
  categories: string[]
  /** hex */
  color: string
  /** Healthy floor and ceiling in minutes; an area without one is not judged */
  range?: DayRanges
  hidden?: boolean
  // Only read by the previous version
  sub?: string
  metric?: string
  growth?: boolean
  icon?: string
  weight?: number
  goal?: { weekday?: number; weekend?: number }
}

export type Theme = 'light' | 'dark' | 'system'
export type NoteKind = 'morning' | 'slip' | 'nudge' | 'close' | 'week'

export interface Reminders {
  morning: string // HH:MM
  evening: string // HH:MM
  /** Kinds you switched off */
  mute?: NoteKind[]
}

export interface Settings {
  theme: Theme
  reminders?: Reminders
  lifeAreas?: LifeArea[]
  /** Block categories from the previous version; `facet` is the area they count toward */
  categories?: { id: string; label: string; color: string; facet?: string }[]
  /** 3 = areas with healthy ranges */
  areasVersion?: number
  /** Floors and ceilings by date, so changing them never rewrites earlier days */
  rangeLog?: RangeEntry[]
  /** The weekday routine by date, so older days are never held against new times */
  routineLog?: RoutineEntry[]
  /** Tips, routine reviews and what you answered */
  coach?: CoachSettings
  /** Default habits already offered once (so deleting one sticks) */
  addedHabits?: string[]
  /** When you last saved a backup file (ms) */
  lastBackupAt?: number
  demoLoaded?: boolean
  /** From the previous version */
  facetTargets?: Record<string, number>
}

/** Bookkeeping for cross-device sync (set automatically, never by hand). */
export interface SyncMeta {
  /** Last-change time per whole section */
  sections: Partial<Record<'templates' | 'habits' | 'goals' | 'settings' | 'mealPlan' | 'myFoods', number>>
  /** Deletion times, e.g. "day:2026-11-18" or "week:2026-11-16" */
  tombstones: Record<string, number>
}

export interface AppData {
  version: 2
  meta?: SyncMeta
  templates: Record<TemplateKey, Block[]>
  habits: Habit[]
  days: Record<string, DayLog>
  settings: Settings
  // Kept from the previous version and never changed
  weeks: Record<string, WeekLog>
  goals: Record<string, unknown>[]
  mealPlan?: unknown
  myFoods?: unknown[]
}
