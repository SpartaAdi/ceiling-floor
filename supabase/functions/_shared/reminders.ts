/**
 * What to send to the phone, and when to stay quiet. Pure logic, shared by the
 * server function (Deno), the previews in the app and the tests.
 *
 * One rule behind all of it: send only what can change what happens next, and
 * say something specific to today.
 */
import { asksSleep, reviewOf, tipFor } from './coach.ts'
import {
  addDays, areaOf, blockLen, blocksOf, clockText, dow, durText as dur, endMin, evaluate, habitState, keepRate, oneThing, startMin, suggestMove, titleKey, weekStartOf, weekSummary, weekTicks,
  type Clock, type DayEval, type RBlock, type RHabit, type RState,
} from './rules.ts'

export type Kind = 'morning' | 'slip' | 'nudge' | 'close' | 'week'
export interface Note {
  kind: Kind | 'habit'
  /** What it is about. The same cause is not sent again too soon. */
  cause: string
  title: string
  body: string
  tag: string
  url: string
}
export interface Sent {
  date: string
  kind: string
  cause: string
}
export interface NoteState extends RState {
  settings?: RState['settings'] & { reminders?: { morning?: string; evening?: string; mute?: string[] } }
}

/** Used until you set your own */
export const DEFAULT_TIMES = { morning: '06:00', evening: '21:30' }
export const DAY_CAP = 4
const QUIET_FROM = 22 * 60
const QUIET_TO = 5 * 60
const LAST_EVENING = QUIET_FROM - 5
const WEEK_AT = 19 * 60
/** A block done this often needs no help */
const KEPT = 0.6
const MIN_HISTORY = 3
/** The server runs every 5 minutes; these allow for a late or skipped run */
const CATCH_UP = 15
const WINDOW = 90

export const localNow = (now: Date, tz: string): Clock => {
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now)
  } catch {
    return localNow(now, 'Asia/Kolkata')
  }
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00'
  return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) }
}

const toMin = (hhmm: string | undefined, fallback: number) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '')
  return m ? Number(m[1]) * 60 + Number(m[2]) : fallback
}
const areaName = (s: NoteState, id: string) => s.settings?.lifeAreas?.find((a) => a.id === id)?.label ?? 'One area'
const note = (kind: Note['kind'], cause: string, date: string, title: string, body: string, url = '/'): Note => ({ kind, cause, title, body, tag: `${kind}-${date}-${cause}`, url })

const slips = (s: NoteState, b: RBlock, date: string) => {
  const r = keepRate(s, b.title, date)
  return r.of >= MIN_HISTORY && r.kept / r.of < KEPT ? r : null
}
const untouched = (s: NoteState, date: string) => {
  const st = s.days?.[date]?.statuses ?? {}
  return [...blocksOf(s, date)].filter((b) => !st[b.id]).sort((a, b) => startMin(a) - startMin(b))
}

/** Everything worth saying this morning, most useful first. */
function mornings(s: NoteState, e: DayEval, minutes: number): Note[] {
  const out: Note[] = []
  const sleep = asksSleep(s, e.date)
  const yesterday = addDays(e.date, -1)
  const y = evaluate(s, yesterday, { date: e.date, minutes })
  if (!y.closed && !y.off && y.hasPlan && y.result !== 'none')
    out.push(note('morning', 'yesterday', e.date, 'Yesterday is still open', sleep ? 'Close it in one tap, then add last night’s sleep.' : 'Close it in one tap, then today starts clean.', `/?close=${yesterday}`))
  if (reviewOf(s, { date: e.date, minutes }).state === 'due')
    out.push(note('morning', 'review', e.date, 'Your routine review is ready', 'See what to change, and say what will not work for you.', '/#/plan'))
  const tip = tipFor(s, e.date)
  if (tip) out.push(note('morning', `tip:${tip.key}`, e.date, 'Tip for today', tip.text))
  const all = blocksOf(s, e.date)
  // Your morning time can be mid-morning: only what is still ahead can change
  const blocks = untouched(s, e.date).filter((b) => startMin(b) >= minutes)
  if (e.balance && !e.balance.ok) {
    for (const { id, min } of e.balance.off) {
      const main = blocks.filter((b) => areaOf(s.settings, b.category, e.date) === id).sort((a, b) => blockLen(b) - blockLen(a))[0]
      const cause = `${id}:${min > 0 ? 'over' : 'under'}`
      if (min < 0)
        out.push(note('morning', cause, e.date, `${areaName(s, id)} is ${dur(-min)} short today`, main ? `Protect ${main.title} at ${clockText(startMin(main))}.` : `Nothing is ${all.some((b) => areaOf(s.settings, b.category, e.date) === id) ? 'left for it today' : 'planned for it yet'}. Add one block.`))
      else if (main) out.push(note('morning', cause, e.date, `${areaName(s, id)} is ${dur(min)} over today`, `${main.title} at ${clockText(startMin(main))} is the one to shorten.`))
    }
  }
  const weak = blocks
    .map((b) => ({ b, r: slips(s, b, e.date) }))
    .filter((x) => x.r)
    .sort((x, y) => x.r!.kept / x.r!.of - y.r!.kept / y.r!.of)
  for (const { b, r } of weak) out.push(note('morning', `slip:${titleKey(b.title)}`, e.date, `Protect ${b.title} today`, `Done ${r!.kept} of the last ${r!.of} times. It starts at ${clockText(startMin(b))}.`))
  if (!sleep) return out
  // Whatever the note is about, it also asks for last night
  const asking = out.map((n) => (n.url === '/' ? { ...n, body: `${n.body} Tap to add last night’s sleep.` } : n))
  return [...asking, note('morning', `sleep:${e.date}`, e.date, 'Good morning', 'When did you sleep, and when did you get up? One tap.')]
}

function slipNote(s: NoteState, b: RBlock, date: string, until = 5): Note | null {
  const r = slips(s, b, date)
  if (!r) return null
  const first = Math.max(10, Math.min(30, Math.round(blockLen(b) / 15) * 5))
  return note('slip', titleKey(b.title), date, until > 0 ? `${b.title} in ${until} ${until === 1 ? 'minute' : 'minutes'}` : `${b.title} starts now`, `Done ${r.kept} of the last ${r.of} times. Start with ${first} minutes.`)
}

/** Three nudges for a block with no tick on those days: leave it alone for two weeks. */
function gaveUp(s: NoteState, sent: Sent[], cause: string, date: string) {
  const last = sent.filter((x) => x.kind === 'slip' && x.cause === cause && x.date < date).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 3)
  if (last.length < 3 || last[0].date <= addDays(date, -14)) return false
  return last.every((x) => {
    const b = blocksOf(s, x.date).find((y) => titleKey(y.title) === cause)
    return !b || s.days?.[x.date]?.statuses?.[b.id] !== 'completed'
  })
}

/** Only when the day left its plan, and one move can still fix it. */
function nudge(s: NoteState, e: DayEval, clock: Clock): Note | null {
  if (!Object.keys(s.days?.[e.date]?.statuses ?? {}).length) return null
  const move = e.balance?.ok ? null : suggestMove(s, e.date, clock)
  if (!move) return null
  const passed = Object.keys(e.ranges).find((id) => e.done[id] > e.ranges[id].ceiling)
  const lost = e.use[move.to] < e.plan[move.to]
  if (!passed && !lost) return null
  const gap = -(e.balance!.off.find((x) => x.id === move.to)?.min ?? 0)
  return note('nudge', passed ? `${passed}:over` : `${move.to}:under`, e.date, passed ? `${areaName(s, passed)} passed its ceiling` : `${areaName(s, move.to)} is ${dur(gap)} short today`,
    `Move ${dur(move.minutes)} from ${move.from.title} to ${areaName(s, move.to)} to fix the day.`)
}

/** Asks about one block that is over, another one each evening; the ones you keep least come first. */
function closeNote(s: NoteState, e: DayEval, minutes: number): Note | null {
  if (e.closed || !e.hasPlan) return null
  const open = untouched(s, e.date)
  const over = open.filter((b) => endMin(b) <= minutes && e.ranges[areaOf(s.settings, b.category, e.date) ?? ''])
  const weak = over.filter((b) => slips(s, b, e.date))
  const pool = weak.length > 1 ? weak : over
  const ask = pool[Math.round(Date.parse(e.date) / 864e5) % pool.length]
  const others = open.length - 1
  const body = !open.length
    ? 'Every block is marked. Save it to settle the day.'
    : !ask
      ? 'Everything starts as done. Change only what was different.'
      : others
        ? `The other ${others === 1 ? 'one starts' : `${others} start`} as done. Tap to close the day.`
        : 'It is the only one open. Tap to close the day.'
  return note('close', 'close', e.date, ask ? `Did ${ask.title} happen?` : 'Close today in one tap', body, `/?close=${e.date}`)
}

function weekNote(s: NoteState, clock: Clock): Note | null {
  const w = weekSummary(s, weekStartOf(clock.date), clock)
  if (w.logged < MIN_HISTORY) return null
  const one = oneThing(w)
  return note('week', 'week', clock.date, `This week: ${w.productive} productive, ${w.balanced} balanced`,
    one ? `${areaName(s, one.id)} was ${dur(Math.abs(one.gap))} a day ${one.gap < 0 ? 'short' : 'over'}. Open the week to fix one block.` : 'Every area is in range. Keep the same routine.', '/#/week')
}

/** Habits you set, and questions to Gemini, are not among the day's four */
const counts = (x: Sent) => x.kind !== 'habit' && x.kind !== 'ai'
const listed = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0])

/** Times you set yourself. Outside the cap and the quiet hours. Habits with the same time come as one. */
function habits(s: NoteState, clock: Clock, sentToday: (kind: string, cause: string) => boolean): Note[] {
  const due = new Map<number, RHabit[]>()
  for (const h of s.habits ?? []) {
    const times = (h.times ?? []).filter(Boolean)
    if (!times.length || h.kind === 'weekly' || habitState(s, h, clock.date) === 'rest') continue
    const ticked = !!s.days?.[clock.date]?.habits?.[h.id]
    // One tick covers the whole day, so with several times the later ones still come
    if (h.perWeek ? weekTicks(s, h.id, clock.date) >= h.perWeek : ticked && times.length === 1) continue
    for (const m of new Set(times.map((t) => toMin(t, -1)))) {
      if (m < 0 || clock.minutes < m || clock.minutes >= m + CATCH_UP || sentToday('habit', clockText(m))) continue
      due.set(m, [...(due.get(m) ?? []), h])
    }
  }
  return [...due].sort(([a], [b]) => a - b).map(([m, all]) =>
    all.length > 1
      ? note('habit', clockText(m), clock.date, `${all.length} habits for ${clockText(m)}`, `${listed(all.map((h) => h.label))}. Tap to tick them.`, `/?habits=${clock.date}`)
      : note('habit', clockText(m), clock.date, all[0].label, `It is ${clockText(m)}. Tap here once it is done.`, `/?did=${encodeURIComponent(all[0].id)}&on=${clock.date}`),
  )
}

/** When Close the day comes. A time in the quiet hours, after midnight too, means as late as possible. */
export function eveningAt(time = DEFAULT_TIMES.evening): number {
  const m = toMin(time, 1290)
  return m < QUIET_TO ? LAST_EVENING : Math.min(LAST_EVENING, m)
}

const morningAt = (time = DEFAULT_TIMES.morning) => Math.max(QUIET_TO, Math.min(LAST_EVENING, toMin(time, 360)))

/** What to send right now, given what was sent before (at least the last 30 days). */
export function planNotes(state: NoteState | null, sent: Sent[], clock: Clock): Note[] {
  if (!state) return []
  const { date, minutes } = clock
  const e = evaluate(state, date, clock)
  if (e.off) return []
  const today = sent.filter((x) => x.date === date)
  const did = (kind: string, cause?: string) => today.some((x) => x.kind === kind && (cause === undefined || x.cause === cause))
  const since = (kind: string, cause: string, days: number) => sent.some((x) => x.kind === kind && x.cause === cause && x.date > addDays(date, -days) && x.date <= date)
  const out = habits(state, clock, did)
  if (minutes >= QUIET_FROM || minutes < QUIET_TO) return out

  const r = state.settings?.reminders
  const on = (k: Kind) => !r?.mute?.includes(k)
  const due = (at: number) => minutes >= at && minutes < at + WINDOW
  const smart: Note[] = []

  if (on('nudge') && !did('nudge')) {
    const n = nudge(state, e, clock)
    if (n && !since('nudge', n.cause, 2)) smart.push(n)
  }
  if (on('close') && !did('close') && due(eveningAt(r?.evening))) {
    const n = closeNote(state, e, minutes)
    if (n) smart.push(n)
  }
  const sunday = dow(date) === 6
  if (on('week') && sunday && !did('week') && due(WEEK_AT)) {
    const n = weekNote(state, clock)
    if (n) smart.push(n)
  }

  // The first two kinds always keep a place in the day's four
  const kept = (['nudge', 'close', ...(sunday ? ['week'] : [])] as Kind[]).filter((k) => on(k) && !did(k) && !smart.some((n) => n.kind === k)).length
  const room = () => today.filter((x) => counts(x)).length + smart.length + kept < DAY_CAP
  if (on('slip') && !e.closed)
    for (const b of untouched(state, date)) {
      const until = startMin(b) - minutes
      if (until > 5 || until <= -5 || !room()) continue
      const n = slipNote(state, b, date, until)
      if (n && !since('slip', n.cause, 2) && !gaveUp(state, sent, n.cause, date) && !smart.some((x) => x.cause === n.cause)) smart.push(n)
    }
  if (on('morning') && !did('morning') && room() && due(morningAt(r?.morning))) {
    const n = mornings(state, e, minutes).find((x) => !since('morning', x.cause, x.cause === 'yesterday' ? 3 : 6))
    if (n) smart.push(n)
  }
  const left = Math.max(0, DAY_CAP - today.filter((x) => counts(x)).length)
  return [...out, ...smart.slice(0, left)]
}

/** What your phone would show today, or null when it would stay quiet. */
export function previewNote(state: NoteState, kind: Kind, clock: Clock): Note | null {
  const e = evaluate(state, clock.date, clock)
  if (e.off) return null
  if (kind === 'morning') return mornings(state, evaluate(state, clock.date, { date: clock.date, minutes: 0 }), morningAt(state.settings?.reminders?.morning))[0] ?? null
  if (kind === 'slip') return blocksOf(state, clock.date).map((b) => slipNote(state, b, clock.date)).find(Boolean) ?? null
  if (kind === 'nudge') return nudge(state, e, clock)
  if (kind === 'close') return closeNote(state, e, eveningAt(state.settings?.reminders?.evening))
  return weekNote(state, clock)
}
