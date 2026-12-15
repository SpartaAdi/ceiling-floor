import { useState, type ReactNode } from 'react'
import { DETAILS_MAX, detailLine } from '../lib/details'
import { Bell, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import type { Block, FacetId, Habit, TemplateKey } from '../types'
import { DOW_SHORT, essentialsOf, freqLabel } from '../lib/habits'
import { FACETS, FACET_BY_ID } from '../lib/facets'
import { useStore } from '../store/AppStore'
import { TEMPLATE_LABELS } from '../data/defaults'
import { categoryMeta } from '../lib/categories'
import { CategoryPicker } from '../components/CategoryPicker'
import { durationLabel, endMin, fmt12, overnight, toMin } from '../lib/time'
import { BottomSheet, Card, PageHeader, Time12, cx } from '../components/ui'
import { MealsEditor } from '../components/MealsEditor'
import { LifeAreasEditor } from '../components/LifeAreasEditor'
import { ROUTINE_TAB_KEY } from '../nav'

type RTab = TemplateKey | 'habits' | 'meals' | 'areas'
const TABS: { id: RTab; label: string }[] = [
  { id: 'weekday', label: 'Weekday' },
  { id: 'weekend', label: 'Weekend' },
  { id: 'meals', label: 'Meals' },
  { id: 'habits', label: 'Habits' },
  { id: 'areas', label: 'Life areas' },
]

const initialTab = (): RTab => {
  try {
    const t = sessionStorage.getItem(ROUTINE_TAB_KEY) as RTab | null
    sessionStorage.removeItem(ROUTINE_TAB_KEY)
    return t && TABS.some((x) => x.id === t) ? t : 'weekday'
  } catch {
    return 'weekday'
  }
}

const uid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

function useConfirm() {
  const [armed, setArmed] = useState<string | null>(null)
  const arm = (id: string, action: () => void) => {
    if (armed === id) {
      action()
      setArmed(null)
    } else {
      setArmed(id)
      window.setTimeout(() => setArmed((a) => (a === id ? null : a)), 2500)
    }
  }
  return { armed, arm }
}

export function RoutineScreen() {
  const [tab, setTab] = useState<RTab>(initialTab)
  return (
    <>
      <PageHeader title="Routine" sub="Your weekday and weekend • Past days keep what they had" />
      <div className="mx-auto max-w-4xl">
        <div className="mb-4 flex flex-wrap gap-1.5" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cx(
                'min-h-11 shrink-0 rounded-full px-3.5 text-[13px] font-semibold transition-colors',
                tab === t.id
                  ? 'bg-brand text-white dark:bg-accent dark:text-brand'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 dark:bg-night-card dark:text-slate-300 dark:ring-night-line',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'habits' ? <HabitsEditor /> : tab === 'meals' ? <MealsEditor /> : tab === 'areas' ? <LifeAreasEditor /> : <TemplateEditor tk={tab} />}
      </div>
    </>
  )
}

/* ---------- Templates ---------- */

/** Smart default: a new block starts where the last one ends (1 hour long). */
const emptyBlock = (blocks: Block[]): Block => {
  const last = [...blocks].sort((a, b) => endMin(a.start, a.end) - endMin(b.start, b.end)).pop()
  const lastEnd = last ? endMin(last.start, last.end) : 0
  const startMin = last && lastEnd < 23 * 60 ? lastEnd : 7 * 60
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
  return { id: uid('blk'), start: hhmm(startMin), end: hhmm(Math.min(startMin + 60, 23 * 60 + 59)), title: '', details: '', category: 'deep' }
}

function TemplateEditor({ tk }: { tk: TemplateKey }) {
  const { data, deleteBlock, resetTemplate, notify } = useStore()
  const [editing, setEditing] = useState<Block | null>(null)
  const { armed, arm } = useConfirm()
  const blocks = data.templates[tk]
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between px-1">
        <span className="text-xs text-slate-600 dark:text-slate-400">
          {TEMPLATE_LABELS[tk]} • {blocks.length} blocks
        </span>
        <button
          onClick={() =>
            arm('reset', () => {
              resetTemplate(tk)
              notify('Template reset')
            })
          }
          className={cx(
            'inline-flex min-h-11 items-center gap-1 px-1 text-xs font-semibold',
            armed === 'reset' ? 'text-miss-ink' : 'text-slate-600 dark:text-slate-400 hover:text-brand dark:hover:text-white',
          )}
        >
          <RotateCcw size={12} /> {armed === 'reset' ? 'Tap to confirm' : 'Reset'}
        </button>
      </div>
      <ul className="flex flex-col gap-2">
        {blocks.map((b) => (
          <li key={b.id}>
            <div className="flex min-h-16 items-center gap-3 rounded-2xl border border-slate-200/80 bg-white px-3 py-2 dark:border-night-line dark:bg-night-card">
              <div className="w-[76px] shrink-0 font-mono">
                <Time12 hhmm={b.start} className="block text-[13px] font-semibold text-brand dark:text-white" />
                <Time12 hhmm={b.end} end className="block text-xs text-slate-600 dark:text-slate-400" />
              </div>
              <span className="h-9 w-1 shrink-0 rounded-full" style={{ background: categoryMeta(b.category).color }} />
              <button onClick={() => setEditing(b)} className="min-w-0 flex-1 text-left">
                <div className="truncate text-[15px] font-semibold text-brand dark:text-white">{b.title}</div>
                <div className="truncate text-xs text-slate-600 dark:text-slate-400">
                  {[detailLine(b.details), durationLabel(b.start, b.end)].filter(Boolean).join(' • ')}
                </div>
              </button>
              <button
                onClick={() => setEditing(b)}
                aria-label={`Edit ${b.title}`}
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-slate-600 dark:text-slate-400 hover:bg-slate-100 hover:text-brand dark:hover:bg-night"
              >
                <Pencil size={16} />
              </button>
              <button
                onClick={() => arm(b.id, () => deleteBlock(tk, b.id))}
                aria-label={armed === b.id ? `Confirm delete ${b.title}` : `Delete ${b.title}`}
                className={cx(
                  'flex size-11 shrink-0 items-center justify-center rounded-full',
                  armed === b.id ? 'bg-miss-solid text-white' : 'text-slate-600 dark:text-slate-400 hover:bg-miss/10 hover:text-miss-ink',
                )}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </li>
        ))}
      </ul>
      <button
        onClick={() => setEditing(emptyBlock(blocks))}
        className="mt-1 flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 text-sm font-semibold text-slate-600 hover:border-brand hover:text-brand dark:border-night-line dark:text-slate-300 dark:hover:border-accent dark:hover:text-accent"
      >
        <Plus size={18} /> Add block
      </button>
      <BlockForm tk={tk} block={editing} onClose={() => setEditing(null)} />
    </div>
  )
}

const inputCls =
  'min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-brand outline-none focus:border-brand dark:border-night-line dark:bg-night-card dark:text-white dark:focus:border-accent'

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">{label}</span>
      {children}
    </label>
  )
}

function BlockForm({ tk, block, onClose }: { tk: TemplateKey; block: Block | null; onClose: () => void }) {
  return (
    <BottomSheet open={!!block} onClose={onClose} title={block?.title ? 'Edit block' : 'New block'} sub={TEMPLATE_LABELS[tk]}>
      {block && <BlockFormBody key={block.id} tk={tk} initial={block} onDone={onClose} />}
    </BottomSheet>
  )
}

function BlockFormBody({ tk, initial, onDone }: { tk: TemplateKey; initial: Block; onDone: () => void }) {
  const { upsertBlock, notify } = useStore()
  const [b, setB] = useState<Block>(initial)
  const set = <K extends keyof Block>(k: K, v: Block[K]) => setB((p) => ({ ...p, [k]: v }))
  // An end before the start means next morning (e.g. Sleep 10 PM → 6 AM), as long as it lands by noon
  const nextMorning = overnight(b.start, b.end) && b.end !== b.start && toMin(b.end) <= 12 * 60
  const timeOk = toMin(b.end, true) > toMin(b.start) || nextMorning
  const valid = b.title.trim().length > 0 && timeOk

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid) return
        upsertBlock(tk, { ...b, title: b.title.trim(), details: b.details.trim() })
        notify('Block saved')
        onDone()
      }}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start">
          <input type="time" required value={b.start} onChange={(e) => set('start', e.target.value)} className={inputCls} />
        </Field>
        <Field label="End">
          <input type="time" required value={b.end} onChange={(e) => set('end', e.target.value)} className={inputCls} />
        </Field>
      </div>
      {!timeOk && <p className="-mt-1 text-xs text-miss-ink">End must be after start • or the next morning, by noon</p>}
      {nextMorning && <p className="-mt-1 text-xs font-semibold text-floor-ink">Ends next morning • {durationLabel(b.start, b.end)}</p>}
      <Field label="Title • 2–4 words">
        <input
          value={b.title}
          maxLength={24}
          onChange={(e) => set('title', e.target.value)}
          placeholder="Deep Block"
          className={inputCls}
        />
      </Field>
      <Field label="What to do • one per line">
        <textarea
          value={b.details}
          maxLength={DETAILS_MAX}
          rows={3}
          onChange={(e) => set('details', e.target.value)}
          placeholder={'Focus on one task\nNo phone'}
          aria-label="Block details"
          className={`${inputCls} resize-none py-2.5 leading-snug`}
        />
      </Field>
      <CategoryPicker value={b.category} onChange={(c) => set('category', c)} />
      <button
        disabled={!valid}
        className="mt-2 min-h-12 rounded-2xl bg-brand text-sm font-bold text-white disabled:opacity-40 dark:bg-accent dark:text-brand"
      >
        Save block
      </button>
    </form>
  )
}

/* ---------- Habits ---------- */

function HabitsEditor() {
  const { data, deleteHabit, resetHabits, notify } = useStore()
  const [editing, setEditing] = useState<Habit | null>(null)
  const { armed, arm } = useConfirm()
  const groups = [{ title: 'Daily Essentials', sub: 'Today strip • Each counts on the days it’s meant for' }]
  return (
    <div className="flex flex-col gap-3">
      {groups.map((g) => (
        <Card key={g.title} className="p-3">
          <div className="mb-2 flex items-start justify-between">
            <div>
              <h2 className="text-[15px] font-semibold text-brand dark:text-white">{g.title}</h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">{g.sub}</p>
            </div>
            <button
              onClick={() => setEditing({ id: uid('hab'), label: '', kind: 'daily' })}
              aria-label={`Add ${g.title} habit`}
              className="-mr-1 -mt-1 flex size-11 items-center justify-center rounded-full text-brand hover:bg-slate-100 dark:text-accent dark:hover:bg-night"
            >
              <Plus size={20} />
            </button>
          </div>
          <ul className="flex flex-col">
            {essentialsOf(data).map((h) => (
                <li key={h.id} className="flex min-h-12 items-center gap-2 border-t border-slate-100 first:border-t-0 dark:border-night-line">
                  <button onClick={() => setEditing(h)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
                    <span className="truncate text-sm font-semibold text-brand dark:text-white">{h.label}</span>
                    {freqLabel(h) !== 'Every day' && (
                      <span className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-night dark:text-slate-400">{freqLabel(h)}</span>
                    )}
                    {h.facet && (
                      <span className="rounded-full px-1.5 py-0.5 text-[11px] font-semibold" style={{ background: `${FACET_BY_ID[h.facet].color}1A`, color: FACET_BY_ID[h.facet].color }}>
                        {FACET_BY_ID[h.facet].label}
                      </span>
                    )}
                    {!!h.times?.length && (
                      <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-accent/20 px-1.5 py-0.5 text-[11px] font-medium text-brand dark:text-accent">
                        <Bell size={10} aria-hidden /> {h.times.length > 1 ? `${h.times.length}× a day` : fmt12(h.times[0])}
                      </span>
                    )}
                  </button>
                  <button
                    onClick={() => arm(h.id, () => deleteHabit(h.id))}
                    aria-label={armed === h.id ? `Confirm delete ${h.label}` : `Delete ${h.label}`}
                    className={cx(
                      'flex size-11 items-center justify-center rounded-full',
                      armed === h.id ? 'bg-miss-solid text-white' : 'text-slate-600 dark:text-slate-400 hover:text-miss-ink',
                    )}
                  >
                    <Trash2 size={16} />
                  </button>
                </li>
              ))}
          </ul>
        </Card>
      ))}
      <button
        onClick={() =>
          arm('reset-habits', () => {
            resetHabits()
            notify('Habits reset')
          })
        }
        className={cx(
          'inline-flex min-h-11 items-center justify-center gap-1 text-xs font-semibold',
          armed === 'reset-habits' ? 'text-miss-ink' : 'text-slate-600 dark:text-slate-400',
        )}
      >
        <RotateCcw size={12} /> {armed === 'reset-habits' ? 'Tap to confirm' : 'Reset habits'}
      </button>
      <BottomSheet open={!!editing} onClose={() => setEditing(null)} title={editing?.label ? 'Edit habit' : 'New habit'}>
        {editing && <HabitForm key={editing.id} initial={editing} onDone={() => setEditing(null)} />}
      </BottomSheet>
    </div>
  )
}

type Mode = 'every' | 'days' | 'week'
const modeOf = (h: Habit): Mode => (h.perWeek ? 'week' : h.days?.length && h.days.length < 7 ? 'days' : 'every')

/** How often: every day, chosen weekdays, or a number of times a week. */
function FrequencyPicker({ h, onChange }: { h: Habit; onChange: (h: Habit) => void }) {
  const mode = modeOf(h)
  const chip = (on: boolean) =>
    cx(
      'min-h-11 rounded-xl border text-sm font-semibold',
      on ? 'border-brand bg-brand text-white dark:border-accent dark:bg-accent dark:text-brand' : 'border-slate-200 text-slate-600 dark:border-night-line dark:text-slate-300',
    )
  const set = (m: Mode) =>
    onChange({ ...h, days: m === 'days' ? (h.days?.length ? h.days : [0, 2, 4]) : undefined, perWeek: m === 'week' ? h.perWeek || 3 : undefined })
  return (
    <div className="flex flex-col gap-2">
      <span className="block text-xs font-semibold text-slate-600 dark:text-slate-400">How often</span>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="How often">
        {([['every', 'Every day'], ['days', 'Chosen days'], ['week', 'Times a week']] as const).map(([m, l]) => (
          <button type="button" key={m} role="radio" aria-checked={mode === m} onClick={() => set(m)} className={chip(mode === m)}>
            {l}
          </button>
        ))}
      </div>
      {mode === 'days' && (
        <div className="grid grid-cols-7 gap-1" role="group" aria-label="Days">
          {DOW_SHORT.map((d, i) => {
            const on = !!h.days?.includes(i)
            return (
              <button
                type="button"
                key={d}
                aria-pressed={on}
                aria-label={d}
                onClick={() => {
                  const days = on ? h.days!.filter((x) => x !== i) : [...(h.days ?? []), i].sort()
                  if (days.length) onChange({ ...h, days })
                }}
                className={cx(chip(on), 'px-0 text-xs')}
              >
                {d.slice(0, 2)}
              </button>
            )
          })}
        </div>
      )}
      {mode === 'week' && (
        <div className="flex items-center justify-between rounded-xl border border-slate-200 px-3 dark:border-night-line">
          <span className="text-sm text-brand dark:text-white">
            {h.perWeek}× a week • <span className="text-slate-600 dark:text-slate-400">any days</span>
          </span>
          <div className="flex">
            {[-1, 1].map((step) => (
              <button
                type="button"
                key={step}
                aria-label={step < 0 ? 'Fewer times' : 'More times'}
                disabled={step < 0 ? (h.perWeek ?? 1) <= 1 : (h.perWeek ?? 1) >= 6}
                onClick={() => onChange({ ...h, perWeek: Math.min(6, Math.max(1, (h.perWeek ?? 3) + step)) })}
                className="flex size-11 items-center justify-center text-lg font-semibold text-brand disabled:opacity-30 dark:text-accent"
              >
                {step < 0 ? '−' : '+'}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-slate-600 dark:text-slate-400">
        {mode === 'every'
          ? 'Counts every day.'
          : mode === 'days'
            ? 'Counts only on these days. Other days it rests.'
            : 'Counts on a day you do it. Becomes due once the days left are just enough. Never held against you while there’s time.'}
      </p>
    </div>
  )
}

const ORDINAL = ['1st', '2nd', '3rd', '4th', '5th', '6th']

/** Reminder times for a habit: as many as you need in a day (Meds 3×). */
function ReminderTimes({ times, onChange }: { times: string[]; onChange: (t: string[]) => void }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="block text-xs font-semibold text-slate-600 dark:text-slate-400">Reminders • phone and desktop</span>
      {times.map((t, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="w-10 shrink-0 text-xs font-medium text-slate-600 dark:text-slate-400">{ORDINAL[i]}</span>
          <input type="time" required aria-label={`${ORDINAL[i]} reminder`} value={t} onChange={(e) => onChange(times.map((x, k) => (k === i ? e.target.value : x)))} className={inputCls} />
          <button type="button" aria-label={`Remove ${ORDINAL[i]} reminder`} onClick={() => onChange(times.filter((_, k) => k !== i))} className="flex size-11 shrink-0 items-center justify-center rounded-full text-slate-600 hover:text-miss-ink dark:text-slate-400">
            <Trash2 size={16} />
          </button>
        </div>
      ))}
      {times.length < 6 && (
        <button
          type="button"
          onClick={() => onChange([...times, times.length ? nextTime(times[times.length - 1]) : '09:00'])}
          className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 text-sm font-medium text-brand dark:border-night-line dark:text-white"
        >
          <Plus size={15} /> {times.length ? 'Add another time' : 'Add a reminder'}
        </button>
      )}
      <p className="text-xs text-slate-600 dark:text-slate-400">{times.length ? 'Sent to every device with reminders on • Skipped on days it rests' : 'No reminders • Add a time to get one'}</p>
    </div>
  )
}
/** A sensible next time: 5 hours later, before 10 PM. */
const nextTime = (t: string) => {
  const m = Math.min(22 * 60, toMin(t) + 5 * 60)
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

function HabitForm({ initial, onDone }: { initial: Habit; onDone: () => void }) {
  const { upsertHabit, notify } = useStore()
  const [h, setH] = useState<Habit>(initial)
  const valid = h.label.trim().length > 0
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid) return
        const out: Habit = { ...h, label: h.label.trim(), kind: 'daily' }
        if (!out.facet) delete out.facet
        if (!out.perWeek) delete out.perWeek
        if (!out.days?.length || out.days.length === 7 || out.perWeek) delete out.days
        const times = [...new Set((out.times ?? []).filter(Boolean))].sort()
        if (times.length) out.times = times
        else delete out.times
        delete out.nudgeAfter
        delete out.evening
        upsertHabit(out)
        notify('Habit saved')
        onDone()
      }}
    >
      <Field label="Label • 1–2 words">
        <input value={h.label} maxLength={16} onChange={(e) => setH({ ...h, label: e.target.value })} placeholder="Water" className={inputCls} />
      </Field>
      <FrequencyPicker h={h} onChange={setH} />
      <ReminderTimes times={h.times ?? []} onChange={(times) => setH({ ...h, times })} />
      <div>
        <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400">Counts toward • Dashboard area</span>
        <div role="radiogroup" aria-label="Counts toward" className="flex flex-wrap gap-1.5">
          {[{ id: undefined, label: 'None', color: undefined as string | undefined }, ...FACETS].map((f) => {
            const on = h.facet === f.id
            return (
              <button
                type="button"
                role="radio"
                aria-checked={on}
                key={f.label}
                onClick={() => setH({ ...h, facet: f.id as FacetId | undefined })}
                className={cx(
                  'inline-flex h-11 items-center gap-1.5 rounded-full border-2 px-3.5 text-sm font-semibold transition-colors',
                  on ? 'text-brand dark:text-white' : 'border-slate-200 text-slate-600 hover:border-slate-400 dark:border-night-line dark:text-slate-300',
                  on && !f.color && 'border-brand bg-brand text-white dark:border-accent dark:bg-accent dark:text-brand',
                )}
                style={on && f.color ? { background: `${f.color}1F`, borderColor: f.color } : undefined}
              >
                {f.label}
              </button>
            )
          })}
        </div>
      </div>
      <button
        disabled={!valid}
        className="mt-2 min-h-12 rounded-2xl bg-brand text-sm font-bold text-white disabled:opacity-40 dark:bg-accent dark:text-brand"
      >
        Save habit
      </button>
    </form>
  )
}
