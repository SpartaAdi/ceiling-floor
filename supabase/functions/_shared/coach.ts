/**
 * The routine coach. It learns from the days you closed, suggests a better weekday
 * routine now and then, and gives one tip a day. Pure logic, shared by the app, the
 * phone notifications and the check on whatever Gemini answers.
 *
 * One rule behind it: a routine is only worth having when it can be kept, so it is
 * tuned a few times and then left alone.
 */
import {
  addDays, areaOf, balanceOf, blockLen, blocksOf, clockText, doneMinutes, durText, endMin, evaluate, isLogged, isOff, keepRate, rangesOn, routineOf, startMin, titleKey,
  type Answer, type Clock, type CoachSettings, type Knows, type Pattern, type RBlock, type RDay, type Reason, type RoutineEntry, type RSettings, type RState, type Sleep,
} from './rules.ts'

export const REVIEW_DAYS = 15
export const SETTLED_DAYS = 45
const WEEK = 7
const BAD_IN_WEEK = 5
/** Weekdays with something ticked before the coach says anything */
const MIN_LOGGED = 4
const HISTORY = 45
const MOST_CHANGES = 4
const MIN_SLEEP = 420
const MAX_SLEEP = 510

export const REASONS: [Reason, string][] = [
  ['woke', 'Woke up late'], ['over', 'Earlier block ran over'], ['busy', 'Busy elsewhere'], ['came', 'Something urgent'],
  ['tired', 'Too tired'], ['distracted', 'Distracted'], ['time', 'Wrong time'], ['forgot', 'Forgot'],
]
const ALL_REASONS: [Reason, string][] = [...REASONS, ['late', 'Ran late']]
export const ANSWERS: [Answer['why'], string][] = [['time', 'Not at this time'], ['long', 'Too long'], ['short', 'Too short'], ['fixed', 'Leave it alone'], ['drop', 'Drop it']]

const hhmm = (min: number) => {
  if (min === 1440) return '23:59'
  const m = ((min % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}
const minOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3))
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
const near = (m: number) => Math.round(m / 15) * 15
const sorted = <T extends { start: string; end: string }>(blocks: T[]) => [...blocks].sort((a, b) => startMin(a) - startMin(b))
const coachOf = (s: RState): CoachSettings => s.settings?.coach ?? {}
const routine = (s: RState) => s.templates?.weekday ?? []

// ---------- when ----------
export interface Review {
  state: 'off' | 'learning' | 'due' | 'settled'
  why?: 'days' | 'week'
  /** Counted days since your last answer */
  counted: number
  /** Of the last seven of them, how many went wrong */
  bad: number
}

/** Days that count: productive, not productive or missed. Never days off, never days without a plan. */
function countedDays(state: RState, clock: Clock) {
  const first = Object.keys(state.days ?? {}).filter((k) => isLogged(state.days![k])).sort()[0]
  const out: { date: string; good: boolean; logged: boolean }[] = []
  for (let k = first; k && k <= clock.date; k = addDays(k, 1)) {
    const e = evaluate(state, k, clock)
    if ((k === clock.date && !e.closed) || !['productive', 'unproductive', 'missed'].includes(e.result)) continue
    out.push({ date: k, good: e.result === 'productive', logged: e.logged && routineOf(state.days?.[k], k) === 'weekday' })
  }
  return out
}

export function reviewOf(state: RState, clock: Clock): Review {
  const c = coachOf(state)
  const all = countedDays(state, clock)
  const days = all.filter((d) => d.date > (c.since ?? ''))
  const last = days.slice(-WEEK)
  const bad = last.filter((d) => !d.good).length
  const out = { counted: days.length, bad }
  if (c.routine === false) return { state: 'off', ...out }
  if (c.fixed) return { state: 'settled', ...out }
  const settled = all.length >= SETTLED_DAYS
  const ready = routine(state).length > 0 && days.filter((d) => d.logged).length >= MIN_LOGGED && clock.date >= (c.wait ?? '')
  if (ready && last.length === WEEK && bad >= BAD_IN_WEEK) return { state: 'due', why: 'week', ...out }
  if (settled) return { state: 'settled', ...out }
  return ready && days.length >= REVIEW_DAYS ? { state: 'due', why: 'days', ...out } : { state: 'learning', ...out }
}

/** Tips or reviews are wanted: worth asking for your sleep */
export const coachOn = (state: RState) => !(coachOf(state).tips === false && coachOf(state).routine === false)
export const asksSleep = (state: RState, date: string) => coachOn(state) && !state.days?.[date]?.sleep

// ---------- sleep ----------
export const sleepMinutes = (s: Sleep) => (minOf(s.wake) - minOf(s.bed) + 1440) % 1440

export interface UsualSleep extends Sleep { minutes: number; nights: number }
export function usualSleep(state: RState, until: string, days = 30): UsualSleep | null {
  const nights = Object.entries(state.days ?? {}).filter(([k, d]) => d.sleep && k <= until && k > addDays(until, -days)).map(([, d]) => d.sleep!)
  if (!nights.length) return null
  // Half past midnight comes after eleven
  const bed = median(nights.map((n) => minOf(n.bed) + (minOf(n.bed) < 720 ? 1440 : 0)))
  return { bed: hhmm(Math.round(bed) % 1440), wake: hhmm(Math.round(median(nights.map((n) => minOf(n.wake))))), minutes: Math.round(median(nights.map(sleepMinutes))), nights: nights.length }
}

/** How long to sleep: what you had before productive days, within healthy limits. */
function sleepNeed(state: RState, clock: Clock) {
  const nights = Object.entries(state.days ?? {}).filter(([k, d]) => d.sleep && k > addDays(clock.date, -HISTORY))
  const before = nights.filter(([k]) => evaluate(state, k, clock).result === 'productive')
  const use = before.length >= 3 ? before : nights
  return use.length ? Math.max(MIN_SLEEP, Math.min(MAX_SLEEP, median(use.map(([, d]) => sleepMinutes(d.sleep!))))) : 450
}

const wakeOf = (blocks: RBlock[]) => (blocks.length ? Math.min(...blocks.map(startMin)) : 420)
/** When the last block of the evening ends; one that runs into the morning is the night itself */
const lastEnd = (blocks: RBlock[]) => Math.max(0, ...blocks.map((b) => (endMin(b) > 1440 ? startMin(b) : endMin(b))))
const night = (blocks: RBlock[], wake = wakeOf(blocks)) => 1440 + wake - lastEnd(blocks)

// ---------- the routine as it was ----------
const entryOf = (from: string, blocks: RBlock[]): RoutineEntry => ({ from, blocks: blocks.map((b) => [b.id, b.start, b.end]) })
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Notes when the weekday routine changed, so older days are never held against new times. */
export function withRoutineLog<T extends RSettings>(settings: T, before: RBlock[], after: RBlock[], today: string): T {
  const now = entryOf(today, after)
  if (same(entryOf(today, before), now)) return settings
  const log = settings.routineLog ?? [entryOf('', before)]
  return { ...settings, routineLog: [...log.filter((e) => e.from < today), now].slice(-20) }
}

/** Since when each block has its present time */
function sinceOf(state: RState, b: RBlock) {
  let from = ''
  let was = ''
  for (const e of state.settings?.routineLog ?? []) {
    const at = e.blocks.find(([id]) => id === b.id)
    const now = at ? `${at[1]} ${at[2]}` : ''
    if (now !== was && was) from = e.from
    was = now || was
  }
  return from
}

// ---------- what really happened to each block ----------
export interface BlockStats {
  block: RBlock
  /** Days that had it in the routine, and on how many it was done */
  days: number
  kept: number
  /** Where it was on the days it was not deleted */
  starts: number[]
  /** Minutes on the days it was done */
  minutes: number[]
  reasons: Partial<Record<Reason, number>>
}

export function blockStats(state: RState, clock: Clock): BlockStats[] {
  const all = routine(state)
  const keys = Object.keys(state.days ?? {}).filter((k) => k <= clock.date && k > addDays(clock.date, -HISTORY))
  const days = keys.flatMap((k) => {
    const day = state.days![k]
    if (!isLogged(day) || isOff(day) || routineOf(day, k) !== 'weekday' || !evaluate(state, k, clock).closed) return []
    const blocks = blocksOf(state, k)
    const find = (b: RBlock) => blocks.find((x) => x.id === b.id) ?? blocks.find((x) => titleKey(x.title) === titleKey(b.title))
    return all.some(find) ? [{ k, day, find }] : [] // a day with another plan altogether says nothing about this one
  })
  return all.map((block) => {
    const since = sinceOf(state, block)
    const out: BlockStats = { block, days: 0, kept: 0, starts: [], minutes: [], reasons: {} }
    for (const { k, day, find } of days) {
      if (k < since) continue
      out.days++
      const b = find(block)
      if (!b) continue
      out.starts.push(startMin(b))
      const did = doneMinutes(day, b)
      if (did) {
        out.kept++
        out.minutes.push(did)
      } else if (day.why?.[b.id]) out.reasons[day.why[b.id]] = (out.reasons[day.why[b.id]] ?? 0) + 1
    }
    return out
  })
}

// ---------- a better routine ----------
export interface Change {
  id: string
  title: string
  from?: [string, string]
  /** none = the block goes */
  to?: [string, string]
  why: string
}
export interface Suggestion {
  blocks: RBlock[]
  changes: Change[]
  wake: string
  bed: string
  by: 'rules' | 'ai'
}

const spanOf = (b: RBlock): [string, string] => [b.start, b.end]
const weekdayBalance = (state: RState, blocks: RBlock[], date: string) => {
  const minutes: Record<string, number> = {}
  for (const b of blocks) {
    const id = areaOf(state.settings, b.category, date)
    if (id) minutes[id] = (minutes[id] ?? 0) + blockLen(b)
  }
  return balanceOf(minutes, rangesOn(state.settings, date, 'weekday'))
}
const clashes = (blocks: RBlock[]) => {
  const s = sorted(blocks)
  return s.slice(1).filter((b, i) => startMin(b) < endMin(s[i])).length
}

/** A change must leave a routine you can live: no new overlap, still balanced if it was, and seven hours of sleep if there were. */
function sound(state: RState, before: RBlock[], after: RBlock[], date: string) {
  const [was, now] = [weekdayBalance(state, before, date), weekdayBalance(state, after, date)]
  if (clashes(after) > clashes(before)) return false
  if (after.some((b) => blockLen(b) < 5 || (endMin(b) > 1440 && !before.some((x) => x.id === b.id && endMin(x) > 1440)))) return false
  if (was.ok ? !now.ok : now.pct > was.pct + 5) return false
  return night(after) >= Math.min(MIN_SLEEP, night(before))
}

/** The free time closest to where the block is now, outside the times you ruled out */
function freeStart(blocks: RBlock[], len: number, want: number, not: [number, number][], until = lastEnd(blocks)): number | null {
  const taken = [...blocks.map((b): [number, number] => [startMin(b), endMin(b)]), ...not].sort((a, b) => a[0] - b[0])
  let best: number | null = null
  let from = wakeOf(blocks)
  for (const [start, end] of [...taken, [until, until] as [number, number]]) {
    if (start - from >= len) {
      const at = Math.max(from, Math.min(want, start - len))
      if (best === null || Math.abs(at - want) < Math.abs(best - want)) best = at
    }
    from = Math.max(from, end)
  }
  return best
}

const BECAUSE: Partial<Record<Reason, string>> = { time: 'the time was wrong', late: 'you ran late', tired: 'you were tired', woke: 'you woke up late', over: 'an earlier block ran over' }

export function suggestRoutine(state: RState, clock: Clock): Suggestion {
  const start = routine(state)
  const answers = coachOf(state).answers ?? []
  let blocks = structuredClone(start)
  const changes = new Map<string, Change>()
  let used = 0

  /** Takes the change over when the routine stays sound */
  const attempt = (next: RBlock[], why: string) => {
    if (!sound(state, blocks, next, clock.date)) return false
    for (const old of blocks) {
      const b = next.find((x) => x.id === old.id)
      if (b && b.start === old.start && b.end === old.end) continue
      const orig = start.find((x) => x.id === old.id)!
      changes.set(old.id, { id: old.id, title: old.title, from: spanOf(orig), to: b && spanOf(b), why: changes.get(old.id)?.why ?? why })
    }
    blocks = sorted(next)
    return true
  }
  const put = (id: string, from: number, len: number) => blocks.map((b) => (b.id === id ? { ...b, start: hhmm(from), end: hhmm(from + len) } : b))
  const without = (id: string) => blocks.filter((b) => b.id !== id)
  const said = (id: string, why: Answer['why']) => answers.filter((a) => a.id === id && a.why === why)
  const ruledOut = (id: string) => said(id, 'time').map((a): [number, number] => [startMin(a), endMin(a)])
  const alone = (id: string) => said(id, 'fixed').length > 0
  const inArea = (b: RBlock) => !!areaOf(state.settings, b.category, clock.date)
  const moveAway = (b: RBlock, not: [number, number][], why: string, until?: number) => {
    const at = freeStart(without(b.id), blockLen(b), startMin(b), not, until)
    return at !== null && attempt(put(b.id, at, blockLen(b)), why)
  }

  // What you said comes first, and is not limited in number
  for (const b of start) {
    if (alone(b.id)) continue
    const [s, len] = [startMin(b), blockLen(b)]
    const size = (why: 'long' | 'short') => said(b.id, why).slice(-1).map((a) => blockLen(a))[0]
    const [long, short] = [size('long'), size('short')]
    if (said(b.id, 'drop').length) attempt(without(b.id), 'You said to drop it.')
    else if (long) attempt(put(b.id, s, Math.max(15, Math.min(len, Math.floor((long * 0.75) / 15) * 15))), 'You said it is too long.')
    else if (short) {
      const more = Math.max(len, Math.ceil((short * 1.25) / 15) * 15)
      if (!attempt(put(b.id, s, more), 'You said it is too short.')) attempt(put(b.id, s + len - more, more), 'You said it is too short.')
    }
    const now = blocks.find((x) => x.id === b.id)
    const not = ruledOut(b.id)
    if (now && not.some(([x, y]) => x < endMin(now) && y > startMin(now))) moveAway(now, not, 'You said this time does not work.')
  }

  const stats = blockStats(state, clock)
  const free = (id: string) => used < MOST_CHANGES && !alone(id) && !changes.has(id)

  // Where and how long you really do it
  for (const { block: b, kept, starts, minutes } of stats) {
    if (!free(b.id)) continue
    const [s, len] = [startMin(b), blockLen(b)]
    const moved = starts.filter((x) => Math.abs(x - s) >= 15)
    const other = minutes.filter((m) => Math.abs(m - len) >= 15)
    const at = moved.length >= 3 && moved.length * 2 >= starts.length ? near(median(moved)) : s
    const size = other.length >= 3 && other.length * 2 >= kept ? Math.max(15, near(median(other))) : len
    if (ruledOut(b.id).some(([x, y]) => x < at + size && y > at)) continue
    const whyMoved = `You moved it on ${moved.length} of ${starts.length} days, usually to ${clockText(at)}.`
    const whySize = `You usually do ${durText(size)}, not ${durText(len)}.`
    if (at !== s && size !== len && attempt(put(b.id, at, size), `${whyMoved} ${whySize}`)) used++
    else if (size !== len && attempt(put(b.id, s, size), whySize)) used++
    else if (at !== s && attempt(put(b.id, at, len), whyMoved)) used++
  }

  // What you mostly miss
  for (const { block: b, days, kept, reasons } of [...stats].sort((x, y) => x.kept / (x.days || 1) - y.kept / (y.days || 1))) {
    if (!free(b.id) || !inArea(b) || days < 5 || kept / days >= 0.4) continue
    const [why, n] = (Object.entries(reasons) as [Reason, number][]).sort((x, y) => y[1] - x[1])[0] ?? []
    const main = why && n! * 2 >= days - kept ? why : undefined
    if (main === 'forgot') continue // another time does not help, a tip does
    const [s, len] = [startMin(b), blockLen(b)]
    const often = `Done ${kept} of ${days} times`
    const because = main && BECAUSE[main]
    const not: [number, number][] = [...ruledOut(b.id), [main === 'woke' ? 0 : s, s + len]]
    if (because && moveAway(b, not, `${often}, mostly because ${because}.`, main === 'tired' ? 720 : undefined)) used++
    else if (!kept && days >= 8 && len <= 30 && attempt(without(b.id), `Not done once in ${days} days.`)) used++
    else if (len > 15 && attempt(put(b.id, s, Math.max(15, Math.floor(len / 30) * 15)), `${often}. Shorter is easier to keep.`)) used++
  }

  // The morning starts when you get up
  const usual = usualSleep(state, clock.date)
  const first = wakeOf(blocks)
  const up = usual && usual.nights >= 5 ? Math.ceil(minOf(usual.wake) / 15) * 15 : first
  if (up - first >= 15 && up - first <= 180 && used < MOST_CHANGES) {
    const by = up - first
    const run: RBlock[] = []
    for (const b of sorted(blocks)) {
      // It ends at free time, at work, and at what you want left alone
      if ((run.length && startMin(b) > endMin(run[run.length - 1])) || alone(b.id) || (!inArea(b) && blockLen(b) >= 180)) break
      run.push(b)
    }
    const able = run.filter((b) => inArea(b) && blockLen(b) - by >= Math.max(15, blockLen(b) / 2))
    // Free time after them takes the delay, or else the longest block gives it
    const gap = !run.length ? 0 : blocks.length > run.length ? Math.min(...blocks.filter((b) => !run.includes(b)).map(startMin)) - endMin(run[run.length - 1]) : by
    const giver = gap >= by ? undefined : able.sort((a, b) => blockLen(b) - blockLen(a))[0]
    const moving = giver ? run.slice(0, run.indexOf(giver)) : run
    if (giver || gap >= by)
      attempt(
        blocks.map((b) => (moving.includes(b) ? { ...b, start: hhmm(startMin(b) + by), end: hhmm(endMin(b) + by) } : b === giver ? { ...b, start: hhmm(startMin(b) + by) } : b)),
        `You usually get up at ${clockText(minOf(usual!.wake))}.`,
      )
  }

  const wake = Math.min(wakeOf(blocks), up)
  return { blocks, changes: inOrder(changes, blocks, start), wake: hhmm(wake), bed: bedFor(blocks, wake, sleepNeed(state, clock)), by: 'rules' }
}

const inOrder = (changes: Map<string, Change>, blocks: RBlock[], start: RBlock[]) => {
  const at = (c: Change) => minOf((c.to ?? c.from)![0])
  return [...changes.values()].filter((c) => !same(c.from, c.to) || !blocks.some((b) => b.id === c.id) || !start.some((b) => b.id === c.id)).sort((a, b) => at(a) - at(b))
}

/** In time for the sleep you need; not before the last block ends when that still leaves seven hours */
function bedFor(blocks: RBlock[], wake: number, need: number) {
  const bed = Math.floor((1440 + wake - need) / 15) * 15
  const end = lastEnd(blocks)
  return hhmm((end > bed && 1440 + wake - end >= MIN_SLEEP ? end : bed) % 1440)
}

// ---------- your answers ----------
export function applyAnswer(coach: CoachSettings | undefined, s: Suggestion, a: { id: string; why: Answer['why']; text?: string }, date: string): CoachSettings {
  const b = s.blocks.find((x) => x.id === a.id)
  const c = s.changes.find((x) => x.id === a.id)
  const [start, end] = b ? spanOf(b) : (c?.from ?? ['00:00', '00:00'])
  const text = a.text?.trim().slice(0, 200)
  // Only the times you ruled out add up; of the others the last one counts
  const rest = (coach?.answers ?? []).filter((x) => x.id !== a.id || x.why === 'time' || (a.why === 'text') !== (x.why === 'text'))
  return { ...coach, answers: [...rest, { date, id: a.id, title: b?.title ?? c?.title ?? '', why: a.why, start, end, ...(text ? { text } : {}) }].slice(-40) }
}

/** After you take a routine over: what was only about that version is settled. */
export const afterAnswer = (coach: CoachSettings | undefined, date: string): CoachSettings => {
  const { wait: _wait, ...rest } = coach ?? {}
  return { ...rest, since: date, answers: (coach?.answers ?? []).filter((a) => a.why === 'fixed' || a.why === 'time') }
}

// ---------- Gemini ----------
const label = (a: Answer) => a.text ?? ANSWERS.find(([k]) => k === a.why)?.[1] ?? ''
export const reasonText = (r: Reason) => ALL_REASONS.find(([k]) => k === r)?.[1] ?? 'Missed'

/** A plan that ends earlier than this says nothing about bedtime */
const EVENING = 21 * 60

const eveningEnd = (state: RState, eve: string) => (isOff(state.days?.[eve]) ? 0 : lastEnd(blocksOf(state, eve)))
/** Minutes in bed after the evening's last block; 0 when there is nothing to hold it against */
function bedLate(state: RState, date: string) {
  const [s, end] = [state.days?.[date]?.sleep, eveningEnd(state, addDays(date, -1))]
  return s && end >= EVENING ? Math.max(0, minOf(s.bed) + (minOf(s.bed) < 720 ? 1440 : 0) - end) : 0
}

/** The night before `date`, held against your own plan. A bedtime after midnight belongs to the evening before. */
function nightFacts(state: RState, date: string) {
  const s = state.days?.[date]?.sleep
  if (!s) return undefined
  const eve = addDays(date, -1)
  const end = eveningEnd(state, eve)
  const own = isOff(state.days?.[date]) ? [] : blocksOf(state, date)
  const wake = minOf(s.wake)
  const late = (min: number) => (min >= 5 ? durText(min) : undefined)
  return {
    eveningOf: eve,
    morningOf: date,
    bed: s.bed,
    ...(end >= EVENING ? { plannedBed: hhmm(end), bedLateBy: late(bedLate(state, date)) } : {}),
    wake: s.wake,
    ...(own.length ? { plannedWake: hhmm(wakeOf(own)), wokeLateBy: late(wake - wakeOf(own)) } : {}),
  }
}

const HALF = 30
/** The blocks of the routine as they were on that day: id to start and end */
function usualOn(state: RState, date: string) {
  const type = routineOf(state.days?.[date], date)
  const then = type === 'weekday' && [...(state.settings?.routineLog ?? [])].reverse().find((e) => e.from <= date)
  return new Map(then ? then.blocks.map(([id, start, end]) => [id, { start, end }]) : (state.templates?.[type] ?? []).map((b) => [b.id, b]))
}
/** Titles, with the time where the day has two of the same */
const named = (blocks: RBlock[]) => (b: RBlock) => (blocks.filter((x) => titleKey(x.title) === titleKey(b.title)).length > 1 ? `${b.title} ${b.start}` : b.title)

/** What was different from the routine: moved, added, ran over, cut short */
function changesOn(state: RState, date: string) {
  const blocks = sorted(blocksOf(state, date))
  const usual = usualOn(state, date)
  const known = blocks.some((b) => usual.has(b.id))
  return blocks.flatMap((b) => {
    const [was, now, did] = [usual.get(b.id), `${b.start}-${b.end}`, doneMinutes(state.days?.[date], b)]
    const len = blockLen(b)
    return [
      ...(was && (was.start !== b.start || was.end !== b.end) ? [`${b.title} moved from ${was.start}-${was.end} to ${now}`] : []),
      ...(known && !was ? [`${b.title} ${now}: added`] : []),
      ...(did > len ? [`${b.title} ${now}: ran ${durText(did - len)} over`] : did && did < len ? [`${b.title} ${now}: only ${durText(did)} of ${durText(len)}`] : []),
    ]
  })
}

/** The reason the app can see for itself: you were still asleep, or an earlier block ran into it. `did`: minutes per block. */
export function likelyReason(state: RState, date: string, b: RBlock, did: Record<string, number>): Reason | undefined {
  const wake = state.days?.[date]?.sleep?.wake
  if (wake && startMin(b) < minOf(wake)) return 'woke'
  const ranInto = (x: RBlock) => startMin(x) < startMin(b) && did[x.id] > blockLen(x) && startMin(x) + did[x.id] > startMin(b)
  return blocksOf(state, date).some(ranInto) ? 'over' : undefined
}

/** Asks about what went differently that day, the likely cause first. `marks`: the minutes about to be saved. */
export function feedbackQuestion(state: RState, date: string, marks?: Record<string, number>) {
  const day = state.days?.[date]
  const blocks = sorted(blocksOf(state, date))
  const usual = usualOn(state, date)
  const len = (b: RBlock) => blockLen(usual.get(b.id) ? { ...b, ...usual.get(b.id) } : b)
  const did = (b: RBlock) => marks?.[b.id] ?? (day?.statuses?.[b.id] === 'missed' ? 0 : day?.statuses?.[b.id] ? doneMinutes(day, b) : blockLen(b))
  const sleep = day?.sleep
  const over = blocks.map((b) => ({ b, by: did(b) - len(b) })).filter((x) => x.by >= HALF).sort((a, b) => b.by - a.by)[0]
  const missed = [...new Set(blocks.filter((b) => !did(b)).map((b) => b.title))]
  const names = missed.length > 3 ? `${missed.slice(0, 2).join(', ')} and ${missed.length - 2} more` : missed.join(', ').replace(/, ([^,]*)$/, ' and $1')
  return [
    ...(sleep && bedLate(state, date) >= HALF ? [`What kept you up until ${clockText(minOf(sleep.bed))}?`] : []),
    ...(over ? [`What made ${over.b.title} run ${durText(over.by)} over?`] : []),
    ...(missed.length ? [`Why did ${names} not happen?`] : []),
  ].slice(0, 2).join(' ') || 'What happened, what got in the way, what helped?'
}

// ---------- what the coach knows about you ----------
const ONCE_DAYS = 14
const FADE_DAYS = 60
const MOST_PATTERNS = 12
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object'

/** Kept with the latest day, so it travels between devices without touching your settings */
export function knowsOf(state: RState): Knows {
  const last = Object.keys(state.days ?? {}).filter((k) => state.days![k].knows).sort().pop()
  return { patterns: [], notTrue: [], ...(last && state.days![last].knows) }
}

/** Still worth knowing: seen on several days, or lately. What shows once and not again was no pattern. */
export const patternsOf = (state: RState, date: string) =>
  knowsOf(state).patterns.filter((p) => p.days[p.days.length - 1] > addDays(date, -(p.days.length > 1 || p.kind === 'about' ? FADE_DAYS : ONCE_DAYS)))

/**
 * Takes in what Gemini noticed; null when it said nothing about you. It may name and
 * reword things, but the days behind them are checked and counted here, nothing goes
 * because it was not mentioned, and what you called not true stays away.
 */
export function learn(state: RState, date: string, raw: unknown): Knows | null {
  const seen = (raw as { patterns?: unknown } | null)?.patterns
  if (!Array.isArray(seen)) return null
  const out = structuredClone(patternsOf(state, date))
  const real = (k: unknown): k is string => {
    const day = typeof k === 'string' && k <= date ? state.days?.[k] : undefined
    return !!day && (isLogged(day) || !!day.note || !!day.sleep)
  }
  const { notTrue } = knowsOf(state)
  const wrong = notTrue.map(titleKey)
  for (const x of seen) {
    if (!isRecord(x) || !['trap', 'helps', 'about'].includes(x.kind as string)) continue
    const text = plain(x.text, 120)
    const days = Array.isArray(x.days) ? x.days.filter(real) : []
    if (!text || !days.length || wrong.includes(titleKey(text))) continue
    const old = out.find((p) => titleKey(p.text) === titleKey(text)) ?? out.find((p) => p.id === x.id)
    if (old) Object.assign(old, { text: titleKey(old.text) === titleKey(text) ? old.text : text, days: [...new Set([...old.days, ...days])].sort().slice(-30) })
    else {
      let n = 1
      while (out.some((p) => p.id === `p${n}`)) n++
      out.push({ id: `p${n}`, kind: x.kind as Pattern['kind'], text, days: [...new Set(days)].sort() })
    }
  }
  out.sort((a, b) => b.days.length - a.days.length || (a.days[a.days.length - 1] < b.days[b.days.length - 1] ? 1 : -1))
  return { patterns: out.slice(0, MOST_PATTERNS), notTrue }
}

/** You say it is not true: it goes, and does not come back */
export function notTrue(state: RState, id: string): Knows {
  const knows = knowsOf(state)
  const p = knows.patterns.find((x) => x.id === id)
  return p ? { patterns: knows.patterns.filter((x) => x !== p), notTrue: [...knows.notTrue, p.text].slice(-20) } : knows
}

/** What the app counts by itself over the last weeks, so nobody has to guess */
export function track(state: RState, clock: Clock) {
  const days = countedDays(state, clock).filter((d) => d.date > addDays(clock.date, -HISTORY))
  const nights = days.filter((d) => state.days?.[d.date]?.sleep && eveningEnd(state, addDays(d.date, -1)) >= EVENING)
  const late = nights.filter((d) => bedLate(state, d.date) >= HALF)
  const good = (xs: typeof days) => xs.filter((d) => d.good).length
  return {
    days: days.length,
    productive: good(days),
    nights: nights.length,
    lateNights: late.length,
    productiveAfterLate: good(late),
    productiveAfterOnTime: good(nights) - good(late),
    reasons: ALL_REASONS.map(([why, text]) => ({ why: text, days: days.filter((d) => Object.values(state.days?.[d.date]?.why ?? {}).includes(why)).length }))
      .filter((r) => r.days)
      .sort((a, b) => b.days - a.days),
  }
}

/** Everything Gemini gets to see: blocks, times, reasons and your notes. Never who you are. */
export function coachFacts(state: RState, clock: Clock, kind: 'routine' | 'tip', now?: number) {
  const areas = (state.settings?.lifeAreas ?? []).filter((a) => !a.hidden)
  const ranges = rangesOn(state.settings, clock.date, 'weekday')
  const notes = Object.keys(state.days ?? {})
    .filter((k) => k <= clock.date && k > addDays(clock.date, kind === 'tip' ? -14 : -REVIEW_DAYS * 2))
    .sort()
    .flatMap((k) => {
      const day = state.days![k]
      const e = evaluate(state, k, clock)
      const about = { nightBefore: nightFacts(state, k), note: day.note }
      // Nothing to judge, but a trip or a short night can still explain the days after it
      if (!e.closed || e.off) return about.note || about.nightBefore ? [{ date: k, result: e.off ? 'not counted' : 'not closed', ...about }] : []
      const name = named(blocksOf(state, k))
      const missed = blocksOf(state, k).filter((b) => day.statuses?.[b.id] !== 'completed').map((b) => (day.why?.[b.id] ? `${name(b)}: ${reasonText(day.why[b.id])}` : name(b)))
      const changed = changesOn(state, k)
      return [{ date: k, result: e.result, unbalancedBy: e.balance && !e.balance.ok ? e.balance.pct : 0, missed, ...(changed.length ? { changed } : {}), ...about }]
    })
  const common = {
    areas: areas.map((a) => ({ id: a.id, name: a.label, ...(ranges[a.id] ? { floorMinutes: ranges[a.id].floor, ceilingMinutes: ranges[a.id].ceiling } : {}) })),
    days: notes,
    profile: patternsOf(state, clock.date).map(({ id, kind, text, days }) => ({ id, kind, text, seenOn: days.length, last: days[days.length - 1] })),
    notTrue: knowsOf(state).notTrue,
    counted: track(state, clock),
    routine: blockStats(state, clock).map(({ block: b, days, kept, starts, minutes, reasons }) => ({
      id: b.id, title: b.title, area: areaOf(state.settings, b.category, clock.date) ?? 'none', start: b.start, end: b.end, days, done: kept,
      ...(starts.length ? { usualStart: hhmm(Math.round(median(starts))) } : {}),
      ...(minutes.length ? { usualMinutes: Math.round(median(minutes)) } : {}),
      ...(Object.keys(reasons).length ? { missedBecause: reasons } : {}),
    })),
  }
  if (kind === 'tip') {
    const tomorrow = addDays(clock.date, 1)
    const said = [...new Set(Array.from({ length: 11 }, (_, i) => tipFor(state, addDays(tomorrow, -i))?.text).filter(Boolean))]
    const night = nightFacts(state, tomorrow)
    const plan = sorted(blocksOf(state, tomorrow))
    const asleep = plan.filter((b) => night && startMin(b) < minOf(night.wake))
    const day = state.days?.[tomorrow]
    const marked = (status: string) => plan.filter((b) => day?.statuses?.[b.id] === status).map(named(plan))
    const changed = changesOn(state, tomorrow)
    const next = addDays(tomorrow, 1)
    const after = isOff(state.days?.[next]) ? undefined : sorted(blocksOf(state, next))[0]
    return {
      ...common,
      tipIsFor: tomorrow,
      ...(night ? { lastNight: { ...night, blocksBeforeWaking: asleep.map(named(plan)) } } : {}),
      ...(now !== undefined || day?.note ? { today: { now: now === undefined ? undefined : hhmm(now), feedback: day?.note, done: marked('completed'), missed: marked('missed'), changed: changed.length ? changed : undefined } } : {}),
      dayAfter: { date: next, startsWith: after ? `${after.start} ${after.title}` : 'nothing planned' },
      planThatDay: plan.filter((b) => !asleep.includes(b) && !day?.statuses?.[b.id] && endMin(b) > (now ?? 0)).map((b) => `${b.start}-${b.end} ${b.title}`),
      alreadySaid: said,
    }
  }
  const mine = suggestRoutine(state, clock)
  return {
    ...common,
    usualSleep: usualSleep(state, clock.date),
    answers: (coachOf(state).answers ?? []).map((a) => ({ block: a.title, time: `${a.start}-${a.end}`, answer: label(a) })),
    draft: { wake: mine.wake, bed: mine.bed, changes: mine.changes.map((c) => ({ title: c.title, to: c.to ? c.to.join('-') : 'gone', why: c.why })) },
  }
}

/** Plain words: one line, no long dashes, not too long */
export const plain = (v: unknown, most: number) => {
  const t = typeof v === 'string' ? v.replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim() : ''
  return t.length <= most ? t : `${t.slice(0, t.lastIndexOf(' ', most - 1))}…`
}
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/

/** Gemini proposes, these rules decide. Null = not good enough, use our own. */
export function checkRoutine(state: RState, clock: Clock, raw: unknown): Suggestion | null {
  const r = raw as { blocks?: unknown; wake?: unknown; bed?: unknown } | null
  if (!r || !Array.isArray(r.blocks) || !r.blocks.length || typeof r.wake !== 'string' || typeof r.bed !== 'string' || !TIME.test(r.wake) || !TIME.test(r.bed)) return null
  const start = routine(state)
  const answers = coachOf(state).answers ?? []
  const why = new Map<string, string>()
  const blocks: RBlock[] = []
  for (const [i, x] of (r.blocks as Record<string, unknown>[]).entries()) {
    if (!x || typeof x !== 'object' || typeof x.start !== 'string' || typeof x.end !== 'string' || !TIME.test(x.start) || !TIME.test(x.end) || x.start === x.end) return null
    const old = start.find((b) => b.id === x.id)
    if (old && blocks.some((b) => b.id === old.id)) return null
    let b: RBlock
    if (old) b = { ...old, start: x.start, end: x.end }
    else {
      const area = state.settings?.lifeAreas?.find((a) => a.id === x.area && !a.hidden)
      const title = plain(x.title, 40)
      if (!title) return null
      b = { id: `ai-${clock.date}-${i}`, start: x.start, end: x.end, title, details: '', category: area?.categories[0] ?? 'other' }
    }
    blocks.push(b)
    why.set(b.id, plain(x.why, 140))
  }
  if (clashes(blocks) || !sound(state, start, blocks, clock.date)) return null
  for (const old of start) {
    const b = blocks.find((x) => x.id === old.id)
    const about = answers.filter((a) => a.id === old.id)
    if (about.some((a) => a.why === 'fixed') && (!b || !same(spanOf(b), spanOf(old)))) return null
    if (b && about.some((a) => a.why === 'time' && startMin(a) < endMin(b) && endMin(a) > startMin(b))) return null
    // Work and the like is not Gemini's to cut, unless you brought it up
    if (!about.length && !areaOf(state.settings, old.category, clock.date) && (!b || Math.abs(blockLen(b) - blockLen(old)) > 60)) return null
  }
  const changes: Change[] = []
  for (const old of start) {
    const b = blocks.find((x) => x.id === old.id)
    if (!b || !same(spanOf(b), spanOf(old))) changes.push({ id: old.id, title: old.title, from: spanOf(old), to: b && spanOf(b), why: why.get(old.id) || (b ? 'Fits the days you had.' : 'Gone to make room.') })
  }
  for (const b of blocks) if (!start.some((x) => x.id === b.id)) changes.push({ id: b.id, title: b.title, from: undefined, to: spanOf(b), why: why.get(b.id) || 'New.' })
  if (changes.length > 7) return null
  const wake = Math.min(minOf(r.wake), wakeOf(blocks))
  const bed = Math.max(minOf(r.bed) + (minOf(r.bed) < 720 ? 1440 : 0), lastEnd(blocks))
  const slept = 1440 + wake - bed
  if (slept < MIN_SLEEP || slept > 600) return null
  return { blocks: sorted(blocks), changes: inOrder(new Map(changes.map((c) => [c.id, c])), blocks, start), wake: hhmm(wake), bed: hhmm(bed % 1440), by: 'ai' }
}

// ---------- one tip a day ----------
export interface Tip { key: string; text: string; by?: 'ai' }

/**
 * Everything worth saying on a day, most useful first. Looks at the days before it and at last
 * night. You read it at your morning time, so a block that is over by then is about tomorrow.
 */
function* tips(state: RState, date: string): Generator<Tip> {
  const yesterday = addDays(date, -1)
  const y = evaluate(state, yesterday, { date, minutes: 0 })
  const day: RDay | undefined = state.days?.[yesterday]
  const readAt = minOf((state.settings as { reminders?: { morning?: string } })?.reminders?.morning ?? '06:00')
  const today = sorted(blocksOf(state, date))
  const tomorrow = isOff(state.days?.[addDays(date, 1)]) ? [] : sorted(blocksOf(state, addDays(date, 1)))
  const ahead = today.filter((b) => startMin(b) >= readAt)
  const judged = ahead.filter((b) => areaOf(state.settings, b.category, date))
  const main = [...judged].sort((a, b) => blockLen(b) - blockLen(a))[0]
  const first = ahead[0]
  const at = (b: RBlock) => clockText(startMin(b))
  /** The next time this block comes round */
  const next = (title: string) => {
    const is = (b: RBlock) => titleKey(b.title) === titleKey(title)
    const b = ahead.find(is)
    if (b) return { b, day: 'today', all: today }
    const later = tomorrow.find(is)
    return later && { b: later, day: 'tomorrow', all: tomorrow }
  }
  const cap = (t: string) => t[0].toUpperCase() + t.slice(1)

  if (!today.length) return yield { key: 'empty', text: 'Nothing is planned today. One block at a fixed time is enough to make it count.' }

  const slept = state.days?.[date]?.sleep
  if (slept && sleepMinutes(slept) < 390 && main)
    yield { key: 'sleep', text: `You slept ${durText(sleepMinutes(slept))}. Put your energy into ${main.title} at ${at(main)}, and be in bed by ${clockText((1440 + wakeOf(tomorrow.length ? tomorrow : today) - 450) % 1440)}.` }

  if (y.result === 'missed' && !y.logged && first) yield { key: 'blank', text: `Nothing was ticked yesterday. Today only has to start: ${first.title} at ${at(first)}, one tick.` }
  const week = Array.from({ length: 7 }, (_, i) => new Set(Object.values(state.days?.[addDays(date, -1 - i)]?.why ?? {})))
  const often = ALL_REASONS.map(([why]) => ({ why, n: week.filter((d) => d.has(why)).length })).filter((x) => x.n >= 3).sort((a, b) => b.n - a.n)
  for (const { why, n } of often) {
    const times = `on ${n} of the last 7 days`
    yield {
      key: `often:${why}`,
      text: {
        late: `You ran late ${times}. The fix is the block before: end each one ten minutes early today.`,
        tired: `You were too tired ${times}. The fix is tonight: be in bed half an hour earlier.`,
        time: `A block was at the wrong time ${times}. Move it once in Plan instead of losing it every day.`,
        forgot: `You forgot a block ${times}. Look at this page each time a block ends, before anything else.`,
        distracted: `Distractions won ${times}. Today the phone stays in another room for the first block, then for the next.`,
        came: `Something urgent came up ${times}. Expect it today too: do your most important block before it can.`,
        woke: `You woke up too late for a block ${times}. Move the first block in Plan to the time you really get up.`,
        over: `An earlier block ran over ${times}. Give the one that runs over more time in Plan, so the rest can stay.`,
        busy: `You were busy elsewhere ${times}. Put that work in your plan, so it stops taking the place of other blocks.`,
      }[why],
    }
  }
  if (y.logged && !y.off) {
    const missed = blocksOf(state, yesterday)
      .filter((b) => areaOf(state.settings, b.category, yesterday) && (day?.statuses?.[b.id] === 'missed' || (!day?.statuses?.[b.id] && y.closed)))
      .sort((a, b) => Number(!!day?.why?.[b.id]) - Number(!!day?.why?.[a.id]) || blockLen(b) - blockLen(a))
    for (const was of missed) {
      const n = next(was.title)
      if (!n) continue
      const why = day?.why?.[was.id]
      const [t, when, When] = [n.b.title, `${at(n.b)} ${n.day}`, `${cap(n.day)} at ${at(n.b)}`]
      const before = [...n.all].reverse().find((x) => endMin(x) === startMin(n.b))
      const text = {
        tired: `You were too tired for ${t} yesterday. ${When} do only the first 15 minutes, then decide.`,
        late: `You ran late for ${t} yesterday. ${before ? `${cap(n.day)} stop ${before.title} at ${clockText(startMin(n.b) - 10)}, ten minutes early.` : `Be ready ten minutes before ${when}.`}`,
        time: `${clockText(startMin(was))} did not work for ${t} yesterday. ${n.day === 'today' ? 'Move it now, before the day fills up.' : 'Give it another time tomorrow.'}`,
        forgot: `You forgot ${t} yesterday. It is at ${when}: set one alarm for it now.`,
        distracted: `${t} lost to distractions yesterday. ${When}, put the phone in another room first.`,
        came: `Something came up instead of ${t} yesterday. It is at ${when}. If that looks risky, do 15 minutes earlier.`,
        woke: `You slept through ${t} yesterday. If that happens again, do 15 minutes of it later in the day instead of none.`,
        over: `Another block took the place of ${t} yesterday. ${before ? `${cap(n.day)} leave ${before.title} at ${clockText(startMin(n.b) - 10)}, finished or not.` : `${When}, leave whatever is still open.`}`,
        busy: `Something else took the place of ${t} yesterday. It is at ${when}: finish or park the other thing before that.`,
        none: `You missed ${t} yesterday. ${When}, start with ten minutes. Starting is the hard part.`,
      }[why ?? 'none']
      yield { key: `${why ?? 'miss'}:${titleKey(t)}`, text }
    }
    const over = y.balance?.off.find((x) => x.min >= 30)
    const long = over && [...judged].filter((b) => areaOf(state.settings, b.category, date) === over.id).sort((a, b) => blockLen(b) - blockLen(a))[0]
    if (over && long) yield { key: `over:${over.id}`, text: `${state.settings?.lifeAreas?.find((a) => a.id === over.id)?.label ?? 'One area'} ran ${durText(over.min)} over yesterday. Stop ${long.title} on time today, at ${clockText(endMin(long) % 1440)}.` }
  }
  for (const b of judged) {
    const r = keepRate(state, b.title, date)
    if (r.of >= 4 && r.kept / r.of < 0.6) yield { key: `weak:${titleKey(b.title)}`, text: `${b.title} happened ${r.kept} of the last ${r.of} times. Protect ${at(b)} today: nothing else goes there.` }
  }
  if (y.result === 'productive' && first) yield { key: 'good', text: `Yesterday was productive. Make it two in a row: begin ${first.title} at ${at(first)} on the minute.` }

  if (first) yield { key: 'g1', text: `Tick ${first.title} the moment it ends. One early tick makes the next one easier.` }
  if (main) yield { key: 'g2', text: `Lay out what ${main.title} needs now, well before ${at(main)}.` }
  yield { key: 'g3', text: 'If a block slips today, shorten it. Do not skip it.' }
  if (main) yield { key: 'g4', text: `Do ${main.title} with your phone in another room.` }
  yield { key: 'g5', text: 'Finish one block before you open your messages.' }
  yield { key: 'g6', text: 'Missing a block once is a bad day. Missing it twice is a new habit, so protect the second day.' }
  if (main) yield { key: 'g7', text: `Begin ${main.title} with its easiest step.` }
  yield { key: 'g8', text: 'Leave the free time free. It is what absorbs a late meeting.' }
  yield { key: 'g9', text: 'Say no to one thing today that is not in your plan.' }
  yield { key: 'g10', text: 'Stand up between two blocks. A clear end makes a clear start.' }
  yield { key: 'g11', text: 'When you run late, move the rest once and carry on. Do not give up on the day.' }
  yield { key: 'g12', text: 'Close the day before you sit down to relax. It takes one tap.' }
  if (main) yield { key: 'g13', text: `If today goes wrong, keep only ${main.title}. One kept block still makes it a day.` }
  yield { key: 'g14', text: 'Put water, clothes and charger where the first block of tomorrow starts.' }
  yield { key: 'g15', text: 'Batch your messages: twice today, not all day.' }
  if (first) yield { key: 'g16', text: `Decide now what done means for ${first.title}. Then stop when you are there.` }
  yield { key: 'g17', text: 'End each block five minutes early. That is how the next one starts on time.' }
  yield { key: 'g18', text: 'Tired? Do the block at half the effort. Showing up is what makes the routine.' }
}

/**
 * The tip for a day. Worked out from the start of the month before, day by day, so every
 * device and the phone notification agree. The same one waits two weeks (a general one four),
 * or at the very least one, and rather nothing than yesterday's news.
 */
export function tipFor(state: RState, date: string): Tip | null {
  if (coachOf(state).tips === false || isOff(state.days?.[date])) return null
  const own = state.days?.[addDays(date, -1)]?.next?.text
  if (own) return { key: `ai:${date}`, text: own, by: 'ai' }
  const logged = Object.keys(state.days ?? {}).filter((k) => k < date && isLogged(state.days![k])).sort()[0] ?? date
  const month = `${addDays(`${date.slice(0, 7)}-01`, -1).slice(0, 7)}-01`
  const said = new Map<string, string>()
  let tip: Tip | null = null
  for (let k = logged > month ? logged : month; k <= date; k = addDays(k, 1)) {
    const all = [...tips(state, k)]
    const quietFor = (t: Tip, days: number) => (said.get(t.key) ?? '') <= addDays(k, -days)
    tip = all.find((t) => quietFor(t, /^g\d/.test(t.key) ? 28 : 14)) ?? all.filter((t) => quietFor(t, 8)).sort((a, b) => ((said.get(a.key) ?? '') < (said.get(b.key) ?? '') ? -1 : 1))[0] ?? null
    if (tip) said.set(tip.key, k)
  }
  return tip
}

/** A tip from Gemini, when it is one or two short sentences. */
export function checkTip(raw: unknown): string | null {
  const text = plain((raw as { text?: unknown } | null)?.text, 1000)
  return text.length >= 20 && text.length <= 380 ? text : null
}
