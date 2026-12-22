import { upgradeSettings } from '../../supabase/functions/_shared/rules.ts'
import type { AppData, Block, Habit, Settings, TemplateKey } from '../types'

type Row = [start: string, end: string, title: string, details: string, category: string]

const build = (prefix: string, rows: Row[]): Block[] =>
  rows.map(([start, end, title, details, category], i) => ({
    id: `${prefix}-${String(i + 1).padStart(2, '0')}`,
    start,
    end,
    title,
    details,
    category,
  }))

/** The routines a new device starts with. */
const WEEKDAY: Row[] = [
  ['05:00', '05:15', 'Morning Reset', 'Jal neti • Warm water', 'health'],
  ['05:15', '06:15', 'Yoga & Mind', 'Stretch • Yoga • Meditate', 'mind'],
  ['06:15', '06:30', 'Gym Prep', 'Prep • Leave for gym', 'fitness'],
  ['06:30', '08:30', 'Gym', 'Workout • Back by 8:30', 'fitness'],
  ['08:30', '09:30', 'Shake & Bath', 'Protein drink • Bath', 'health'],
  ['09:30', '10:30', 'Morning Sitting', '1 hr priority task', 'deep'],
  ['10:30', '11:00', 'Breakfast & Leave', 'Quick meal • Commute', 'meal'],
  ['11:00', '17:00', 'Office', 'Work block • Back at 5:00', 'work'],
  ['17:00', '18:00', 'Cardio & Dinner', '15m cardio • Early dinner • Family', 'fitness'],
  ['18:00', '19:30', 'Bunny Time', 'Park • Play • Dinner prep', 'family'],
  ['19:30', '21:00', 'Evening Sitting', 'Triphala • GoML • News • Speech • Journal', 'deep'],
  ['21:00', '21:30', 'Night Care', 'Meds • 5m steam • Brush', 'care'],
  ['21:30', '22:00', 'Reading', 'Kindle or physical book', 'learning'],
]

/** Your usual weekend: same 5 AM start and gym, more growth and family time. */
const WEEKEND: Row[] = [
  ['05:00', '05:15', 'Morning Reset', 'Jal neti • Warm water', 'health'],
  ['05:15', '06:15', 'Yoga & Mind', 'Stretch • Yoga • Meditate', 'mind'],
  ['06:15', '08:30', 'Gym', 'Leave ~6:30 • Back by 8:30', 'fitness'],
  ['08:30', '10:00', 'Slow Morning', 'Shake • Scrub/Oil • Bath • Breakfast', 'health'],
  ['10:00', '12:30', 'Deep Block', '2.5 hrs • 45m Pomodoros', 'deep'],
  ['12:30', '13:30', 'Bunny Time', 'Play • Park', 'family'],
  ['13:30', '15:30', 'Lunch & Rest', 'Lunch • Nap', 'meal'],
  ['15:30', '17:00', 'Learning Block', 'Course • Reading • GoML', 'learning'],
  ['17:00', '18:00', 'Cardio & Dinner', '15–20m cardio • Early dinner', 'fitness'],
  ['18:00', '20:00', 'Family & Fun', 'Outing • Chess • Math • Triphala 7:30', 'family'],
  ['20:00', '21:00', 'Evening Sitting', 'Journal • Speech • Plan the week', 'deep'],
  ['21:00', '21:30', 'Night Care', 'Meds • 5m steam • Brush', 'care'],
  ['21:30', '22:00', 'Reading', 'Kindle or physical book', 'learning'],
]

export const defaultTemplates = (): Record<TemplateKey, Block[]> => ({
  weekday: build('wdc', WEEKDAY),
  weekend: build('wkn', WEEKEND),
})

export const defaultHabits = (): Habit[] => [
  { id: 'meds', label: 'Meds', kind: 'daily', facet: 'fitness' },
  { id: 'triphala', label: 'Triphala', kind: 'daily', times: ['19:30'], facet: 'fitness' },
  { id: 'steam', label: 'Steam', kind: 'daily', facet: 'fitness' },
  { id: 'brush', label: 'Brush', kind: 'daily', facet: 'fitness' },
  { id: 'eatright', label: 'Eat right', kind: 'daily', facet: 'fitness' },
  { id: 'sleep', label: 'Slept on time', kind: 'daily', facet: 'fitness' },
  { id: 'exercise', label: 'Exercise', kind: 'daily', facet: 'fitness' },
  { id: 'besan', label: 'Besan Scrub', kind: 'daily', perWeek: 1 },
  { id: 'oiling', label: 'Oiling', kind: 'daily', perWeek: 1 },
]

export const defaultSettings = (): Settings => upgradeSettings<Settings>({ theme: 'system', addedHabits: ['exercise', 'sleep'] })

export const createDefaultData = (): AppData => ({
  version: 2,
  templates: defaultTemplates(),
  habits: defaultHabits(),
  days: {},
  weeks: {},
  goals: [],
  settings: defaultSettings(),
})

export const TEMPLATE_LABELS: Record<TemplateKey, string> = {
  weekday: 'Weekday',
  weekend: 'Weekend',
}
