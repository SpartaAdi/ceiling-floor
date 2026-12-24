/**
 * Asks Gemini for a tip or a routine. Free of Deno and of the database, so the tests can run it.
 * What it may see is decided in coachFacts, and whether an answer is good enough in checkRoutine.
 */
import { checkRoutine, coachFacts } from './coach.ts'
import type { Clock, RState } from './rules.ts'

export const URL_INTERACTIONS = 'https://generativelanguage.googleapis.com/v1beta/interactions'
/** The app stops waiting after 40 seconds */
const PATIENCE_MS = 35_000
/** Google's own advice for these: wait a little, then ask again */
const BUSY = [429, 500, 502, 503, 504]
const TRIES = 4

export interface Ask {
  kind: 'routine' | 'tip'
  state: RState
  clock: Clock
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

const TIP = `You coach one person on keeping their day routine. The input is JSON with their last closed days.
Write one tip for the day "tipIsFor". They read it that morning, so "yesterday" is the last closed day and "today" is tipIsFor.
Think like a good coach: honest, warm, on their side, and after one small step that makes today better than yesterday.
First say in a few words what went wrong on the last closed day and why, using their note and reasons. If the same mistake shows up on several days, name it and how often. If nothing went wrong, say what they did well.
"nightBefore" is the sleep just before that day. "lastNight" is the sleep between yesterday and today: it came after every day in "days", so it explains today only. "blocksBeforeWaking" are today's blocks they slept through. If there are any, that matters more than what was missed yesterday: say how late they went to bed and what it cost today, and make the one thing about ending tonight on time, at "plannedBed".
${CAUSES}
Then give one concrete thing to do today so that it does not happen again, naming a block and its time from planThatDay.
Do not repeat or rephrase anything in alreadySaid. Use only facts from the input.
At most two short sentences and 200 characters. ${VOICE}`

const ROUTINE = `You improve one person's weekday routine so that they can keep it. The input is JSON.
"routine" has each block with how often it was done, its usual start and length, and why it was missed. "days" has their notes; "nightBefore" is the sleep just before that day. "answers" is what they said about earlier suggestions: always obey it. "draft" is what simple rules suggest: improve on it with what the notes and answers tell you.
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
  tip: object({ text }),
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
export async function askGemini({ kind, state, clock, key, model, spare = model, fetch = globalThis.fetch, pause = (ms) => new Promise((r) => setTimeout(r, ms)) }: Ask): Promise<unknown> {
  const facts = JSON.stringify(coachFacts(state, clock, kind))
  const until = Date.now() + PATIENCE_MS
  const once = async (input: string, tried = 0): Promise<unknown> => {
    const r = await fetch(URL_INTERACTIONS, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: tried % 2 ? spare : model, input, store: false, system_instruction: kind === 'tip' ? TIP : ROUTINE, response_format: { type: 'text', mime_type: 'application/json', schema: SCHEMA[kind] } }),
      signal: AbortSignal.timeout(Math.max(1000, until - Date.now())),
    })
    if (BUSY.includes(r.status) && tried + 1 < TRIES && until - Date.now() > 12_000) {
      await pause(1000 * 2 ** tried)
      return once(input, tried + 1)
    }
    if (!r.ok) throw new Error(`Gemini answered ${r.status}`)
    return read(await r.json())
  }
  const first = await once(facts)
  if (kind === 'tip' || checkRoutine(state, clock, first)) return first
  if (until - Date.now() < 10_000) return null
  const second = await once(`${facts}\n\nYour last answer was refused because it broke one of the rules: ${JSON.stringify(first)}\nCheck overlaps, sleep, areas, answers and blocks with area "none", and answer again.`)
  return checkRoutine(state, clock, second) ? second : null
}
