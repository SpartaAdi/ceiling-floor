/**
 * Asks Gemini for a tip or a routine. Free of Deno and of the database, so the tests can run it.
 * What it may see is decided in coachFacts, and whether an answer is good enough in checkRoutine.
 */
import { checkRoutine, coachFacts } from './coach.ts'
import type { Clock, RState } from './rules.ts'

export const URL_INTERACTIONS = 'https://generativelanguage.googleapis.com/v1beta/interactions'
/** The app stops waiting after 65 seconds */
const PATIENCE_MS = 58_000
/** Thinking takes Gemini up to half a minute. After that another try, which thinks less, is quicker than waiting. */
const FIRST_MS = 34_000
/** Google's own advice for these: wait a little, then ask again */
const BUSY = [429, 500, 502, 503, 504]
const TRIES = 4

export interface Ask {
  kind: 'routine' | 'tip'
  state: RState
  clock: Clock
  /** Minutes into the day the tip is for, when it is asked for during that day */
  now?: number
  key: string
  model: string
  /** Asked every second time while the first one is busy */
  spare?: string
  fetch?: typeof globalThis.fetch
  pause?: (ms: number) => Promise<unknown>
}

const VOICE = 'Write plain, kind English to "you". No greeting, no emoji, no exclamation marks, no long dashes, no medical advice. Write times like 6:30 pm.'

/** Shared by both: how a night is read, and where a cause may be looked for */
const CAUSES = `Reading sleep: a night belongs to the evening it began. A "bed" of 01:30 means they stayed up until 1:30 am at the end of "eveningOf", so what went wrong is something they did that evening. "bedLateBy" and "wokeLateBy" compare it with their own plan: going to bed late is what makes them get up late, and that costs the first blocks of "morningOf".
Finding a cause: A cause always comes before its effect. Never explain a missed block with a night or a note that came after it. Effects can last: a trip, a hard day or short nights can still be felt two or more days later, so read all notes and nights, also of days "not counted", before you decide.
When a note, a reason or a night shows the cause, say it. When you connect things yourself, say "probably". When nothing points to a cause, do not make one up.`

const TIP = `You are the personal coach of one person who wants to keep their day routine. The input is JSON about their days. First note what you learned about them in "patterns", then write one tip in "text" for "tipIsFor", which is "today" for them; "yesterday" is the day before it.
They know the basics. Never give advice that fits anybody, such as going to bed on time, ending or starting on time, trying harder, staying focused, protecting a block or setting an alarm. If your tip would also help a stranger, think again. Repeating the times of their own plan is not advice.
Work in this order, without showing it:
1. Their own words come first: "today.feedback", which they have just written, then "note" of the latest days. What happened, what are they going through, and what does it do to the rest of today and to tomorrow?
2. Follow the chain. "changed" shows what was moved, ran over or was cut short, "missed" what fell out. Usually something ran over or came up, it pushed out a later block, that made the evening late, and that cost the next morning. A missed block or a late night is the end of a chain, not its start.
3. Check it against "routine": how often each block is done, how long it really takes, why it is missed. A block that fails most days is planned wrong, so change the plan, not the person.
4. Look at "profile", what you know about them so far, and at "counted", what the app counted by itself. If yesterday fits a trap they know, say so and by how many days, and use what has helped them before.
5. Choose the earliest link they can still change today, and say exactly how: which block to end, shorten, swap, move or drop, at what time, and what that makes room for. Work often decides the evening: when it ran over, say what to finish or hand over, and by when.
Say first what you understood, in a few words of your own, so that they feel heard. If they are ill, sad or worn out, make the day smaller, never harder. If the last days went well, name what made it work and build on it.
If there is no feedback, note or reason and you cannot see the cause, do not fill the gap with a general tip. Name the most telling thing you do see, then ask one precise question about it that they can answer under "Your feedback" on the same page.
"nightBefore" is the sleep just before that day. "lastNight" is the sleep between yesterday and today: it came after every day in "days", so it explains today only. "blocksBeforeWaking" are today's blocks they slept through. A late night is a sign: look for what in that evening led to it.
${CAUSES}
"today.now" is the time they read this; without it they read it in the morning. Use only blocks and times from planThatDay for what to do. "dayAfter" is the day after that: promise nothing for it that is not there. Do not repeat or rephrase anything in alreadySaid, and take no facts from it, because it can be wrong. Use only facts from the input.
At most three short sentences and 320 characters.
"patterns" is your memory of this person: at most four, only what "days" or "today.feedback" shows, new or once more. "kind" is "trap" for what makes them lose blocks, "helps" for what made a day work, "about" for lasting facts of their life that shape their days, such as a side project. "text" is one plain sentence to "you" of at most 100 characters that names cause and effect, such as "A film after 11 pm costs you the next Workout". "days" are the dates that show it. When it is already in "profile", use its id and add only the new dates; else leave the id empty. Never bring back anything in "notTrue". Never write down names, health, money or private matters of other people, and judge what they do, not who they are.
What was seen on one day is not a habit: say "last night", not "late nights", and leave out "always", "keep" and "again" until "seenOn" is two or more. ${VOICE}`

const ROUTINE = `You improve one person's weekday routine so that they can keep it. The input is JSON.
"routine" has each block with how often it was done, its usual start and length, and why it was missed. "days" has their notes and what was "changed" that day: moved, ran over, cut short; "nightBefore" is the sleep just before that day. "profile" is what you know about them and "counted" what the app counted: build the routine around their traps and what helps them. "answers" is what they said about earlier suggestions: always obey it. "draft" is what simple rules suggest: improve on it with what the notes and answers tell you.
Return the whole routine, every block in order of time, with these rules:
- Keep the id, title and area of a block that stays. Use an empty id only for a new block, and only when a note or answer asks for one.
- Change as little as you can: at most six blocks. Leave every other block exactly as it is. If the routine works, return it unchanged.
- Blocks never overlap. Times are HH:MM, in steps of 5 minutes, and no block runs past midnight.
- At least 7 hours between "bed" and "wake". "wake" is not after the first block starts, "bed" not before the last one ends.
- Each area stays between its floorMinutes and ceilingMinutes in total, or closer to them than now.
- Do not move, shorten or drop a block with area "none" unless a note or answer is about it.
- Shorten a block before you drop it.
${CAUSES}
"why" is one short sentence with the reason for a changed block, naming the numbers, note or answer behind it, and is empty for an unchanged one. ${VOICE}`

const text = { type: 'string' }
const object = (properties: Record<string, unknown>) => ({ type: 'object', properties, required: Object.keys(properties) })
const SCHEMA = {
  // The patterns come first, so the tip is written with them in mind
  tip: object({
    patterns: { type: 'array', items: object({ id: text, kind: { type: 'string', enum: ['trap', 'helps', 'about'] }, text, days: { type: 'array', items: text } }) },
    text,
  }),
  routine: object({ wake: text, bed: text, blocks: { type: 'array', items: object({ id: text, title: text, area: text, start: text, end: text, why: text }) } }),
}

/** The JSON of the last thing the model said, or null */
function read(answer: unknown): unknown {
  const steps = (answer as { steps?: { type?: string; content?: { type?: string; text?: string }[] }[] })?.steps ?? []
  const said = steps.filter((s) => s.type === 'model_output').pop()?.content?.filter((c) => c.type === 'text').map((c) => c.text ?? '').join('')
  try {
    return said ? JSON.parse(said) : null
  } catch {
    return null
  }
}

/** Null = no usable answer. Throws when Gemini cannot be reached; the message never holds the key. */
export async function askGemini({ kind, state, clock, now, key, model, spare = model, fetch = globalThis.fetch, pause = (ms) => new Promise((r) => setTimeout(r, ms)) }: Ask): Promise<unknown> {
  const facts = JSON.stringify(coachFacts(state, clock, kind, now))
  const until = Date.now() + PATIENCE_MS
  const once = async (input: string, tried = 0): Promise<unknown> => {
    const left = until - Date.now()
    const again = () => tried + 1 < TRIES && until - Date.now() > 12_000
    try {
      const r = await fetch(URL_INTERACTIONS, {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: tried % 2 ? spare : model,
          input,
          store: false,
          system_instruction: kind === 'tip' ? TIP : ROUTINE,
          generation_config: tried ? { thinking_level: 'low' } : undefined,
          response_format: { type: 'text', mime_type: 'application/json', schema: SCHEMA[kind] },
        }),
        signal: AbortSignal.timeout(Math.max(1000, tried ? left : Math.min(left, FIRST_MS))),
      })
      if (r.ok) return read(await r.json())
      if (!BUSY.includes(r.status) || !again()) throw new Error(`Gemini answered ${r.status}`)
    } catch (e) {
      if ((e as Error).name !== 'TimeoutError' || !again()) throw e
    }
    await pause(1000 * 2 ** tried)
    return once(input, tried + 1)
  }
  const first = await once(facts)
  if (kind === 'tip' || checkRoutine(state, clock, first)) return first
  if (until - Date.now() < 10_000) return null
  const second = await once(`${facts}\n\nYour last answer was refused because it broke one of the rules: ${JSON.stringify(first)}\nCheck overlaps, sleep, areas, answers and blocks with area "none", and answer again.`)
  return checkRoutine(state, clock, second) ? second : null
}
