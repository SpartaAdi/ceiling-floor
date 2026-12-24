import { describe, expect, it } from 'vitest'
import { askGemini, URL_INTERACTIONS } from '../../../supabase/functions/_shared/gemini.ts'
import { checkTip } from '../../../supabase/functions/_shared/coach.ts'
import { addDays } from '../../../supabase/functions/_shared/rules.ts'
import { editDayBlock, setDayOff, setKnows, setMinutes, setNextTip, setNote } from '../dayLogic'
import { fresh, idOf, logDay, MON } from './helpers'

const state = () => {
  const d = fresh()
  d.templates.weekend = []
  for (let i = 0; i < 5; i++) logDay(d, addDays(MON, i), { Gym: 0 })
  d.days[MON].note = 'Client call ran over'
  d.days[MON].why = { [idOf(d, MON, 'Gym')]: 'late' }
  return d
}
const clock = { date: addDays(MON, 4), minutes: 1400 }
const answer = (o: unknown) => ({ status: 'completed', steps: [{ type: 'thought' }, { type: 'model_output', content: [{ type: 'text', text: JSON.stringify(o) }] }] })
/** Answers one after the other, and remembers what was asked */
function server(...answers: unknown[]) {
  const asked: { url: string; headers: Record<string, string>; body: Record<string, unknown> }[] = []
  const fetch = async (url: string | URL | Request, init?: RequestInit) => {
    asked.push({ url: String(url), headers: init!.headers as Record<string, string>, body: JSON.parse(String(init!.body)) })
    const a = answers.shift()
    if (a instanceof Error || a instanceof DOMException) throw a
    return a instanceof Response ? a : new Response(JSON.stringify(a))
  }
  return { asked, fetch }
}
const same = (d: ReturnType<typeof state>, end = '22:00') => ({ wake: '05:00', bed: '22:00', blocks: d.templates.weekday.map((b) => ({ id: b.id, title: b.title, area: '', start: b.start, end: b.title === 'Reading' ? end : b.end, why: 'Shorter' })) })

describe('asking Gemini', () => {
  it('sends the key in a header, asks it not to keep the request, and never says who you are', async () => {
    const s = server(answer({ text: 'Gym lost to a late call. Today at 6:30 am, leave before you open mail.' }))
    const d = state()
    const got = await askGemini({ kind: 'tip', state: d, clock, key: 'k-123', model: 'gemini-x', fetch: s.fetch })
    expect(got).toEqual({ text: 'Gym lost to a late call. Today at 6:30 am, leave before you open mail.' })
    const [q] = s.asked
    expect(q.url).toBe(URL_INTERACTIONS)
    expect(q.url).not.toContain('k-123')
    expect(q.headers['x-goog-api-key']).toBe('k-123')
    expect(q.body).toMatchObject({ model: 'gemini-x', store: false, response_format: { type: 'text', mime_type: 'application/json' } })
    const facts = JSON.parse(q.body.input as string)
    expect(facts.days[0]).toMatchObject({ note: 'Client call ran over', missed: ['Gym: Ran late'] })
    expect(facts.tipIsFor).toBe(addDays(clock.date, 1))
    expect(JSON.stringify(q.body)).not.toMatch(/email|user_id|updatedAt/)
  })
  it('hears two weeks of notes, and last night when you add it in the morning', async () => {
    const d = state()
    const s = server(answer({ text: 'x' }), answer({ text: 'x' }))
    const ask = () => askGemini({ kind: 'tip', state: d, clock: { date: addDays(MON, 11), minutes: 1439 }, key: 'k', model: 'm', fetch: s.fetch })
    d.days[MON].note = 'n'.repeat(900)
    await ask()
    d.days[addDays(MON, 12)] = { date: addDays(MON, 12), blocks: [], statuses: {}, habits: {}, updatedAt: 1, sleep: { bed: '01:10', wake: '07:20' } }
    await ask()
    const [night, morning] = s.asked.map((q) => JSON.parse(q.body.input as string))
    expect(night.days[0]).toMatchObject({ date: MON, note: 'n'.repeat(900) })
    expect(night).not.toHaveProperty('lastNight')
    expect(morning).toHaveProperty('lastNight')
  })
  it('a late night belongs to the evening before, and is measured against your own plan', async () => {
    const d = state()
    const [wed, thu, fri] = [2, 3, 4].map((n) => addDays(MON, n))
    const s = server(answer({ text: 'x' }))
    delete d.days[fri]
    d.days[thu].sleep = { bed: '22:00', wake: '05:00' }
    d.days[fri] = { date: fri, blocks: [], statuses: {}, habits: {}, updatedAt: 1, sleep: { bed: '01:30', wake: '09:00' } }
    await askGemini({ kind: 'tip', state: d, clock: { date: thu, minutes: 1439 }, key: 'k', model: 'm', fetch: s.fetch })
    const facts = JSON.parse(s.asked[0].body.input as string)
    // The plan ends at 10 pm and starts at 5 am. Gym at 6:15 was over before 9: lost today, and no longer something to ask for
    expect(facts.lastNight).toMatchObject({ eveningOf: thu, morningOf: fri, bed: '01:30', plannedBed: '22:00', bedLateBy: '3h 30m', wake: '09:00', plannedWake: '05:00', wokeLateBy: '4h' })
    expect(facts.lastNight.blocksBeforeWaking).toContain('Gym')
    expect(facts.planThatDay.join()).not.toContain('Gym')
    expect(facts.planThatDay.join()).toContain('Reading')
    // Each earlier day carries its own night; one on time is not late, and an unknown one stays unknown
    expect(facts.days[3].nightBefore).toMatchObject({ eveningOf: wed, bed: '22:00', wake: '05:00' })
    expect(facts.days[3].nightBefore).not.toHaveProperty('bedLateBy')
    expect(facts.days[3].nightBefore).not.toHaveProperty('wokeLateBy')
    expect(facts.days[2]).not.toHaveProperty('nightBefore')
  })
  it('may look further back for a cause, also at days that do not count, but never forward', async () => {
    const d = state()
    const [tue, thu] = [1, 3].map((n) => addDays(MON, n))
    d.days[tue].note = 'Travelled all day'
    setDayOff(d, tue, true)
    d.days[addDays(MON, -1)] = { date: addDays(MON, -1), blocks: [], statuses: {}, habits: {}, updatedAt: 1, sleep: { bed: '02:00', wake: '06:00' } }
    const s = server(answer({ text: 'x' }), answer(same(d)))
    for (const kind of ['tip', 'routine'] as const) await askGemini({ kind, state: d, clock: { date: thu, minutes: 1439 }, key: 'k', model: 'm', fetch: s.fetch })
    for (const q of s.asked) {
      const { days } = JSON.parse(q.body.input as string)
      expect(days.find((x: { date: string }) => x.date === tue)).toEqual({ date: tue, result: 'not counted', note: 'Travelled all day' })
      expect(days[0]).toMatchObject({ date: addDays(MON, -1), result: 'not closed', nightBefore: { bed: '02:00' } })
      expect(days[0]).not.toHaveProperty('missed')
      expect(q.body.system_instruction).toMatch(/A cause always comes before its effect/)
      expect(q.body.system_instruction).toMatch(/two or more days later/)
      expect(q.body.system_instruction).toMatch(/say "probably"/)
    }
  })
  it('sees what ran over, was cut short or was moved, and what usually happens to each block', async () => {
    const d = state()
    const thu = addDays(MON, 3)
    const block = (title: string) => d.days[thu].blocks.find((b) => b.title === title)!
    setMinutes(d, thu, block('Office').id, 420)
    setMinutes(d, thu, block('Yoga & Mind').id, 30)
    editDayBlock(d, thu, { ...block('Reading'), start: '22:30', end: '23:00' })
    const s = server(answer({ text: 'x' }))
    await askGemini({ kind: 'tip', state: d, clock: { date: thu, minutes: 1439 }, key: 'k', model: 'm', fetch: s.fetch })
    const facts = JSON.parse(s.asked[0].body.input as string)
    expect(facts.days.at(-1).changed).toEqual(['Yoga & Mind 05:15-06:15: only 30m of 1h', 'Office 11:00-17:00: ran 1h over', 'Reading moved from 21:30-22:00 to 22:30-23:00'])
    expect(facts.days[0]).not.toHaveProperty('changed')
    expect(facts.routine.find((b: { title: string }) => b.title === 'Gym')).toMatchObject({ start: '06:30', end: '08:30', days: 4, done: 0, missedBecause: { late: 1 } })
  })
  it('hears your feedback about today, at the time you give it, and plans only what is still ahead', async () => {
    const d = state()
    const [thu, fri] = [3, 4].map((n) => addDays(MON, n))
    delete d.days[fri]
    setNextTip(d, thu, 'The tip that is on the page right now.')
    setNote(d, fri, 'Boss called at 7, no energy left')
    setMinutes(d, fri, d.templates.weekday.find((b) => b.title === 'Gym')!.id, null)
    setMinutes(d, fri, d.templates.weekday.find((b) => b.title === 'Bunny Time')!.id, 90)
    const s = server(answer({ text: 'x' }))
    await askGemini({ kind: 'tip', state: d, clock: { date: thu, minutes: 1439 }, now: 1000, key: 'k', model: 'm', fetch: s.fetch })
    const facts = JSON.parse(s.asked[0].body.input as string)
    expect(facts.today).toEqual({ now: '16:40', feedback: 'Boss called at 7, no energy left', done: ['Bunny Time'], missed: ['Gym'] })
    expect(facts.planThatDay).toEqual(['11:00-17:00 Office', '17:00-18:00 Cardio & Dinner', '19:30-21:00 Evening Sitting', '21:00-21:30 Night Care', '21:30-22:00 Reading'])
    expect(facts.alreadySaid[0]).toBe('The tip that is on the page right now.')
  })
  it('is told to go deeper than what everybody knows, and to ask when it cannot see the cause', async () => {
    const s = server(answer({ text: 'x' }))
    await askGemini({ kind: 'tip', state: state(), clock, key: 'k', model: 'm', fetch: s.fetch })
    const told = s.asked[0].body.system_instruction as string
    expect(told).toMatch(/Never give advice that fits anybody/)
    expect(told).toMatch(/earliest link/)
    expect(told).toMatch(/today\.feedback/)
    expect(told).toMatch(/one precise question/)
    expect(told).not.toMatch(/ending tonight on time/)
  })
  it('asks once more when a routine breaks the rules, and gives up after that', async () => {
    const d = state()
    const bad = { ...same(d), bed: '23:59' } // five hours of sleep
    const s = server(answer(bad), answer(same(d, '21:45')))
    expect(await askGemini({ kind: 'routine', state: d, clock, key: 'k', model: 'm', fetch: s.fetch })).toEqual(same(d, '21:45'))
    expect(s.asked).toHaveLength(2)
    expect(s.asked[1].body.input).toContain('refused')
    const never = server(answer(bad), answer(bad), answer(bad))
    expect(await askGemini({ kind: 'routine', state: d, clock, key: 'k', model: 'm', fetch: never.fetch })).toBeNull()
    expect(never.asked).toHaveLength(2)
  })
  it('tries again when Google is busy, on the other model every second time', async () => {
    const busy = () => new Response('', { status: 503 })
    const waits: number[] = []
    const ask = (s: ReturnType<typeof server>) =>
      askGemini({ kind: 'tip', state: state(), clock, key: 'k', model: 'main', spare: 'other', fetch: s.fetch, pause: async (ms) => void waits.push(ms) })
    const s = server(busy(), new Response('', { status: 429 }), answer({ text: 'x' }))
    expect(await ask(s)).toEqual({ text: 'x' })
    expect(s.asked.map((q) => q.body.model)).toEqual(['main', 'other', 'main'])
    expect(waits).toEqual([1000, 2000])
    const never = server(busy(), busy(), busy(), busy(), busy())
    await expect(ask(never)).rejects.toThrow(/^Gemini answered 503$/)
    expect(never.asked).toHaveLength(4)
    const refused = server(new Response('', { status: 403 }), answer({ text: 'x' }))
    await expect(ask(refused)).rejects.toThrow(/^Gemini answered 403$/) // a wrong key stays wrong
    expect(refused.asked).toHaveLength(1)
  })
  it('a slow answer is cut off in time to ask the other model, which thinks less', async () => {
    const slow = () => new DOMException('Signal timed out.', 'TimeoutError')
    const ask = (s: ReturnType<typeof server>) => askGemini({ kind: 'tip', state: state(), clock, key: 'k', model: 'main', spare: 'other', fetch: s.fetch, pause: async () => {} })
    const s = server(slow(), answer({ text: 'x' }))
    expect(await ask(s)).toEqual({ text: 'x' })
    expect(s.asked.map((q) => [q.body.model, q.body.generation_config])).toEqual([['main', undefined], ['other', { thinking_level: 'low' }]])
    await expect(ask(server(slow(), slow(), slow(), slow(), slow()))).rejects.toThrow('timed out')
    await expect(ask(server(new TypeError('no network'), answer({ text: 'x' })))).rejects.toThrow('no network')
  })
  it('knows your profile and what the app counted, and says what it noticed', async () => {
    const d = state()
    setKnows(d, clock.date, { patterns: [{ id: 'p1', kind: 'trap', text: 'Late films cost you the next Workout', days: [MON, addDays(MON, 1)] }], notTrue: [] })
    const s = server(answer({ text: 'x' }), answer(same(d)))
    for (const kind of ['tip', 'routine'] as const) await askGemini({ kind, state: d, clock, key: 'k', model: 'm', fetch: s.fetch })
    for (const q of s.asked) {
      const facts = JSON.parse(q.body.input as string)
      expect(facts.profile).toEqual([{ id: 'p1', kind: 'trap', text: 'Late films cost you the next Workout', seenOn: 2, last: addDays(MON, 1) }])
      expect(facts.counted).toMatchObject({ days: 5, reasons: [{ why: 'Ran late', days: 1 }] })
      expect(q.body.system_instruction).toMatch(/"profile"/)
    }
    const { schema } = s.asked[0].body.response_format as { schema: { required: string[]; properties: Record<string, unknown> } }
    expect(schema.required).toEqual(['patterns', 'text'])
    expect(s.asked[0].body.system_instruction).toMatch(/seen on one day/)
    expect(s.asked[0].body.system_instruction).toMatch(/Never write down names, health, money/)
  })
  it('knows what the day after holds, so it promises nothing that is not there', async () => {
    const s = server(answer({ text: 'x' }), answer({ text: 'x' }))
    for (const date of [addDays(MON, 2), addDays(MON, 3)]) await askGemini({ kind: 'tip', state: state(), clock: { date, minutes: 1439 }, key: 'k', model: 'm', fetch: s.fetch })
    const [thu, fri] = s.asked.map((q) => JSON.parse(q.body.input as string))
    expect(thu.dayAfter).toEqual({ date: addDays(MON, 4), startsWith: '05:00 Morning Reset' })
    expect(fri.dayAfter).toEqual({ date: addDays(MON, 5), startsWith: 'nothing planned' })
    expect(s.asked[0].body.system_instruction).toMatch(/times of their own plan is not advice/)
  })
  it('an error, an empty answer or half an answer is no answer, and the key stays out of the message', async () => {
    const d = state()
    const ask = (a: unknown) => askGemini({ kind: 'tip', state: d, clock, key: 'k-123', model: 'm', fetch: server(a).fetch })
    await expect(ask(new Response('no such key k-123', { status: 400 }))).rejects.toThrow(/^Gemini answered 400$/)
    expect(await ask({ status: 'completed', steps: [] })).toBeNull()
    expect(await ask({ steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"text": "cut' }] }] })).toBeNull()
  })
})

it('a tip from Gemini is one or two plain sentences, or nothing', () => {
  expect(checkTip({ text: '  Gym slipped — start with ten minutes at 6:30 am.\n' })).toBe('Gym slipped, start with ten minutes at 6:30 am.')
  expect(checkTip({ text: 'Office ran an hour over on three days, and each time Deep Block paid for it. '.repeat(4) })).not.toBeNull() // room to think
  for (const x of [null, {}, { text: '' }, { text: 'Go.' }, { text: 'x '.repeat(200) }, { text: 5 }]) expect(checkTip(x)).toBeNull()
})
