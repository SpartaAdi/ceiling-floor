/** One scheduled run: who to look at, what to send, and never the same thing twice. */
import { localNow, planNotes, type Note, type NoteState, type Sent } from './reminders.ts'
import { addDays, upgradeSettings } from './rules.ts'

export interface Device {
  id: string
  user_id: string
  tz: string
  created_at: string
}
export interface Deps<D extends Device = Device> {
  devices: () => Promise<D[]>
  state: (userId: string) => Promise<NoteState | null>
  /** What this person was sent since a date */
  sent: (userId: string, since: string) => Promise<Sent[]>
  /** Write it down before sending. False when another run already did. */
  claim: (userId: string, s: Sent) => Promise<boolean>
  push: (device: D, note: Note) => Promise<boolean>
}

export async function runReminders<D extends Device>(deps: Deps<D>, now: Date) {
  const devices = await deps.devices()
  const people = new Map<string, D[]>()
  for (const d of devices) people.set(d.user_id, [...(people.get(d.user_id) ?? []), d])
  let sent = 0
  for (const [user, own] of people) {
    try {
      const newest = [...own].sort((a, b) => (a.created_at < b.created_at ? 1 : -1))[0]
      const clock = localNow(now, newest.tz || 'Asia/Kolkata')
      const saved = await deps.state(user)
      if (!saved) continue
      // The cloud copy may still have settings from the previous version; read them as the app does
      const state = { ...saved, settings: upgradeSettings(saved.settings ?? {}) }
      for (const note of planNotes(state, await deps.sent(user, addDays(clock.date, -35)), clock)) {
        if (!(await deps.claim(user, { date: clock.date, kind: note.kind, cause: note.cause }))) continue
        for (const d of own) if (await deps.push(d, note)) sent++
      }
    } catch (e) {
      console.error('reminders failed for one account', (e as Error).message)
    }
  }
  return { checked: devices.length, sent }
}
