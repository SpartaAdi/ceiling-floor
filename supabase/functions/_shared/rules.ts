/**
 * The day rules, in one place: used by the app and by the notification server,
 * so both always agree. Pure functions, no imports.
 *
 *  Productive = did I do what I planned (75% planned time, 25% due habits, 70 or more)
 *  Balance    = was it the right mix (minutes over a ceiling or under a floor)
 */

export interface Range { floor: number; ceiling: number }
export interface DayRanges { weekday: Range; weekend: Range }
export interface RArea { id: string; label: string; categories: string[]; color: string; range?: DayRanges; hidden?: boolean }
export interface RBlock { id: string; start: string; end: string; title: string; category: string; details: string }
export interface RHabit { id: string; label: string; kind?: string; days?: number[]; perWeek?: number; times?: string[] }
export interface RDay {
  date?: string
  blocks?: RBlock[]
  statuses?: Record<string, string>
  minutes?: Record<string, number>
  habits?: Record<string, boolean>
  result?: string
  confirmed?: boolean
  /** Touched but not closed yet (set by this version; older days never have it) */
  draft?: boolean
  custom?: boolean
  off?: string
  pass?: string
  template?: string
  meals?: Record<string, unknown>
  foodLog?: unknown[]
  water?: number
  energy?: number
  reflection?: unknown
  /** The night before this day */
  sleep?: Sleep
  /** Why a block was missed */
  why?: Record<string, Reason>
  /** What happened, in your own words */
  note?: string
  /** The tip Gemini wrote for the day after this one */
  next?: { text: string }
  /** What the coach knows about you; only the latest day that has it counts */
  knows?: Knows
}
export interface Sleep { bed: string; wake: string }
/** 'late' is an old one: it did not say why you were late */
export type Reason = 'woke' | 'over' | 'busy' | 'came' | 'tired' | 'distracted' | 'time' | 'forgot' | 'late'
/** Something the coach noticed about you, with the days that showed it */
export interface Pattern { id: string; kind: 'trap' | 'helps' | 'about'; text: string; days: string[] }
/** `notTrue`: what it noticed and you said is wrong */
export interface Knows { patterns: Pattern[]; notTrue: string[] }
/** What you said about a block of a suggested routine */
export interface Answer {
  date: string
  id: string
  title: string
  why: 'time' | 'long' | 'short' | 'fixed' | 'drop' | 'text'
  /** Where the block was when you said it */
  start: string
  end: string
  text?: string
}
export interface CoachSettings {
  /** false = switched off */
  tips?: boolean
  routine?: boolean
  ai?: boolean
  /** Reviews count the days after your last answer */
  since?: string
  /** Not before this day */
  wait?: string
  /** You said the routine fits */
  fixed?: string
  answers?: Answer[]
  /** Wake and bed time of the routine you took over */
  target?: Sleep
}
/** The weekday routine as it was from a date on: id, start, end */
export interface RoutineEntry { from: string; blocks: [string, string, string][] }
/** Ranges as they were from a date on ('' = from the start) */
export interface RangeEntry { from: string; ranges: Record<string, DayRanges> }
export interface RSettings {
  lifeAreas?: RArea[]
  categories?: { id: string; label: string; color: string; facet?: string }[]
  areasVersion?: number
  rangeLog?: RangeEntry[]
  routineLog?: RoutineEntry[]
  coach?: CoachSettings
}
export interface RState {
  templates?: Record<string, RBlock[]>
  habits?: RHabit[]
  days?: Record<string, RDay>
  settings?: RSettings
}
export interface Clock { date: string; minutes: number }

export const PRODUCTIVE_AT = 70
export const BALANCED_AT = 25
export const WEEK_AIM = 5

// ---------- dates and times (keys are YYYY-MM-DD, never shifted by a time zone) ----------
const utc = (key: string) => {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
export const addDays = (key: string, n: number) => {
  const d = utc(key)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
/** 0 = Monday … 6 = Sunday */
export const dow = (key: string) => (utc(key).getUTCDay() + 6) % 7
export const weekStartOf = (key: string) => addDays(key, -dow(key))
export const dayTypeOf = (key: string): 'weekday' | 'weekend' => (dow(key) > 4 ? 'weekend' : 'weekday')

export const startMin = (b: { start: string }) => Number(b.start.slice(0, 2)) * 60 + Number(b.start.slice(3, 5))
/** Minutes from the block's own midnight: 23:59 is the end of the day, an earlier end is next morning. */
export const endMin = (b: { start: string; end: string }) => {
  const raw = Number(b.end.slice(0, 2)) * 60 + Number(b.end.slice(3, 5))
  const e = raw >= 1439 ? 1440 : raw
  return e <= startMin(b) ? e + 1440 : e
}
export const blockLen = (b: { start: string; end: string }) => endMin(b) - startMin(b)

// ---------- words ----------
/** 450 → "7:30 am" */
export const clockText = (m: number) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m % 1440 < 720 ? 'am' : 'pm'}`
/** 105 → "1h 45m" */
export const durText = (m: number) => (m < 60 ? `${m}m` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m / 60}h`)

// ---------- life areas and their healthy ranges ----------
const range = (a: number, b: number, c: number, d: number): DayRanges => ({ weekday: { floor: a, ceiling: b }, weekend: { floor: c, ceiling: d } })
/** metric, growth, icon and weight are only there for the previous version of the app. */
export const DEFAULT_AREAS = [
  { id: 'deep', label: 'Work & Growth', categories: ['deep', 'learning'], color: '#3b74e6', range: range(90, 180, 120, 240), metric: 'hours', growth: true, icon: 'brain', weight: 40 },
  { id: 'fitness', label: 'Body & Mind', categories: ['fitness', 'mind'], color: '#0c8f72', range: range(90, 180, 90, 210), metric: 'hours', growth: true, icon: 'dumbbell', weight: 35 },
  { id: 'family', label: 'Family & Rest', categories: ['family', 'relax'], color: '#b98500', range: range(120, 240, 180, 420), metric: 'hours', growth: false, icon: 'heart', weight: 25 },
] as (RArea & { range: DayRanges; metric: string; growth: boolean; icon: string; weight: number })[]

/** Names and colours that shipped before; only these are replaced, never ones you chose. */
const OLD_LOOK: Record<string, { label: string; color: string }> = {
  deep: { label: 'Work & Growth', color: '#2563EB' },
  fitness: { label: 'Fitness & Care', color: '#0D9488' },
  family: { label: 'Family & Chill', color: '#DB2777' },
}
/** Areas from much older versions that folded into the three. */
const LEGACY_AREA: Record<string, string> = { learning: 'deep', mind: 'fitness', health: 'fitness', nutrition: 'fitness', sleep: 'fitness' }

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))
const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

const currentRanges = (areas: RArea[]) => {
  const out: Record<string, DayRanges> = {}
  for (const a of areas) if (!a.hidden && a.range) out[a.id] = clone(a.range)
  return out
}

/** Gives older settings the healthy ranges. The same input gives the same output on every device. */
export function upgradeSettings<T extends RSettings>(settings: T): T {
  if ((settings.areasVersion ?? 0) >= 3 && settings.lifeAreas && settings.rangeLog?.length) return settings
  let areas: RArea[]
  if (!settings.lifeAreas?.length) areas = clone(DEFAULT_AREAS)
  else if ((settings.areasVersion ?? 0) >= 3) areas = clone(settings.lifeAreas)
  else {
    areas = clone(settings.lifeAreas).map((a) => {
      if (a.id === 'office' || a.id === 'chores') return { ...a, hidden: true }
      const def = DEFAULT_AREAS.find((d) => d.id === a.id)
      const old = OLD_LOOK[a.id]
      if (!def || !old) return a
      return {
        ...a,
        label: a.label === old.label ? def.label : a.label,
        color: a.color?.toLowerCase() === old.color.toLowerCase() ? def.color : a.color,
        categories: a.id === 'fitness' ? a.categories.filter((c) => c !== 'health' && c !== 'care') : a.categories,
        range: a.range ?? clone(def.range),
      }
    })
  }
  return { ...settings, lifeAreas: areas, areasVersion: 3, rangeLog: settings.rangeLog?.length ? settings.rangeLog : [{ from: '', ranges: currentRanges(areas) }] }
}

/** Notes today's floors and ceilings, so changing them never rewrites earlier days. */
export function withRangeLog<T extends RSettings>(settings: T, today: string): T {
  const log = settings.rangeLog ?? []
  const now = currentRanges(settings.lifeAreas ?? [])
  if (log.length && sameJson(log[log.length - 1].ranges, now)) return settings
  const kept = log.filter((e) => e.from < today)
  if (kept.length && sameJson(kept[kept.length - 1].ranges, now)) return { ...settings, rangeLog: kept }
  return { ...settings, rangeLog: [...kept, { from: kept.length ? today : '', ranges: now }] }
}

const entryOn = (settings: RSettings | undefined, date: string) => {
  const log = settings?.rangeLog ?? []
  return [...log].reverse().find((e) => e.from <= date) ?? log[0]
}

/** Floor and ceiling per judged area, as they were on a date. */
export function rangesOn(settings: RSettings | undefined, date: string, type = dayTypeOf(date)): Record<string, Range> {
  return Object.fromEntries(Object.entries(entryOn(settings, date)?.ranges ?? {}).map(([id, r]) => [id, r[type]]))
}

/** The life area a block category counts toward; null = Everything else. */
export function areaOf(settings: RSettings | undefined, category: string, date?: string): string | null {
  const areas = settings?.lifeAreas ?? DEFAULT_AREAS
  let id = areas.find((a) => a.categories.includes(category))?.id
  if (!id) {
    const facet = settings?.categories?.find((c) => c.id === category)?.facet
    id = facet && !areas.some((a) => a.id === facet) ? LEGACY_AREA[facet] : facet
  }
  const area = areas.find((a) => a.id === id)
  if (!area) return null
  if (area.hidden && !(date && entryOn(settings, date)?.ranges[area.id])) return null
  return area.id
}

// ---------- habits ----------
export const weekTicks = (state: RState, id: string, date: string, except?: string) => {
  const ws = weekStartOf(date)
  let n = 0
  for (let i = 0; i < 7; i++) {
    const k = addDays(ws, i)
    if (k !== except && state.days?.[k]?.habits?.[id]) n++
  }
  return n
}
/** Times a week: counts when ticked, or once the days left are just enough for the ticks still needed. */
export function habitState(state: RState, h: RHabit, date: string): 'due' | 'optional' | 'rest' {
  if (h.perWeek) {
    if (state.days?.[date]?.habits?.[h.id]) return 'due'
    const need = h.perWeek - weekTicks(state, h.id, date, date)
    return need > 0 && need >= 7 - dow(date) ? 'due' : 'optional'
  }
  return h.days?.length && !h.days.includes(dow(date)) ? 'rest' : 'due'
}
export const dueHabits = (state: RState, date: string): RHabit[] =>
  (state.habits ?? []).filter((h) => h.kind !== 'weekly' && habitState(state, h, date) === 'due')

// ---------- balance ----------
export interface Balance {
  /** Minutes outside the ranges as a share of the day, 0–100 */
  pct: number
  ok: boolean
  /** Minutes over (+) or under (−) per area, largest first */
  off: { id: string; min: number }[]
}

export function balanceOf(minutes: Record<string, number>, ranges: Record<string, Range>): Balance {
  let total = 0
  let floors = 0
  const off: Balance['off'] = []
  for (const [id, r] of Object.entries(ranges)) {
    const m = minutes[id] ?? 0
    total += m
    floors += r.floor
    if (m > r.ceiling) off.push({ id, min: m - r.ceiling })
    else if (m < r.floor) off.push({ id, min: m - r.floor })
  }
  off.sort((a, b) => Math.abs(b.min) - Math.abs(a.min))
  const sum = off.reduce((a, x) => a + Math.abs(x.min), 0)
  const pct = Math.min(100, Math.round((100 * sum) / (Math.max(total, floors) || 1)))
  return { pct, ok: pct <= BALANCED_AT, off }
}

// ---------- one day ----------
export type Result = 'productive' | 'unproductive' | 'missed' | 'open' | 'off' | 'none'
export interface DayEval {
  date: string
  phase: 'past' | 'today' | 'future'
  /** Final: nothing left to confirm */
  closed: boolean
  off: boolean
  /** Minutes planned in judged areas */
  planned: number
  /** Minutes per judged area: planned, done, and what the balance uses (today: everything not missed) */
  plan: Record<string, number>
  done: Record<string, number>
  use: Record<string, number>
  /** Ended blocks with no tick */
  open: string[]
  /** 0–100 */
  score: number
  result: Result
  /** The verdict is your own */
  changed: boolean
  /** It has blocks */
  hasPlan: boolean
  logged: boolean
  ranges: Record<string, Range>
  balance: Balance | null
}

/** The routine a day follows: by the calendar, unless you switched it (a holiday, a working Saturday). */
export const routineOf = (day: RDay | undefined, date: string): 'weekday' | 'weekend' =>
  day?.template === 'weekday' || day?.template === 'weekend' ? day.template : dayTypeOf(date)

/** A day's blocks: its own once it has any (or you planned it), else the usual routine. */
export function blocksOf(state: RState, date: string): RBlock[] {
  const day = state.days?.[date]
  if (day?.blocks && (day.custom || day.blocks.length)) return day.blocks
  return state.templates?.[routineOf(day, date)] ?? []
}

/** Also the light and break days of the previous version */
export const isOff = (day: RDay | undefined) => !!day?.off || day?.pass === 'light' || day?.pass === 'break'
/** Only meals, water or notes from the older version */
const oldNotes = (day: RDay) =>
  Object.keys(day.meals ?? {}).length > 0 || !!day.foodLog?.length || !!day.water || !!day.energy || Object.keys((day.reflection as object) ?? {}).length > 0
const didSomething = (day: RDay) => Object.values(day.statuses ?? {}).includes('completed') || Object.values(day.habits ?? {}).some(Boolean)
export const isLogged = (day: RDay | undefined): boolean =>
  !!day && (didSomething(day) || Object.keys(day.statuses ?? {}).length > 0 || oldNotes(day) || !!day.result || !!day.confirmed || isOff(day))

export const doneMinutes = (day: RDay | undefined, b: RBlock) =>
  day?.statuses?.[b.id] === 'completed' ? (day.minutes?.[b.id] ?? blockLen(b)) : 0

function beforeFirstLog(state: RState, date: string) {
  for (const [k, d] of Object.entries(state.days ?? {})) if (k <= date && isLogged(d)) return false
  return true
}

export function evaluate(state: RState, date: string, clock: Clock): DayEval {
  const day = state.days?.[date]
  const phase = date < clock.date ? 'past' : date > clock.date ? 'future' : 'today'
  const ranges = rangesOn(state.settings, date, routineOf(day, date))
  const zero = () => Object.fromEntries(Object.keys(ranges).map((id) => [id, 0])) as Record<string, number>
  const plan = zero()
  const done = zero()
  const use = zero()
  const open: string[] = []
  const off = isOff(day)
  const logged = isLogged(day)
  const blocks = blocksOf(state, date)
  let planned = 0
  let credit = 0

  for (const b of blocks) {
    const status = day?.statuses?.[b.id]
    if (!status && (phase === 'past' || (phase === 'today' && endMin(b) <= clock.minutes))) open.push(b.id)
  }
  const closed = phase !== 'future' && (!!day?.confirmed || (phase === 'past' && logged && !(day?.draft && open.length)))
  const final = phase === 'past' || closed

  for (const b of blocks) {
    const area = areaOf(state.settings, b.category, date)
    if (!area || !ranges[area]) continue
    const len = blockLen(b)
    const did = doneMinutes(day, b)
    const status = day?.statuses?.[b.id]
    planned += len
    plan[area] += len
    done[area] += did
    credit += Math.min(did, len)
    use[area] += status === 'completed' || final ? did : status === 'missed' ? 0 : len
  }

  const due = dueHabits(state, date)
  const ticked = due.filter((h) => day?.habits?.[h.id]).length
  const parts: [number, number][] = []
  if (planned) parts.push([75, credit / planned])
  if (due.length) parts.push([25, ticked / due.length])
  const weight = parts.reduce((a, [w]) => a + w, 0)
  const score = weight ? Math.round((100 * parts.reduce((a, [w, v]) => a + w * v, 0)) / weight) : 0

  const own = phase !== 'future' && !off ? day?.result : undefined
  let result: Result
  if (off) result = 'off'
  else if (phase === 'future') result = 'open'
  else if (own === 'productive' || own === 'unproductive' || own === 'missed') result = own
  else if (score >= PRODUCTIVE_AT) result = 'productive'
  else if (!final) result = 'open'
  else if (day && (didSomething(day) || oldNotes(day))) result = 'unproductive'
  else if (phase === 'past' && (!blocks.length || beforeFirstLog(state, date))) result = 'none' // nothing planned is not a miss
  else result = 'missed'

  const any = Object.values(use).some((m) => m > 0)
  const judged = !off && result !== 'none' && Object.keys(ranges).length > 0 && (final ? any : blocks.length > 0)
  return {
    date, phase, closed, off, planned, plan, done, use, open, score, result, logged, ranges,
    changed: result === own && own !== undefined, hasPlan: blocks.length > 0,
    balance: judged ? balanceOf(use, ranges) : null,
  }
}

// ---------- the one move that helps ----------
export interface Move {
  /** Area that gains the time */
  to: string
  /** Block that gives it */
  from: RBlock
  minutes: number
  /** Block right next to it that grows; none = a new block is added */
  into?: RBlock
}

/** Moves time from a block still ahead to an area heading under its floor, never pushing the giver under its own. */
/** Time comes off the start of a block when its neighbour is before it, or when its end is already tomorrow. */
export const takesStart = (from: RBlock, minutes: number, into?: RBlock) => (into ? endMin(into) === startMin(from) : endMin(from) - minutes >= 1440)

export function suggestMove(state: RState, date: string, clock: Clock): Move | null {
  const e = evaluate(state, date, clock)
  if (e.phase === 'past' || e.closed || !e.balance) return null
  const day = state.days?.[date]
  const free = blocksOf(state, date).filter((b) => !day?.statuses?.[b.id])
  const ahead = free.filter((b) => e.phase === 'future' || startMin(b) >= clock.minutes)
  const live = free.filter((b) => e.phase === 'future' || endMin(b) > clock.minutes)
  const area = (b: RBlock) => areaOf(state.settings, b.category, date)
  for (const { id: to, min } of e.balance.off) {
    if (min >= 0) continue
    let best: (Move & { rank: number }) | null = null
    for (const from of ahead) {
      const giver = area(from)
      if (!giver || giver === to || !e.ranges[giver]) continue
      const into = live.find((b) => area(b) === to && (endMin(b) === startMin(from) || endMin(from) === startMin(b)))
      let spare = Math.min(-min, e.use[giver] - e.ranges[giver].floor, blockLen(from) - 30)
      // Taking from the start moves what is left later; it must still start today
      if (takesStart(from, spare - (spare % 15), into)) spare = Math.min(spare, 1439 - startMin(from))
      const minutes = Math.floor(spare / 15) * 15
      if (minutes < 15) continue
      const rank = minutes + (e.use[giver] > e.ranges[giver].ceiling ? 1000 : 0) + (into ? 100 : 0)
      if (!best || rank > best.rank) best = { to, from, minutes, into, rank }
    }
    if (best) return { to: best.to, from: best.from, minutes: best.minutes, ...(best.into ? { into: best.into } : {}) }
  }
  return null
}

// ---------- history ----------
export const titleKey = (t: string) => t.trim().toLowerCase()

/** How often a block was kept on the last days that had it. Days never logged, or not closed yet, don't count against you. */
export function keepRate(state: RState, title: string, before: string, n = 10): { kept: number; of: number } {
  const key = titleKey(title)
  let kept = 0
  let of = 0
  for (const date of Object.keys(state.days ?? {}).filter((k) => k < before).sort().reverse()) {
    if (of >= n) break
    const day = state.days![date]
    if (!isLogged(day) || isOff(day)) continue
    const b = blocksOf(state, date).find((x) => titleKey(x.title) === key)
    if (!b) continue
    const status = day.statuses?.[b.id]
    if (!status && day.draft && !day.confirmed) continue
    of++
    if (status === 'completed') kept++
  }
  return { kept, of }
}

// ---------- weeks ----------
export interface AreaWeek {
  /** Minutes on an average logged day, and that average day's range */
  avg: number
  floor: number
  ceiling: number
  /** Minutes over (+) or under (−) the range */
  gap: number
}
export interface WeekSummary {
  start: string
  days: DayEval[]
  /** Days that are over and count: logged or missed */
  counted: number
  /** Of those, days that had blocks, so could be balanced */
  judged: number
  /** Closed days with time marked: the ones averages are made of */
  logged: number
  productive: number
  balanced: number
  /** Only areas judged on at least one logged day */
  areas: Record<string, AreaWeek>
}
/** A week's finished days. An open today is left out, so a part week compares fairly. */
export function weekSummary(state: RState, start: string, clock: Clock): WeekSummary {
  const days = Array.from({ length: 7 }, (_, i) => evaluate(state, addDays(start, i), clock))
  const over = days.filter((e) => !e.off && (e.closed || (e.phase === 'past' && e.result !== 'none')))
  const judged = over.filter((e) => e.hasPlan)
  const logged = over.filter((e) => e.closed && e.balance)
  const areas: Record<string, AreaWeek> = {}
  for (const id of new Set(logged.flatMap((e) => Object.keys(e.ranges)))) {
    const on = logged.filter((e) => e.ranges[id])
    const avgOf = (f: (e: DayEval) => number) => Math.round(on.reduce((a, e) => a + f(e), 0) / on.length)
    const avg = avgOf((e) => e.done[id] ?? 0)
    const floor = avgOf((e) => e.ranges[id].floor)
    const ceiling = avgOf((e) => e.ranges[id].ceiling)
    areas[id] = { avg, floor, ceiling, gap: avg > ceiling ? avg - ceiling : avg < floor ? avg - floor : 0 }
  }
  return {
    start,
    days,
    counted: over.length,
    judged: judged.length,
    logged: logged.length,
    productive: over.filter((e) => e.result === 'productive').length,
    balanced: logged.filter((e) => e.balance?.ok).length,
    areas,
  }
}

/** The area furthest outside its range on an average day. */
export function oneThing(w: WeekSummary): { id: string; gap: number } | null {
  const [id, a] = Object.entries(w.areas).sort((x, y) => Math.abs(y[1].gap) - Math.abs(x[1].gap))[0] ?? []
  return a?.gap ? { id: id!, gap: a.gap } : null
}
