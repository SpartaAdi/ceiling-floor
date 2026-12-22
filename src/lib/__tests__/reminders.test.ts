import { describe, expect, it } from 'vitest'
import { eveningAt, localNow, planNotes, previewNote, type Note, type Sent } from '../../../supabase/functions/_shared/reminders.ts'
import { addDays, blocksOf } from '../../../supabase/functions/_shared/rules.ts'
import type { AppData } from '../../types'
import { closeDay, setDayOff, setMinutes, toggleHabit } from '../dayLogic'
import { FRI, MON, SUN, THU, TUE, WED, fresh, idOf, logDay } from './helpers'

const at = (date: string, hhmm: string) => ({ date, minutes: Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) })
const base = () => {
  const d = fresh()
  d.settings.reminders = { morning: '06:00', evening: '21:30' }
  for (const h of d.habits) delete h.times
  return d
}
const only = (d: AppData, ...kinds: string[]) => {
  d.settings.reminders!.mute = (['morning', 'slip', 'nudge', 'close', 'week'] as const).filter((k) => !kinds.includes(k))
  return d
}
/** Run every five minutes from one time to another, remembering what was sent, as the server does. */
function run(d: AppData, date: string, sent: Sent[] = [], from = 0, to = 1440, during?: (minutes: number) => void): (Note & { minutes: number })[] {
  const out: (Note & { minutes: number })[] = []
  for (let minutes = from; minutes < to; minutes += 5) {
    during?.(minutes)
    for (const n of planNotes(d, sent, { date, minutes })) {
      sent.push({ date, kind: n.kind, cause: n.cause })
      out.push({ ...n, minutes })
    }
  }
  return out
}
/** Ten logged weekdays before MON where Reading was skipped `missed` times */
const history = (d: AppData, missed: number) => {
  let n = 0
  for (let i = 14; i > 0; i--) {
    const date = addDays(MON, -i)
    if (i % 7 === 1 || i % 7 === 2) continue // weekend
    logDay(d, date, n++ < missed ? { Reading: 0 } : {})
  }
}

describe('local time', () => {
  it('uses the zone of the phone, and India for an unknown one', () => {
    const now = new Date('2026-11-24T09:30:00+05:30')
    expect(localNow(now, 'Asia/Kolkata')).toEqual({ date: '2026-11-24', minutes: 570 })
    expect(localNow(now, 'America/New_York')).toEqual({ date: '2026-11-23', minutes: 1380 })
    expect(localNow(now, 'Not/AZone').minutes).toBe(570)
  })
})

describe('morning plan', () => {
  const lopsided = () => {
    const d = only(base(), 'morning')
    d.templates.weekday = d.templates.weekday.filter((b) => b.title !== 'Bunny Time')
    return d
  }
  it('silent when the plan is balanced and nothing slips', () => {
    expect(run(only(base(), 'morning'), MON)).toEqual([])
  })
  it('names what is different about today, once, at your time', () => {
    const d = lopsided()
    const notes = run(d, MON)
    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({ minutes: 360, title: 'Family & Rest is 2h short today', body: 'Nothing is planned for it yet. Add one block.', url: '/' })
  })
  it('points at the block to protect', () => {
    const d = only(base(), 'morning')
    d.templates.weekday.find((b) => b.title === 'Bunny Time')!.end = '18:30'
    expect(run(d, MON)[0]).toMatchObject({ title: 'Family & Rest is 1h 30m short today', body: 'Protect Bunny Time at 6:00 pm.' })
  })
  it('does not say the same thing again within six days', () => {
    const d = lopsided()
    const sent: Sent[] = []
    const texts = [MON, TUE, WED, THU, FRI].flatMap((date) => run(d, date, sent)).map((n) => n.title)
    expect(new Set(texts).size).toBe(texts.length)
  })
  it('a balanced day still mentions a block that keeps slipping', () => {
    const d = only(base(), 'morning')
    history(d, 6)
    expect(run(d, MON)[0]).toMatchObject({ title: 'Protect Reading today', body: 'Done 4 of the last 10 times. It starts at 9:30 pm.' })
  })
})

describe('blocks you tend to skip', () => {
  it('five minutes before, with a smaller first step', () => {
    const d = only(base(), 'slip')
    history(d, 6)
    const notes = run(d, MON)
    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({ minutes: 21 * 60 + 25, title: 'Reading in 5 minutes', body: 'Done 4 of the last 10 times. Start with 10 minutes.' })
  })
  it('says how long is really left, and "now" once it has started', () => {
    const d = only(base(), 'slip')
    history(d, 6)
    const reading = (s: AppData) => s.templates.weekday.find((b) => b.title === 'Reading')!
    Object.assign(reading(d), { start: '05:00', end: '05:15' }) // quiet hours end at five, so five is the first chance
    expect(run(d, TUE)[0]).toMatchObject({ minutes: 300, title: 'Reading starts now' })
    Object.assign(reading(d), { start: '09:00', end: '09:30' })
    expect(planNotes(d, [], at(TUE, '08:57'))[0].title).toBe('Reading in 3 minutes')
  })
  it('silent for blocks you keep, blocks already ticked, and too little history', () => {
    const kept = only(base(), 'slip')
    history(kept, 4)
    expect(run(kept, MON)).toEqual([])
    const ticked = only(base(), 'slip')
    history(ticked, 6)
    setMinutes(ticked, MON, blocksOf(ticked, MON).find((b) => b.title === 'Reading')!.id, 30)
    expect(run(ticked, MON)).toEqual([])
    const young = only(base(), 'slip')
    logDay(young, addDays(MON, -3), { Reading: 0 })
    expect(run(young, MON)).toEqual([])
  })
  it('never two days running, and gives up after three without a tick', () => {
    const d = only(base(), 'slip')
    history(d, 10)
    const sent: Sent[] = []
    const days: string[] = []
    for (let i = 0; i < 26; i++) {
      const date = addDays(MON, i)
      if (run(d, date, sent).length) days.push(date)
      if (i % 7 < 5) logDay(d, date, { Reading: 0 })
    }
    expect(days.slice(0, 3)).toEqual([MON, WED, FRI])
    expect(days[3] >= addDays(FRI, 14)).toBe(true)
  })
})

describe('balance nudge', () => {
  it('silent while nothing is ticked, even at 3 pm', () => {
    expect(run(only(base(), 'nudge'), MON, [], 0, 15 * 60 + 5)).toEqual([])
  })
  it('silent when the day simply follows the plan', () => {
    const d = only(base(), 'nudge')
    setMinutes(d, MON, blocksOf(d, MON)[1].id, 60)
    expect(run(d, MON, [], 0, 12 * 60)).toEqual([])
  })
  it('an area past its ceiling: the one move that fixes the day', () => {
    const d = only(base(), 'nudge')
    for (const t of ['Yoga & Mind', 'Gym Prep', 'Gym']) setMinutes(d, MON, blocksOf(d, MON).find((b) => b.title === t)!.id, t === 'Gym' ? 180 : undefined)
    setMinutes(d, MON, idOf(d, MON, 'Yoga & Mind'), 60)
    const notes = run(d, MON, [], 8 * 60 + 30)
    expect(notes).toHaveLength(1)
    expect(notes[0]).toMatchObject({ title: 'Body & Mind passed its ceiling', body: 'Move 30m from Cardio & Dinner to Family & Rest to fix the day.', url: '/' })
  })
  it('silent when nothing left today can fix it, and not two days running', () => {
    const over = (d: AppData, date: string) => setMinutes(d, date, blocksOf(d, date).find((b) => b.title === 'Gym')!.id, 240)
    const late = only(base(), 'nudge')
    over(late, MON)
    expect(run(late, MON, [], 21 * 60)).toEqual([])
    const d = only(base(), 'nudge')
    const sent: Sent[] = []
    over(d, MON)
    over(d, TUE)
    over(d, WED)
    expect([MON, TUE, WED].map((date) => run(d, date, sent).length)).toEqual([1, 0, 1])
  })
})

describe('close the day', () => {
  it('opens the close screen for that day, and follows the day', () => {
    const d = only(base(), 'close')
    expect(run(d, MON)).toEqual([expect.objectContaining({ minutes: 21 * 60 + 30, title: 'Close today in one tap', body: 'Nothing is ticked yet. All 13 blocks start as done, change what was different.', url: `/?close=${MON}` })])
    for (const b of blocksOf(d, TUE).slice(0, 8)) setMinutes(d, TUE, b.id, 30)
    expect(run(d, TUE)[0].body).toBe('5 blocks are open. All start as done, change what was different.')
  })
  it('silent once closed; a very late time is sent at 9:55 pm', () => {
    const d = only(base(), 'close')
    d.settings.reminders!.evening = '23:00'
    expect(run(d, MON)[0].minutes).toBe(21 * 60 + 55)
    closeDay(d, TUE, { minutes: {}, habits: [] })
    expect(run(d, TUE)).toEqual([])
  })
  it('silent when nothing is planned', () => {
    const d = only(base(), 'close')
    d.templates.weekend = []
    expect(run(d, SUN)).toEqual([])
  })
})

describe('week in one line', () => {
  it('Sunday at 7 pm, with the area to fix', () => {
    const d = only(base(), 'week')
    for (const date of [MON, TUE, WED]) logDay(d, date, { 'Bunny Time': 30 })
    expect(run(d, addDays(SUN, -1))).toEqual([])
    expect(run(d, SUN)).toEqual([expect.objectContaining({ minutes: 19 * 60, title: 'This week: 3 productive, 0 balanced', body: 'Family & Rest was 1h 30m a day short. Open the week to fix one block.', url: '/#/week' })])
  })
  it('silent under three logged days', () => {
    const d = only(base(), 'week')
    logDay(d, MON)
    logDay(d, TUE)
    expect(run(d, SUN)).toEqual([])
  })
})

describe('habit times', () => {
  const meds = (times: string[], more = {}) => {
    const d = only(base())
    Object.assign(d.habits.find((h) => h.id === 'meds')!, { times, ...more })
    return d
  }
  it('always come at their time, outside the cap and the quiet hours', () => {
    const sent: Sent[] = ['a', 'b', 'c', 'd'].map((cause) => ({ date: MON, kind: 'slip', cause }))
    expect(run(meds(['23:00', '04:30']), MON, sent).map((n) => [n.minutes, n.title])).toEqual([[270, 'Meds'], [1380, 'Meds']])
  })
  it('stay quiet once ticked, on rest days, and on days off', () => {
    const d = meds(['09:00'])
    toggleHabit(d, MON, 'meds')
    expect(run(d, MON)).toEqual([])
    expect(run(meds(['09:00'], { days: [1] }), MON)).toEqual([])
    const off = meds(['09:00'])
    setDayOff(off, MON, true)
    expect(run(off, MON)).toEqual([])
  })
  it('with several times a day, a morning tick does not silence the evening one', () => {
    const d = meds(['09:00', '21:00'])
    expect(run(d, MON, [], 0, 1440, (m) => m === 600 && toggleHabit(d, MON, 'meds'))).toHaveLength(2)
  })
  it('a skipped run catches up, a long outage does not send stale ones', () => {
    expect(planNotes(meds(['09:00']), [], at(MON, '09:10'))).toHaveLength(1)
    expect(planNotes(meds(['09:00']), [], at(MON, '10:00'))).toEqual([])
  })
})

describe('the whole week, every five minutes', () => {
  it('never more than four a day, none at night, no morning repeats, always room for Close the day', () => {
    const d = base()
    d.templates.weekday = d.templates.weekday.filter((b) => b.title !== 'Bunny Time')
    // A bad stretch: every block is usually skipped
    for (let i = 14; i > 0; i--) logDay(d, addDays(MON, -i), Object.fromEntries(blocksOf(d, addDays(MON, -i)).map((b, n) => [b.title, n % 4 ? 0 : 30])))
    const sent: Sent[] = []
    const mornings: string[] = []
    for (let i = 0; i < 7; i++) {
      const date = addDays(MON, i)
      const notes = run(d, date, sent, 0, 1440, (m) => {
        if (m === 520) setMinutes(d, date, blocksOf(d, date).find((b) => /Gym$/.test(b.title))!.id, 240)
      })
      expect(notes.length).toBeLessThanOrEqual(4)
      expect(notes.every((n) => n.minutes >= 300 && n.minutes < 1320)).toBe(true)
      expect(notes.filter((n) => n.kind === 'close')).toHaveLength(1)
      mornings.push(...notes.filter((n) => n.kind === 'morning').map((n) => n.title))
      closeDay(d, date, { minutes: {}, habits: [] })
    }
    expect(new Set(mornings).size).toBe(mornings.length)
    expect(sent.some((s) => s.kind === 'week')).toBe(true)
  })
  it('a day off is silent', () => {
    const d = base()
    setDayOff(d, MON, true)
    expect(run(d, MON)).toEqual([])
  })
  it('switched-off kinds and missing data never send or break', () => {
    expect(run(only(base()), MON)).toEqual([])
    expect(planNotes(null, [], at(MON, '21:30'))).toEqual([])
    expect(planNotes({}, [], at(MON, '21:30'))).toEqual([])
  })
})

describe('previews on the Plan screen', () => {
  it('show the real text, or nothing when it would stay quiet', () => {
    const d = base()
    expect(previewNote(d, 'morning', at(MON, '10:00'))).toBeNull()
    expect(previewNote(d, 'close', at(MON, '10:00'))!.title).toBe('Close today in one tap')
    expect(previewNote(d, 'slip', at(MON, '10:00'))).toBeNull()
    history(d, 6)
    expect(previewNote(d, 'slip', at(MON, '10:00'))!.title).toBe('Reading in 5 minutes')
    expect(previewNote(d, 'week', at(MON, '10:00'))).toBeNull()
  })
})

it('an evening time after midnight means late, not five in the morning', () => {
  for (const evening of ['00:30', '23:15']) {
    const d = only(base(), 'close')
    d.settings.reminders!.evening = evening
    expect(run(d, MON).map((n) => n.minutes)).toEqual([21 * 60 + 55])
    expect(eveningAt(evening)).toBe(21 * 60 + 55)
  }
  expect(eveningAt('21:30')).toBe(21 * 60 + 30)
})
