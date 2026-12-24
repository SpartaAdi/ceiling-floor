import { describe, expect, it } from 'vitest'
import { applyAnswer, checkRoutine, coachFacts, feedbackQuestion, learn, likelyReason, notTrue, patternsOf, REASONS, reviewOf, sleepMinutes, suggestRoutine, tipFor, track, usualSleep, withRoutineLog } from '../../../supabase/functions/_shared/coach.ts'
import { addDays, dayTypeOf, endMin, startMin } from '../../../supabase/functions/_shared/rules.ts'
import type { AppData } from '../../types'
import { editDayBlock, removeDayBlock, setDayOff, setKnows } from '../dayLogic'
import { fresh, idOf, logDay, MON } from './helpers'

const at = (date: string, minutes = 600) => ({ date, minutes })
/** No weekend routine: only weekdays count. 4 to 5 pm is free. */
const base = (): AppData => {
  const d = fresh()
  d.templates.weekend = []
  d.templates.weekday.find((b) => b.title === 'Office')!.end = '16:00'
  return d
}
/** The first `n` weekdays from MON on */
const weekdays = (n: number) => {
  const out: string[] = []
  for (let k = MON; out.length < n; k = addDays(k, 1)) if (dayTypeOf(k) === 'weekday') out.push(k)
  return out
}
const all = (d: AppData) => Object.fromEntries(d.templates.weekday.map((b) => [b.title, 0]))
const good = (d: AppData, date: string) => logDay(d, date)
/** Only the reset is done */
const bad = (d: AppData, date: string) => logDay(d, date, { ...all(d), 'Morning Reset': 15 }, [])
const after = (days: string[]) => at(addDays(days[days.length - 1], 1))
const slide = (d: AppData, date: string, title: string, start: string, end: string) => {
  const b = d.days[date].blocks.find((x) => x.title === title)!
  editDayBlock(d, date, { ...b, start, end })
}
const block = (blocks: { title: string }[], title: string) => blocks.find((b) => b.title === title) as { start: string; end: string } | undefined

describe('when a review is due', () => {
  it('not for small misses: 14 counted days are not enough, 15 are', () => {
    const d = base()
    const days = weekdays(15)
    days.slice(0, 14).forEach((k, i) => (i % 3 ? good : bad)(d, k))
    expect(reviewOf(d, after(days.slice(0, 14)))).toMatchObject({ state: 'learning', counted: 14 })
    good(d, days[14])
    expect(reviewOf(d, after(days))).toMatchObject({ state: 'due', why: 'days', counted: 15 })
  })
  it('early when 5 of the last 7 counted days went wrong, not for 4', () => {
    for (const [wrong, state] of [[4, 'learning'], [5, 'due']] as const) {
      const d = base()
      const days = weekdays(7)
      days.forEach((k, i) => (i < wrong ? bad : good)(d, k))
      expect(reviewOf(d, after(days))).toMatchObject({ state, bad: wrong })
    }
  })
  it('a day off does not count for either', () => {
    const d = base()
    const days = weekdays(8)
    days.forEach((k, i) => (i < 5 ? bad : good)(d, k))
    setDayOff(d, days[0], true)
    // seven counted days are left, four of them wrong
    expect(reviewOf(d, after(days))).toMatchObject({ state: 'learning', counted: 7, bad: 4 })
  })
  it('waits for enough days with something ticked before it says anything', () => {
    const d = base()
    const days = weekdays(8)
    good(d, days[0]) // then a week without opening the app
    expect(reviewOf(d, after(days)).state).toBe('learning')
  })
  it('today counts only once it is closed', () => {
    const d = base()
    const days = weekdays(15)
    days.slice(0, 14).forEach((k) => good(d, k))
    expect(reviewOf(d, at(days[14]))).toMatchObject({ state: 'learning', counted: 14 })
    good(d, days[14])
    expect(reviewOf(d, at(days[14], 1300))).toMatchObject({ state: 'due', counted: 15 })
  })
  it('starts counting again after an answer, and respects a week of waiting', () => {
    const d = base()
    const days = weekdays(15)
    days.forEach((k) => bad(d, k))
    d.settings.coach = { since: days[14] }
    expect(reviewOf(d, after(days))).toMatchObject({ state: 'learning', counted: 0 })
    d.settings.coach = { wait: addDays(days[14], 8) }
    expect(reviewOf(d, after(days)).state).toBe('learning')
    expect(reviewOf(d, at(addDays(days[14], 8))).state).toBe('due')
  })
  it('settles after 45 counted days: 3 good days in 7 change nothing, 2 do', () => {
    for (const [ok, state] of [[3, 'settled'], [2, 'due']] as const) {
      const d = base()
      const days = weekdays(47)
      days.forEach((k, i) => (i < 40 || i >= 47 - ok ? good : bad)(d, k))
      expect(reviewOf(d, after(days)).state).toBe(state)
    }
  })
  it('settles at once when you say the routine fits, and is silent when switched off', () => {
    const d = base()
    const days = weekdays(16)
    days.forEach((k) => good(d, k))
    d.settings.coach = { fixed: days[0] }
    expect(reviewOf(d, after(days)).state).toBe('settled')
    // You said stop: a bad week does not bring it back either
    for (const k of days.slice(-7)) for (const b of d.templates.weekday) d.days[k].statuses[b.id] = 'missed'
    expect(reviewOf(d, after(days))).toMatchObject({ state: 'settled', bad: 7 })
    delete d.settings.coach.fixed
    expect(reviewOf(d, after(days)).state).toBe('due')
    d.settings.coach = { routine: false }
    expect(reviewOf(d, after(days)).state).toBe('off')
  })
})

describe('what a review suggests', () => {
  const lived = (each: (d: AppData, date: string, i: number) => void, n = 10) => {
    const d = base()
    const days = weekdays(n)
    days.forEach((k, i) => {
      good(d, k)
      each(d, k, i)
    })
    return { d, clock: after(days), days }
  }
  it('nothing for a routine you keep', () => {
    const { d, clock } = lived(() => {})
    const s = suggestRoutine(d, clock)
    expect(s.changes).toEqual([])
    expect(s.blocks).toEqual(d.templates.weekday)
  })
  it('the time you really use, once you moved a block on half of the days', () => {
    const { d, clock } = lived((x, k, i) => i < 6 && slide(x, k, 'Reading', '16:15', '16:45'))
    const s = suggestRoutine(d, clock)
    expect(block(s.blocks, 'Reading')).toMatchObject({ start: '16:15', end: '16:45' })
    expect(s.changes).toMatchObject([{ title: 'Reading', from: ['21:30', '22:00'], to: ['16:15', '16:45'], why: 'You moved it on 6 of 10 days, usually to 4:15 pm.' }])
    const few = lived((x, k, i) => i < 4 && slide(x, k, 'Reading', '16:15', '16:45'))
    expect(suggestRoutine(few.d, few.clock).changes).toEqual([])
  })
  it('the length you really do', () => {
    const { d, clock } = lived((x, k, i) => i < 7 && void ((x.days[k].minutes ??= {})[idOf(x, k, 'Evening Sitting')] = 60))
    const s = suggestRoutine(d, clock)
    expect(block(s.blocks, 'Evening Sitting')).toMatchObject({ start: '19:30', end: '20:30' })
    expect(s.changes[0].why).toBe('You usually do 1h, not 1h 30m.')
  })
  const missed = (title: string, times: number, why?: string) => (d: AppData, k: string, i: number) => {
    if (i >= times) return
    const id = idOf(d, k, title)
    d.days[k].statuses[id] = 'missed'
    if (why) d.days[k].why = { [id]: why as 'late' }
  }
  it('a shorter block when it is mostly missed, with the numbers', () => {
    const { d, clock } = lived(missed('Evening Sitting', 7))
    const [c] = suggestRoutine(d, clock).changes
    expect(c).toMatchObject({ title: 'Evening Sitting', to: ['19:30', '20:15'] })
    expect(c.why).toBe('Done 3 of 10 times. Shorter is easier to keep.')
  })
  it('another time when the time was the problem', () => {
    const { d, clock } = lived(missed('Reading', 8, 'time'))
    const [c] = suggestRoutine(d, clock).changes
    expect(c.title).toBe('Reading')
    expect(c.to).toEqual(['16:30', '17:00'])
    expect(c.why).toBe('Done 2 of 10 times, mostly because the time was wrong.')
  })
  it('drops a short block that never happens', () => {
    const { d, clock } = lived(missed('Reading', 10))
    expect(suggestRoutine(d, clock).changes).toMatchObject([{ title: 'Reading', to: undefined, why: 'Not done once in 10 days.' }])
  })
  it('never touches work outside your life areas for being missed', () => {
    const { d, clock } = lived(missed('Office', 10))
    expect(suggestRoutine(d, clock).changes).toEqual([])
  })
  it('counts a deleted block as not done, and only days since the block got its present time', () => {
    const { d, clock, days } = lived((x, k) => removeDayBlock(x, k, idOf(x, k, 'Reading')))
    expect(suggestRoutine(d, clock).changes).toMatchObject([{ title: 'Reading', to: undefined }])
    d.settings.routineLog = [{ from: '', blocks: d.templates.weekday.map((b) => [b.id, '20:00', '20:30']) }, { from: days[8], blocks: d.templates.weekday.map((b) => [b.id, b.start, b.end]) }]
    expect(suggestRoutine(d, clock).changes).toEqual([])
  })
  it('starts the morning at the time you really get up, and the longest block near it gives the time', () => {
    const { d, clock } = lived((x, k) => void (x.days[k].sleep = { bed: '23:00', wake: '05:40' }))
    const s = suggestRoutine(d, clock)
    expect(s.wake).toBe('05:45')
    expect(block(s.blocks, 'Morning Reset')).toMatchObject({ start: '05:45', end: '06:00' })
    expect(block(s.blocks, 'Gym')).toMatchObject({ start: '07:15', end: '08:30' })
    expect(block(s.blocks, 'Shake & Bath')).toMatchObject({ start: '08:30' })
    expect(s.changes[0].why).toBe('You usually get up at 5:40 am.')
  })
  it('at most four changes, never an overlap, never out of balance when it was balanced', () => {
    const { d, clock } = lived((x, k) => {
      slide(x, k, 'Reading', '22:15', '22:45')
      slide(x, k, 'Night Care', '22:45', '23:15')
      slide(x, k, 'Breakfast & Leave', '10:30', '10:45')
      slide(x, k, 'Shake & Bath', '08:30', '09:00')
      slide(x, k, 'Gym', '06:30', '08:00')
      x.days[k].statuses[idOf(x, k, 'Bunny Time')] = 'missed'
    })
    const s = suggestRoutine(d, clock)
    expect(new Set(s.changes.map((c) => c.title)).size).toBeLessThanOrEqual(4)
    const sorted = [...s.blocks].sort((a, b) => startMin(a) - startMin(b))
    sorted.slice(1).forEach((b, i) => expect(startMin(b)).toBeGreaterThanOrEqual(endMin(sorted[i])))
  })
})

describe('sleep', () => {
  it('counts over midnight', () => {
    expect(sleepMinutes({ bed: '23:30', wake: '06:45' })).toBe(435)
    expect(sleepMinutes({ bed: '00:30', wake: '06:45' })).toBe(375)
  })
  it('the usual night is the middle one, also around midnight', () => {
    const d = base()
    const days = weekdays(3)
    ;[['23:00', '06:00'], ['00:30', '07:00'], ['23:45', '06:30']].forEach(([bed, wake], i) => {
      good(d, days[i])
      d.days[days[i]].sleep = { bed, wake }
    })
    expect(usualSleep(d, after(days).date)).toEqual({ bed: '23:45', wake: '06:30', minutes: 405, nights: 3 })
    expect(usualSleep(base(), MON)).toBeNull()
  })
  it('a bedtime that gives at least 7 hours before the wake time', () => {
    const d = base()
    const days = weekdays(10)
    days.forEach((k) => {
      good(d, k)
      d.days[k].sleep = { bed: '00:00', wake: '05:00' }
    })
    const s = suggestRoutine(d, after(days))
    expect(s).toMatchObject({ wake: '05:00', bed: '22:00' })
  })
})

describe('your answers', () => {
  const start = () => {
    const d = base()
    const days = weekdays(10)
    days.forEach((k, i) => {
      good(d, k)
      if (i < 7) d.days[k].statuses[idOf(d, k, 'Evening Sitting')] = 'missed'
    })
    return { d, clock: after(days), first: suggestRoutine(d, after(days)) }
  }
  const idOfRoutine = (d: AppData, title: string) => d.templates.weekday.find((b) => b.title === title)!.id
  it('leave it alone: the block stays as it is in every later version', () => {
    const { d, clock, first } = start()
    expect(first.changes).toHaveLength(1)
    d.settings.coach = applyAnswer(d.settings.coach, first, { id: idOfRoutine(d, 'Evening Sitting'), why: 'fixed' }, clock.date)
    expect(suggestRoutine(d, clock).changes).toEqual([])
  })
  it('too long, too short and drop it change the block', () => {
    for (const [title, why, to] of [['Reading', 'long', ['21:30', '21:45']], ['Cardio & Dinner', 'short', ['16:45', '18:00']], ['Reading', 'drop', undefined]] as const) {
      const { d, clock, first } = start()
      d.settings.coach = applyAnswer(d.settings.coach, first, { id: idOfRoutine(d, title), why }, clock.date)
      const c = suggestRoutine(d, clock).changes.find((x) => x.title === title)!
      expect(c.to).toEqual(to)
      expect(c.why).toMatch(/^You said/)
    }
  })
  it('not at this time: it goes to free time elsewhere, and never back into that time', () => {
    const { d, clock, first } = start()
    d.settings.coach = applyAnswer(d.settings.coach, first, { id: idOfRoutine(d, 'Reading'), why: 'time' }, clock.date)
    const second = suggestRoutine(d, clock)
    expect(block(second.blocks, 'Reading')).toMatchObject({ start: '16:30', end: '17:00' })
    d.settings.coach = applyAnswer(d.settings.coach, second, { id: idOfRoutine(d, 'Reading'), why: 'time' }, clock.date)
    const third = block(suggestRoutine(d, clock).blocks, 'Reading')!
    expect([third.start, third.end]).toEqual(['16:00', '16:30'])
  })
  it('an answer in your own words is kept for Gemini', () => {
    const { d, clock, first } = start()
    d.settings.coach = applyAnswer(d.settings.coach, first, { id: idOfRoutine(d, 'Reading'), why: 'text', text: '  School pick-up is at 9  ' }, clock.date)
    expect((coachFacts(d, clock, 'routine') as { answers: unknown }).answers).toEqual([{ block: 'Reading', time: '21:30-22:00', answer: 'School pick-up is at 9' }])
  })
})

describe('checking a routine from Gemini', () => {
  const ready = () => {
    const d = base()
    const days = weekdays(10)
    days.forEach((k) => good(d, k))
    const clock = after(days)
    const raw = { wake: '05:00', bed: '21:45', blocks: d.templates.weekday.map((b) => ({ id: b.id, title: b.title, start: b.start, end: b.end, why: '' })) as { id: string; title: string; start: string; end: string; why: string; area?: string }[] }
    const set = (title: string, patch: object) => Object.assign(raw.blocks.find((b) => b.title === title)!, patch)
    return { d, clock, raw, set }
  }
  it('takes a sound one, and works out itself what changed', () => {
    const { d, clock, raw, set } = ready()
    set('Reading', { start: '21:30', end: '21:45', why: 'You are tired by then — keep it short.' })
    const s = checkRoutine(d, clock, raw)!
    expect(s.by).toBe('ai')
    expect(s.changes).toEqual([{ id: expect.any(String), title: 'Reading', from: ['21:30', '22:00'], to: ['21:30', '21:45'], why: 'You are tired by then, keep it short.' }])
  })
  it('keeps your own names and notes on a block, whatever comes back', () => {
    const { d, clock, raw, set } = ready()
    set('Reading', { title: 'Doom scrolling', end: '21:45' })
    const b = checkRoutine(d, clock, raw)!.blocks.find((x) => x.start === '21:30')!
    expect(b).toMatchObject({ title: 'Reading', details: 'Kindle or physical book', category: 'learning' })
  })
  it.each([
    ['an overlap', { start: '20:30', end: '21:30' }],
    ['a time that is not one', { start: '25:00', end: '26:00' }],
    ['a block of no length', { start: '21:30', end: '21:30' }],
  ])('refuses %s', (_n, patch) => {
    const { d, clock, raw, set } = ready()
    set('Reading', patch)
    expect(checkRoutine(d, clock, raw)).toBeNull()
  })
  it('refuses under seven hours of sleep, a changed fixed block, lost work, and nonsense', () => {
    const { d, clock, raw, set } = ready()
    expect(checkRoutine(d, clock, { ...raw, bed: '23:30' })).toBeNull()
    expect(checkRoutine(d, clock, { ...raw, blocks: raw.blocks.filter((b) => b.title !== 'Office') })).toBeNull()
    for (const x of [null, {}, { blocks: 'x' }, { blocks: [null] }, { ...raw, blocks: [...raw.blocks, raw.blocks[0]] }]) expect(checkRoutine(d, clock, x)).toBeNull()
    d.settings.coach = { answers: [{ date: clock.date, id: raw.blocks.find((b) => b.title === 'Reading')!.id, title: 'Reading', why: 'fixed', start: '21:30', end: '22:00' }] }
    set('Reading', { end: '21:45' })
    expect(checkRoutine(d, clock, raw)).toBeNull()
  })
  it('allows a new block in one of your areas', () => {
    const { d, clock, raw } = ready()
    const s = checkRoutine(d, clock, { ...raw, blocks: [...raw.blocks, { id: '', title: 'Walk', area: 'fitness', start: '16:00', end: '16:15', why: 'You asked for one' }] })!
    expect(s.changes).toMatchObject([{ title: 'Walk', from: undefined, to: ['16:00', '16:15'] }])
    expect(s.blocks.find((b) => b.title === 'Walk')).toMatchObject({ category: 'fitness', details: '' })
  })
})

describe('the tip for today', () => {
  it('starts with what went wrong yesterday and why, and says what to do today', () => {
    const d = base()
    const [mon, tue] = weekdays(2)
    good(d, mon)
    const id = idOf(d, mon, 'Gym')
    d.days[mon].statuses[id] = 'missed'
    d.days[mon].why = { [id]: 'tired' }
    const t = tipFor(d, tue)!
    expect(t.text).toBe('You were too tired for Gym yesterday. Today at 6:30 am do only the first 15 minutes, then decide.')
  })
  it('speaks of tomorrow when the block is over by the time you read it', () => {
    const d = base()
    const [mon, tue] = weekdays(2)
    d.settings.reminders = { morning: '10:00', evening: '21:30' }
    good(d, mon)
    d.days[mon].statuses[idOf(d, mon, 'Gym')] = 'missed'
    expect(tipFor(d, tue)!.text).toBe('You missed Gym yesterday. Tomorrow at 6:30 am, start with ten minutes. Starting is the hard part.')
    d.days[mon].statuses[idOf(d, mon, 'Bunny Time')] = 'missed'
    d.days[mon].statuses[idOf(d, mon, 'Gym')] = 'completed'
    expect(tipFor(d, tue)!.text).toMatch(/^You missed Bunny Time yesterday\. Today at 6:00 pm/)
    // Friday: there is no gym tomorrow
    const [, , , thu, fri] = weekdays(5)
    good(d, thu)
    d.days[thu].statuses[idOf(d, thu, 'Gym')] = 'missed'
    expect(tipFor(d, fri)!.text).not.toMatch(/Gym/)
  })
  it('a day without a plan gets one tip about that, not advice on blocks it does not have', () => {
    const d = base()
    good(d, weekdays(5)[4])
    expect(tipFor(d, addDays(MON, 5))!.text).toBe('Nothing is planned today. One block at a fixed time is enough to make it count.')
    expect(tipFor(d, addDays(MON, 6))).toBeNull()
  })
  it('names a mistake that keeps coming back, with the fix', () => {
    const d = base()
    const days = weekdays(5)
    days.slice(0, 4).forEach((k, i) => {
      good(d, k)
      const id = idOf(d, k, ['Gym', 'Reading', 'Yoga & Mind', 'Evening Sitting'][i])
      d.days[k].statuses[id] = 'missed'
      d.days[k].why = { [id]: i === 1 ? 'came' : 'late' }
    })
    expect(tipFor(d, days[3])!.text).not.toMatch(/^You ran late on/) // twice is not a pattern yet
    expect(tipFor(d, days[4])).toMatchObject({ key: 'often:late', text: 'You ran late on 3 of the last 7 days. The fix is the block before: end each one ten minutes early today.' })
  })
  it('does not come back within a week, whatever goes wrong each day', () => {
    const d = base()
    const seen: string[] = []
    for (let i = 0; i < 28; i++) {
      const k = addDays(MON, i)
      if (dayTypeOf(k) !== 'weekday') continue
      const t = tipFor(d, k)!
      expect(seen.slice(-5)).not.toContain(t.key)
      seen.push(t.key)
      good(d, k)
      d.days[k].statuses[idOf(d, k, 'Gym')] = 'missed'
    }
    expect(seen.filter((k) => k.endsWith('gym')).length).toBeLessThanOrEqual(4) // the same block missed every day is not the same news every day
    expect(new Set(seen).size).toBeGreaterThan(14) // of twenty
  })
  it('answers a short night', () => {
    const d = base()
    const [mon, tue] = weekdays(2)
    good(d, mon)
    d.days[tue] = { date: tue, blocks: [], statuses: {}, habits: {}, updatedAt: 1, draft: true, sleep: { bed: '01:00', wake: '06:00' } }
    expect(tipFor(d, tue)!.text).toMatch(/^You slept 5h\. /)
  })
  it('uses the one Gemini wrote for that day, and is quiet when switched off or on a day off', () => {
    const d = base()
    const [mon, tue] = weekdays(2)
    good(d, mon)
    d.days[mon].next = { text: 'Lay out your gym clothes tonight.' }
    expect(tipFor(d, tue)).toEqual({ key: `ai:${tue}`, text: 'Lay out your gym clothes tonight.', by: 'ai' })
    setDayOff(d, tue, true)
    expect(tipFor(d, tue)).toBeNull()
    setDayOff(d, tue, false)
    d.settings.coach = { tips: false }
    expect(tipFor(d, tue)).toBeNull()
  })
})

describe('the routine as it was', () => {
  it('is noted once per day it changes, starting with the one before the first change', () => {
    const d = base()
    const before = structuredClone(d.templates.weekday)
    // Nothing noted without a change: it would make old settings look new to your other device
    expect(withRoutineLog(d.settings, before, d.templates.weekday, MON)).toBe(d.settings)
    d.templates.weekday[0].start = '05:05'
    const s = withRoutineLog(d.settings, before, d.templates.weekday, MON)
    expect(s.routineLog!.map((e) => [e.from, e.blocks[0][1]])).toEqual([['', '05:00'], [MON, '05:05']])
    const again = structuredClone(d.templates.weekday)
    again[0].start = '05:10'
    expect(withRoutineLog(s, d.templates.weekday, again, MON).routineLog!.map((e) => e.blocks[0][1])).toEqual(['05:00', '05:10'])
  })
})

describe('the question above your feedback', () => {
  const usual = 'What happened, what got in the way, what helped?'
  it('asks about what went differently, the cause first', () => {
    const d = fresh()
    expect(feedbackQuestion(d, MON)).toBe(usual)
    logDay(d, MON)
    expect(feedbackQuestion(d, MON)).toBe(usual)
    logDay(d, MON, { Gym: 0 })
    expect(feedbackQuestion(d, MON)).toBe('Why did Gym not happen?')
    logDay(d, MON, { Gym: 0, Reading: 0 })
    expect(feedbackQuestion(d, MON)).toBe('Why did Gym and Reading not happen?')
    logDay(d, MON, { Gym: 0, Reading: 0, 'Bunny Time': 0, 'Night Care': 0 })
    expect(feedbackQuestion(d, MON)).toBe('Why did Gym, Bunny Time and 2 more not happen?')
    logDay(d, MON, { Gym: 0, Office: 420 })
    expect(feedbackQuestion(d, MON)).toBe('What made Office run 1h over? Why did Gym not happen?')
    d.days[MON].sleep = { bed: '00:30', wake: '07:00' }
    expect(feedbackQuestion(d, MON)).toBe('What kept you up until 12:30 am? What made Office run 1h over?')
    d.days[MON].sleep = { bed: '22:20', wake: '05:00' }
    expect(feedbackQuestion(d, MON)).toBe('What made Office run 1h over? Why did Gym not happen?')
  })
  it('follows the marks you are about to save', () => {
    const d = fresh()
    const id = (title: string) => d.templates.weekday.find((b) => b.title === title)!.id
    expect(feedbackQuestion(d, MON, { [id('Office')]: 390, [id('Reading')]: 0 })).toBe('What made Office run 30m over? Why did Reading not happen?')
  })
})

describe('why a block was missed', () => {
  const day = () => {
    const d = base()
    logDay(d, MON, {})
    return d
  }
  it('offers what really happens, and can still read an old answer', () => {
    expect(REASONS.map(([, t]) => t)).toEqual(['Woke up late', 'Earlier block ran over', 'Busy elsewhere', 'Something urgent', 'Too tired', 'Distracted', 'Wrong time', 'Forgot'])
    const d = day()
    logDay(d, MON, { Gym: 0 })
    d.days[MON].why = { [idOf(d, MON, 'Gym')]: 'late' }
    expect(coachFacts(d, after([MON]), 'tip').days[0]).toMatchObject({ missed: ['Gym: Ran late'] })
  })
  it('sees it itself when you slept through the block or an earlier one ran into it', () => {
    const d = day()
    const b = (t: string) => d.days[MON].blocks.find((x) => x.title === t)!
    expect(likelyReason(d, MON, b('Gym'), {})).toBeUndefined()
    d.days[MON].sleep = { bed: '01:30', wake: '09:30' }
    expect(likelyReason(d, MON, b('Gym'), {})).toBe('woke')
    expect(likelyReason(d, MON, b('Morning Sitting'), {})).toBeUndefined() // it starts at 9:30
    expect(likelyReason(d, MON, b('Cardio & Dinner'), { [b('Office').id]: 300 })).toBeUndefined() // done as planned
    expect(likelyReason(d, MON, b('Cardio & Dinner'), { [b('Office').id]: 390 })).toBe('over')
    expect(likelyReason(d, MON, b('Reading'), { [b('Office').id]: 390 })).toBeUndefined() // too far away
  })
  it('has a tip and a better routine for each of them', () => {
    for (const [why] of REASONS) {
      const d = base()
      const days = weekdays(8)
      for (const k of days) {
        logDay(d, k, { Gym: 0 })
        d.days[k].why = { [idOf(d, k, 'Gym')]: why }
      }
      const said = weekdays(8).map((k) => tipFor(d, addDays(k, 1))?.text ?? '')
      expect(said.every((t) => t.length > 20 && !/undefined/.test(t)), why).toBe(true)
      expect(JSON.stringify(suggestRoutine(d, after(days))), why).not.toMatch(/undefined/)
    }
  })
  it('a block you sleep through moves later in the day, never earlier', () => {
    const d = base()
    d.templates.weekday.find((b) => b.title === 'Gym')!.end = '07:15'
    const days = weekdays(8)
    for (const k of days) {
      logDay(d, k, { Gym: 0 })
      d.days[k].why = { [idOf(d, k, 'Gym')]: 'woke' }
    }
    const change = suggestRoutine(d, after(days)).changes.find((c) => c.title === 'Gym')!
    expect(change.why).toContain('you woke up late')
    expect(change.to![0] >= '07:15').toBe(true)
  })
})

describe('what the coach knows about you', () => {
  const [mon, tue, wed] = weekdays(3)
  const told = () => {
    const d = base()
    for (const k of [mon, tue, wed]) logDay(d, k, {})
    return d
  }
  const say = (o: object) => ({ text: 'x', patterns: [{ id: '', kind: 'trap', text: 'A film after 11 pm costs you the next Workout', days: [mon], ...o }] })
  const put = (d: AppData, date: string, raw: unknown) => {
    const knows = learn(d, date, raw)
    if (knows) setKnows(d, date, knows)
    return knows?.patterns
  }

  it('keeps what Gemini noticed, and counts the days itself', () => {
    const d = told()
    expect(put(d, mon, say({}))).toEqual([{ id: 'p1', kind: 'trap', text: 'A film after 11 pm costs you the next Workout', days: [mon] }])
    // Seen again, in better words; the same day twice, a day that never was and a day to come do not count
    expect(put(d, wed, say({ id: 'p1', text: 'Late films cost you the next Workout', days: [mon, wed, '2020-01-01', addDays(wed, 7), 'x', 5] }))).toEqual([{ id: 'p1', kind: 'trap', text: 'Late films cost you the next Workout', days: [mon, wed] }])
    // What is not mentioned stays; the same words are the same thing, whatever the id
    expect(put(d, wed, { text: 'x', patterns: [{ id: 'zz', kind: 'trap', text: 'late films cost you the next workout', days: [tue] }, { id: '', kind: 'helps', text: 'Gym right after waking', days: [tue] }] })).toMatchObject([{ id: 'p1', days: [mon, tue, wed] }, { id: 'p2', kind: 'helps', days: [tue] }])
  })
  it('takes nothing without a day behind it, and no nonsense', () => {
    const d = told()
    for (const o of [{ days: [] }, { days: ['2020-01-01'] }, { days: 'x' }, { kind: 'boss' }, { text: '' }, { text: 5 }]) expect(learn(d, wed, say(o))!.patterns, JSON.stringify(o)).toEqual([])
    for (const raw of [null, {}, { text: 'x' }, { patterns: 'x' }]) expect(learn(d, wed, raw)).toBeNull()
    expect(learn(d, wed, { patterns: [null, 5] })).toEqual({ patterns: [], notTrue: [] })
    expect(learn(d, wed, say({ text: 'word '.repeat(60) }))!.patterns[0].text.length).toBeLessThanOrEqual(121)
  })
  it('forgets what did not come back: once after two weeks, a pattern after two months', () => {
    const d = told()
    setKnows(d, wed, { patterns: [{ id: 'p1', kind: 'trap', text: 'Once', days: [mon] }, { id: 'p2', kind: 'trap', text: 'Twice', days: [mon, tue] }, { id: 'p3', kind: 'about', text: 'Side project', days: [mon] }], notTrue: [] })
    const left = (n: number) => patternsOf(d, addDays(mon, n)).map((p) => p.text)
    expect(left(13)).toEqual(['Once', 'Twice', 'Side project'])
    expect(left(14)).toEqual(['Twice', 'Side project'])
    expect(left(61)).toEqual([])
  })
  it('never grows past twelve, and keeps what shows up most', () => {
    const d = told()
    put(d, wed, say({ days: [mon, tue, wed] }))
    for (let i = 0; i < 20; i++) put(d, wed, say({ text: `Thing number ${i}`, days: [wed] }))
    expect(patternsOf(d, wed)).toHaveLength(12)
    expect(patternsOf(d, wed)[0].text).toContain('A film')
  })
  it('what you call not true is gone for good, and Gemini is told so', () => {
    const d = told()
    put(d, mon, say({}))
    setKnows(d, tue, notTrue(d, 'p1'))
    expect(patternsOf(d, tue)).toEqual([])
    expect(put(d, wed, say({ days: [wed] }))).toEqual([])
    expect(coachFacts(d, after([mon, tue, wed]), 'tip')).toMatchObject({ profile: [], notTrue: ['A film after 11 pm costs you the next Workout'] })
  })
  it('is kept once, with the latest day, and makes no day look logged', () => {
    const d = told()
    put(d, mon, say({}))
    const next = addDays(wed, 7)
    const counted = track(d, at(addDays(next, 1)))
    setKnows(d, next, notTrue(d, 'nobody'))
    expect(Object.keys(d.days).filter((k) => d.days[k].knows)).toEqual([next])
    expect(patternsOf(d, next)).toHaveLength(1)
    expect(track(d, at(addDays(next, 1)))).toEqual(counted)
  })
  it('counts by itself what late nights do, and why blocks fall out', () => {
    const d = base()
    const days = weekdays(6)
    days.forEach((k, i) => {
      ;(i < 2 ? bad : good)(d, k)
      d.days[k].sleep = { bed: i < 3 ? '01:00' : '22:00', wake: '05:00' }
    })
    d.days[days[0]].why = { [idOf(d, days[0], 'Gym')]: 'woke', [idOf(d, days[0], 'Reading')]: 'woke' }
    d.days[days[1]].why = { [idOf(d, days[1], 'Gym')]: 'woke', [idOf(d, days[1], 'Reading')]: 'busy' }
    // The first Monday follows a Sunday without a plan: no bedtime to hold it against. The sixth is a Monday as well
    expect(track(d, after(days))).toEqual({ days: 6, productive: 4, nights: 4, lateNights: 2, productiveAfterLate: 1, productiveAfterOnTime: 2, reasons: [{ why: 'Woke up late', days: 2 }, { why: 'Busy elsewhere', days: 1 }] })
  })
})
