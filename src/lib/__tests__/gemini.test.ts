import { describe, expect, it } from 'vitest'
import { askGemini, URL_INTERACTIONS } from '../../../supabase/functions/_shared/gemini.ts'
import { checkTip } from '../../../supabase/functions/_shared/coach.ts'
import { addDays } from '../../../supabase/functions/_shared/rules.ts'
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
  it('last night belongs to today: it never explains what was missed the day before', async () => {
    const d = state()
    const today = addDays(MON, 4)
    const s = server(answer({ text: 'x' }))
    delete d.days[today]
    d.days[addDays(MON, 3)].sleep = { bed: '23:00', wake: '05:30' }
    d.days[today] = { date: today, blocks: [], statuses: {}, habits: {}, updatedAt: 1, sleep: { bed: '01:30', wake: '09:00' } }
    await askGemini({ kind: 'tip', state: d, clock: { date: addDays(MON, 3), minutes: 1439 }, key: 'k', model: 'm', fetch: s.fetch })
    const facts = JSON.parse(s.asked[0].body.input as string)
    // Gym at 6:15 was over before getting up at 9: lost today, and no longer something to ask for
    expect(facts.lastNight).toMatchObject({ betweenDays: [addDays(MON, 3), today], bed: '01:30', wake: '09:00' })
    expect(facts.lastNight.blocksBeforeWaking).toContain('Gym')
    expect(facts.planThatDay.join()).not.toContain('Gym')
    expect(facts.planThatDay.join()).toContain('Reading')
    // Each earlier day carries its own night, and an unknown one stays unknown
    expect(facts.days[3].nightBefore).toBe('23:00-05:30')
    expect(facts.days[2]).not.toHaveProperty('nightBefore')
    expect(s.asked[0].body.system_instruction).toMatch(/lastNight.*never the reason for anything in "days"/)
    expect(s.asked[0].body.system_instruction).toMatch(/Never guess a reason/)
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
  for (const x of [null, {}, { text: '' }, { text: 'Go.' }, { text: 'x '.repeat(200) }, { text: 5 }]) expect(checkTip(x)).toBeNull()
})
