import { describe, expect, it, vi } from 'vitest'
import type { Note, Sent } from '../../../supabase/functions/_shared/reminders.ts'
import { runReminders, type Deps, type Device } from '../../../supabase/functions/_shared/run.ts'
import { addDays } from '../../../supabase/functions/_shared/rules.ts'
import { MON, SUN, fresh, logDay } from './helpers'

const device = (id: string, p: Partial<Device> = {}): Device => ({ id, user_id: 'u1', tz: 'Asia/Kolkata', created_at: '2026-01-01', ...p })
const night = new Date(`${MON}T21:30:00+05:30`)

/** The database's side: a claim succeeds once per user, day, kind and cause. */
function server(devices: Device[], state: unknown = fresh()) {
  const log = new Map<string, Sent>()
  const pushed: [string, Note][] = []
  const deps: Deps = {
    devices: async () => devices,
    state: async () => state as never,
    sent: async () => [...log.values()],
    claim: async (user, s) => {
      const key = [user, s.date, s.kind, s.cause].join('|')
      if (log.has(key)) return false
      log.set(key, s)
      return true
    },
    push: async (d, n) => {
      pushed.push([d.id, n])
      return true
    },
  }
  return { deps, pushed, log }
}

describe('the five-minute run', () => {
  it('sends one note to every device', async () => {
    const s = server([device('phone'), device('mac')])
    expect(await runReminders(s.deps, night)).toEqual({ checked: 2, sent: 2 })
    expect(s.pushed.map(([id, n]) => [id, n.kind])).toEqual([['phone', 'close'], ['mac', 'close']])
  })
  it('two runs at the same moment never send twice, nor does the next one', async () => {
    const s = server([device('phone')])
    await Promise.all([runReminders(s.deps, night), runReminders(s.deps, night)])
    await runReminders(s.deps, new Date(night.getTime() + 300_000))
    expect(s.pushed).toHaveLength(1)
  })
  it('three habits due together make one note a device, even when two runs meet', async () => {
    const d = fresh()
    d.settings.reminders = { mute: ['morning', 'slip', 'nudge', 'close', 'week'] } as never
    d.habits = ['Steam', 'Brush', 'Skin'].map((label) => ({ id: label, label, kind: 'daily', times: ['21:30'] }) as never)
    const s = server([device('phone'), device('mac')], d)
    await Promise.all([runReminders(s.deps, night), runReminders(s.deps, night)])
    await runReminders(s.deps, new Date(night.getTime() + 300_000))
    expect(s.pushed.map(([id, n]) => [id, n.title])).toEqual([['phone', '3 habits for 9:30 pm'], ['mac', '3 habits for 9:30 pm']])
  })
  it('sends nothing when the claim cannot be stored', async () => {
    const s = server([device('phone')])
    s.deps.claim = async () => { throw new Error('no table') }
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(await runReminders(s.deps, night)).toEqual({ checked: 1, sent: 0 })
    expect(s.pushed).toHaveLength(0)
    err.mockRestore()
  })
  it('one person’s failure does not stop the others', async () => {
    const s = server([device('a'), device('b', { user_id: 'u2' })])
    const state = s.deps.state
    s.deps.state = async (u) => (u === 'u1' ? Promise.reject(new Error('down')) : state(u))
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    await runReminders(s.deps, night)
    expect(s.pushed.map(([id]) => id)).toEqual(['b'])
    err.mockRestore()
  })
  it('follows the time zone of the newest device', async () => {
    const s = server([device('old', { tz: 'America/New_York' }), device('new', { created_at: '2026-06-01' })])
    expect((await runReminders(s.deps, night)).sent).toBe(2)
  })
  it('an account with nothing synced yet gets nothing', async () => {
    const s = server([device('phone')], null)
    expect((await runReminders(s.deps, night)).sent).toBe(0)
  })
  it('reads settings still saved by the previous version as the app would', async () => {
    const now = fresh()
    const later = new Date(`${SUN}T19:00:00+05:30`)
    for (const n of [0, 1, 2, 3, 4]) logDay(now, addDays(MON, n))
    const old = structuredClone(now)
    const { rangeLog: _log, ...settings } = old.settings
    old.settings = { ...settings, areasVersion: 2, lifeAreas: settings.lifeAreas!.map(({ range: _range, ...a }) => a) }
    const [a, b] = [server([device('phone')], now), server([device('phone')], old)]
    await runReminders(a.deps, later)
    await runReminders(b.deps, later)
    expect(a.pushed[0][1].kind).toBe('week')
    expect(b.pushed).toEqual(a.pushed)
  })
})
