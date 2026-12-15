/**
 * Pure reminder logic shared by the server function (Deno) and unit tests (Vitest).
 * No imports, no I/O.
 */

export type ReminderKind = 'morning' | 'evening'

export interface ReminderSub {
  tz: string
  morning: string // HH:MM local
  evening: string // HH:MM local
  last_morning: string | null // YYYY-MM-DD local date last sent
  last_evening: string | null
}

/** Minimal shape of a logged day used to personalise the text. */
export interface DayLite {
  /** Legacy (older app versions) */
  mode?: 'ceiling' | 'floor' | 'miss'
  plan?: 'ceiling' | 'floor' | 'miss'
  /** Light routine day */
  light?: boolean
  /** Light / break pass: a day off, no nudges */
  pass?: 'light' | 'break' | 'cheat'
  habits?: Record<string, boolean>
  /** Travel / sick day: no nudges */
  off?: string
  statuses?: Record<string, string>
  blocks?: unknown[]
  reflection?: Record<string, string | undefined>
}

/** Send within this many minutes after the chosen time (cron runs every 5 min). */
export const SEND_WINDOW_MIN = 90

export function localNow(now: Date, tz: string): { date: string; minutes: number } {
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now)
  } catch {
    return localNow(now, 'Asia/Kolkata')
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) }
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/** Which reminders are due right now for this subscription (at most once per local day each). `evening` overrides the evening time (e.g. on review days). */
export function dueReminders(sub: ReminderSub, now: Date, override: { evening?: string } = {}): { kind: ReminderKind; date: string }[] {
  const { date, minutes } = localNow(now, sub.tz || 'Asia/Kolkata')
  const out: { kind: ReminderKind; date: string }[] = []
  for (const kind of ['morning', 'evening'] as const) {
    const at = toMin((kind === 'evening' && override.evening) || sub[kind] || (kind === 'morning' ? '09:30' : '21:00'))
    const last = kind === 'morning' ? sub.last_morning : sub.last_evening
    if (minutes >= at && minutes < at + SEND_WINDOW_MIN && last !== date) out.push({ kind, date })
  }
  return out
}

/** Anything ticked or answered that day */
const logged = (day?: DayLite | null) => !!day && (Object.keys(day.statuses ?? {}).length > 0 || Object.values(day.habits ?? {}).some(Boolean) || !!day.mode)

/** Notification text. Kept short and generic: it shows on the lock screen. */
export function reminderMessage(kind: ReminderKind | 'test', day?: DayLite | null) {
  if (kind === 'test') return { title: 'Reminders are on ✅', body: 'You will get a nudge each morning and evening', tag: 'test', url: '/' }
  if (kind === 'morning') {
    const light = day?.light || day?.mode === 'floor' || day?.plan === 'floor'
    return {
      title: 'Good morning ☀️',
      body: light ? 'Light day today • Tick blocks as you go' : 'Tick blocks as you go • Your day scores itself',
      tag: 'morning',
      url: '/',
    }
  }
  if (!logged(day)) return { title: 'Update what you did today 🌙', body: 'Nothing ticked yet • An empty day counts as missed', tag: 'evening', url: '/' }
  const reflected = Object.values(day?.reflection ?? {}).some(Boolean)
  return {
    title: 'Update what you did today 🌙',
    body: reflected ? 'Mark any misses • Plan tomorrow' : 'Mark any misses • Write your check-in',
    tag: 'evening',
    url: '/',
  }
}

/* ---------- Smart reminders ---------- */

/** Minimal saved state the smart rules read. */
export interface StateLite {
  days?: Record<string, DayLite>
  weeks?: Record<string, { review?: { completedAt?: number } }>
}

const pad = (n: number) => String(n).padStart(2, '0')
const keyOf = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
const shift = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return keyOf(d)
}
/** Monday = 0 … Sunday = 6 */
const dow = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7

/** Week start of the review to nudge about on this date (Sunday → this week, Monday → last week), or null. */
export function reviewWeekDue(state: StateLite | null, date: string): string | null {
  const d = dow(date)
  if (d !== 6 && d !== 0) return null
  const ws = d === 6 ? shift(date, -6) : shift(date, -7)
  if (state?.weeks?.[ws]?.review?.completedAt) return null
  const any = Array.from({ length: 7 }, (_, i) => logged(state?.days?.[shift(ws, i)])).some(Boolean)
  return any ? ws : null
}

/** When you usually finish your review (median local time of past reviews), clamped to 7 AM–11 PM. Needs 2+ reviews. */
export function usualReviewTime(state: StateLite | null, tz: string): string | null {
  const mins = Object.values(state?.weeks ?? {})
    .map((w) => w.review?.completedAt)
    .filter((t): t is number => typeof t === 'number')
    .map((t) => localNow(new Date(t), tz).minutes)
    .sort((a, b) => a - b)
  if (mins.length < 2) return null
  // Nudge 15 minutes before you usually finish
  const m = Math.min(23 * 60, Math.max(7 * 60, mins[Math.floor(mins.length / 2)] - 15))
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`
}

/**
 * Smart text: the evening nudge is skipped when the day is fully logged
 * (something ticked, every block ticked, check-in written) and no review is due; it
 * counts what's still open, and leads with the weekly review when due.
 * Returns null when there's nothing to nudge about.
 */
export function smartMessage(kind: ReminderKind, day: DayLite | null, reviewDue = false) {
  if (day?.off || day?.pass === 'light' || day?.pass === 'break') return null // a day off: routine paused
  if (kind === 'morning') return reminderMessage('morning', day)
  const total = day?.blocks?.length ?? 0
  const open = total - Object.keys(day?.statuses ?? {}).length
  const reflected = Object.values(day?.reflection ?? {}).some(Boolean)
  const allLogged = logged(day) && open <= 0 && reflected
  if (allLogged && !reviewDue) return null
  if (reviewDue && allLogged) return { title: 'Weekly review time 📋', body: 'Today is logged • 10 minutes to review the week', tag: 'review', url: '/' }
  const base = reminderMessage('evening', day)
  const todo = [!logged(day) ? 'Nothing ticked yet' : open > 0 ? `${open} block${open > 1 ? 's' : ''} still open` : null, !reflected ? 'Write your check-in' : null].filter(Boolean).join(' • ')
  return {
    ...base,
    title: reviewDue ? 'Log today • then your weekly review 📋' : base.title,
    body: todo || base.body,
  }
}

/* ---------- Block and habit reminders ---------- */

/** What the planner reads from the synced state (the app writes all of it). */
export interface PlanState extends StateLite {
  days?: Record<string, DayLite & { custom?: boolean; blocks?: BlockLite[] }>
  templates?: Record<string, BlockLite[]>
  habits?: HabitLite[]
  settings?: { reminders?: { blockCats?: string[]; labels?: Record<string, string>; blockLead?: number } }
}
export interface BlockLite {
  id: string
  start: string
  title: string
  category: string
  /** What to do in it: one per line or separated by dots */
  details?: string
}
export interface HabitLite {
  id: string
  label: string
  kind?: string
  days?: number[]
  perWeek?: number
  facet?: string
  /** Reminder times, HH:MM */
  times?: string[]
}

/** Cron runs every 5 minutes: each run covers the 5 minutes starting at its slot, so every time is sent once (on time for times on the 5s). */
export const SLOT_MIN = 5
/** Block reminders come this many minutes before the block starts, unless you chose otherwise. */
export const BLOCK_LEAD_MIN = 5

/** The block's details on one line, cut to fit a notification. */
export const reminderDetail = (details?: string, max = 110) => {
  const line = (details ?? '')
    .split(/\n|•/)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(' • ')
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line
}

export const fmt12 = (hhmm: string) => {
  const m = toMin(hhmm)
  const h = Math.floor(m / 60) % 24
  return `${h % 12 || 12}:${pad(m % 60)} ${h < 12 ? 'AM' : 'PM'}`
}
/**
 * Short, glanceable reminders. A block: its title, then what to do in it
 * (its details, if any), then category and start time, a few minutes before it starts (5 unless you chose otherwise) (blocks in the life areas you picked). A
 * habit: its name, then the area it counts toward, at the time you set.
 * Only what falls in this run's 5-minute slot. Nothing on days that don't count or pass days,
 * nothing for a block already ticked, and nothing for a habit resting today,
 * done for the week, or (with a single time) already ticked.
 */
export function plannedReminders(state: PlanState | null, date: string, minutes: number) {
  const out: { title: string; body: string; tag: string; url: string }[] = []
  if (!state) return out
  const day = state.days?.[date]
  if (day?.off || day?.pass === 'light' || day?.pass === 'break') return out
  const from = Math.floor(minutes / SLOT_MIN) * SLOT_MIN
  const inSlot = (m: number) => m >= from && m < from + SLOT_MIN
  const label = (id?: string) => (id && state.settings?.reminders?.labels?.[id]) || ''

  const cats = new Set(state.settings?.reminders?.blockCats ?? [])
  const lead = Math.max(0, Math.min(180, Math.round(state.settings?.reminders?.blockLead ?? BLOCK_LEAD_MIN)))
  if (cats.size) {
    const own = day && ((day.blocks?.length ?? 0) > 0 || day.custom)
    const blocks = (own ? day!.blocks : state.templates?.[dow(date) >= 5 ? 'weekend' : 'weekday']) ?? []
    for (const b of blocks as BlockLite[]) {
      if (!b?.start || !cats.has(b.category) || !inSlot(toMin(b.start) - lead) || day?.statuses?.[b.id]) continue
      const when = [label(b.category), fmt12(b.start)].filter(Boolean).join(' • ')
      out.push({ title: b.title, body: [reminderDetail(b.details), when].filter(Boolean).join('\n'), tag: `block-${date}-${b.id}`, url: '/' })
    }
  }

  const ws = shift(date, -dow(date))
  const weekTicks = (id: string) => Array.from({ length: 7 }, (_, i) => state.days?.[shift(ws, i)]?.habits?.[id]).filter(Boolean).length
  for (const h of state.habits ?? []) {
    const times = (h.times ?? []).filter(Boolean).sort()
    if (!times.length || (h.kind && h.kind !== 'daily')) continue
    if (h.days?.length && !h.days.includes(dow(date))) continue
    if (h.perWeek && weekTicks(h.id) >= h.perWeek) continue
    // One tick a day: with several times (Meds 3×), every reminder still goes
    if (times.length === 1 && day?.habits?.[h.id]) continue
    times.forEach((t, i) => {
      if (!inSlot(toMin(t))) return
      out.push({ title: h.label, body: label(h.facet) || 'Habit', tag: `habit-${h.id}-${i}`, url: '/' })
    })
  }
  return out
}
