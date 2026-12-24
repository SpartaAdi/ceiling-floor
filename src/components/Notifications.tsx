import type { NoteKind, Reminders } from '../types'
import { DEFAULT_TIMES, eveningAt, previewNote, type NoteState } from '../../supabase/functions/_shared/reminders.ts'
import type { Clock } from '../../supabase/functions/_shared/rules.ts'
import { useStore } from '../store/AppStore'
import { useSync } from '../sync/SyncProvider'
import { hhmm } from '../lib/dayLogic'
import { clockLabel } from '../lib/format'
import { toMin } from '../lib/time'
import { Switch } from './ui'

const KINDS: { id: NoteKind; label: string; hint: string; quiet: string; time?: 'morning' | 'evening' }[] = [
  { id: 'morning', label: 'Morning tip', hint: 'One tip for the day, or a review that is ready', quiet: 'nothing needs a word', time: 'morning' },
  { id: 'slip', label: 'Blocks you tend to skip', hint: 'Silent for the ones you already keep', quiet: 'you keep today’s blocks' },
  { id: 'nudge', label: 'Balance nudge', hint: 'Only while you can still fix the day', quiet: 'today is on plan' },
  { id: 'close', label: 'Close the day', hint: 'Only if the day is not closed yet', quiet: 'today is closed', time: 'evening' },
  { id: 'week', label: 'Week in one line', hint: 'Sunday at 7:00 pm', quiet: 'it needs three logged days' },
]

export function Notifications({ clock, openSettings }: { clock: Clock; openSettings: () => void }) {
  const { data, change } = useStore()
  const { user, cloud } = useSync()
  const r: Reminders = { ...DEFAULT_TIMES, ...data.settings.reminders }
  const save = (patch: Partial<Reminders>) => {
    const next = { ...r, ...patch }
    change((d) => void (d.settings.reminders = next))
    // Keeps each phone's time zone fresh too
    if (user && cloud) void cloud.updateReminderTimes(user, next).catch(() => {})
  }
  const on = KINDS.filter((k) => !r.mute?.includes(k.id))
  const previews = on.map((k) => ({ k, n: previewNote(data as NoteState, k.id, clock) }))
  const late = eveningAt(r.evening)
  const quiet = previews.filter((p) => !p.n)
  return (
    <section>
      <div className="head">
        <h2>Phone notifications</h2>
        <button type="button" className="btn quiet" onClick={openSettings}>Devices</button>
      </div>
      {KINDS.map((k) => (
        <div className="row" key={k.id}>
          <span>{k.label}<small>{k.hint}</small></span>
          {k.time && <input type="time" className="time" aria-label={k.time === 'morning' ? 'Morning time' : 'Evening time'} value={r[k.time]} onChange={(e) => e.target.value && save({ [k.time!]: e.target.value })} />}
          <Switch label={k.label} on={!r.mute?.includes(k.id)} onChange={(v) => save({ mute: v ? r.mute?.filter((x) => x !== k.id) : [...(r.mute ?? []), k.id] })} />
        </div>
      ))}
      {!r.mute?.includes('close') && late !== toMin(r.evening) && <p className="hint strong">Close the day comes at {clockLabel(hhmm(late))}, before the quiet hours.</p>}
      <p className="hint">At most four a day, none after 10 pm. Habit reminders you set always come.{previews.some((p) => p.n) && ' Today your phone could show:'}</p>
      {previews.map(({ k, n }) => n && (
        <div className="note" key={k.id}>
          <strong>{n.title}</strong>
          <p>{n.body}</p>
        </div>
      ))}
      {quiet.length > 0 && <p className="hint">Quiet today: {quiet.map(({ k }) => `${k.label} (${k.quiet})`).join(', ')}.</p>}
    </section>
  )
}
