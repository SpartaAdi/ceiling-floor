import { useMemo, useState } from 'react'
import { ArrowRight, Clock, ListChecks, MoveHorizontal, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react'
import type { Block } from '../types'
import { useStore } from '../store/AppStore'
import { categoryMeta } from '../lib/categories'
import { durationLabel, endMin, fmt12, overnight, toMin } from '../lib/time'
import { fmtMins, replanDay, shiftOnly, type PlanChange } from '../lib/replan'
import { CategoryPicker } from './CategoryPicker'
import { DETAILS_MAX, detailItems } from '../lib/details'
import { BottomSheet, cx } from './ui'

const hhmm = (m: number) => `${String(Math.floor((((m % 1440) + 1440) % 1440) / 60)).padStart(2, '0')}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`
const label = 'mb-1.5 block text-xs font-bold text-slate-600 dark:text-slate-400'
const inputCls =
  'min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-brand outline-none placeholder:text-slate-500 focus:border-brand dark:border-night-line dark:bg-night-card dark:text-white dark:placeholder:text-slate-400 dark:focus:border-accent'
const chip = 'inline-flex min-h-11 items-center justify-center rounded-full border px-3 text-xs font-medium tabular-nums transition-colors'

const MOVES = [-60, -30, -15, 15, 30, 60]
const LENGTHS = [-30, -15, 15, 30, 60, 120]
const sign = (m: number) => `${m > 0 ? '+' : '−'}${fmtMins(m)}`

/**
 * Tap any block → adjust it for this day only: running late / early, ran
 * over / finished early, edit details, delete. When later blocks are
 * affected you get a suggested plan (move, shorten, skip) to apply or not.
 */
export function BlockSheet({
  date,
  block,
  blocks,
  onClose,
  onApplied,
}: {
  date: string
  block: Block
  blocks: Block[]
  onClose: () => void
  /** Called with the day's blocks before a change, so it can be undone */
  onApplied: (before: Block[], label: string) => void
}) {
  const { data, editDayBlock, setDayBlocks, removeDayBlock, notify } = useStore()
  const day = data.days[date]
  const [move, setMove] = useState(0)
  const [grow, setGrow] = useState(0)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Block>(block)
  const [armed, setArmed] = useState(false)
  const cat = categoryMeta(block.category)
  const todo = detailItems(block.details)

  const startM = toMin(block.start) + move
  const endM = endMin(block.start, block.end) + move + grow
  const valid = endM - startM >= 5
  const edited: Block = { ...block, start: hhmm(startM), end: hhmm(endM) }
  const changed = move !== 0 || grow !== 0
  const plan = useMemo(() => (changed && valid ? replanDay(data, date, day, blocks, edited) : null), [changed, valid, data, date, day, blocks, edited.start, edited.end]) // eslint-disable-line react-hooks/exhaustive-deps

  const apply = (next: Block[], msg: string) => {
    onApplied(blocks, msg)
    setDayBlocks(date, next)
    notify(msg)
    onClose()
  }

  const saveDetails = () => {
    const nextMorning = overnight(draft.start, draft.end) && draft.end !== draft.start && toMin(draft.end) <= 12 * 60
    if (!draft.title.trim() || !(toMin(draft.end, true) > toMin(draft.start) || nextMorning)) return
    onApplied(blocks, `${draft.title.trim()} updated`)
    editDayBlock(date, { ...draft, title: draft.title.trim(), details: draft.details.trim() })
    notify(`${draft.title.trim()} updated for this day`)
    onClose()
  }

  return (
    <BottomSheet open onClose={onClose} title={block.title} sub={`${fmt12(block.start)} – ${fmt12(block.end, true)} • ${cat.label} • Changes this day only`}>
      {!editing ? (
        <div className="flex flex-col gap-4">
          {todo.length > 0 ? (
            <section aria-label="In this block" className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-night-line dark:bg-night">
              <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-400">
                <ListChecks size={13} /> In this block
              </p>
              <ul className="flex flex-col gap-1">
                {todo.map((t, i) => (
                  <li key={i} className="flex gap-2 text-[15px] leading-snug text-ink dark:text-white">
                    <span aria-hidden className="mt-[7px] size-1.5 shrink-0 rounded-full" style={{ background: cat.color }} />
                    <span className="min-w-0 break-words">{t}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="flex min-h-11 items-center gap-1.5 self-start rounded-xl px-1 text-sm font-medium text-slate-600 hover:text-brand dark:text-slate-400 dark:hover:text-white"
            >
              <Plus size={15} /> Add what to do in this block
            </button>
          )}
          <div>
            <span className={label}>
              <Clock size={11} className="mr-1 inline" /> Move • running late or early
            </span>
            <div className="grid grid-cols-6 gap-1.5" role="group" aria-label="Move block">
              {MOVES.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-label={`${m > 0 ? 'Delay' : 'Bring forward'} ${fmtMins(m)}`}
                  onClick={() => setMove((v) => v + m)}
                  className={cx(chip, m > 0 ? 'border-floor/40 bg-floor/5 text-floor-ink' : 'border-ceiling/40 bg-ceiling/5 text-ceiling-ink')}
                >
                  {sign(m)}
                </button>
              ))}
            </div>
          </div>
          <div>
            <span className={label}>
              <MoveHorizontal size={11} className="mr-1 inline" /> Length • ran over or finished early
            </span>
            <div className="grid grid-cols-6 gap-1.5" role="group" aria-label="Change length">
              {LENGTHS.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-label={`${m > 0 ? 'Extend' : 'Shorten'} ${fmtMins(m)}`}
                  onClick={() => setGrow((v) => v + m)}
                  className={cx(chip, 'border-slate-200 text-slate-600 hover:border-slate-400 dark:border-night-line dark:text-slate-300')}
                >
                  {sign(m)}
                </button>
              ))}
            </div>
          </div>

          {changed && (
            <section aria-label="Suggested plan" className="rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-night-line dark:bg-night">
              <div className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="font-semibold text-slate-600 line-through decoration-slate-400 dark:text-slate-400">
                  {fmt12(block.start)} – {fmt12(block.end, true)}
                </span>
                <ArrowRight size={14} className="text-slate-500" />
                <span className="font-bold text-brand dark:text-white">{valid ? `${fmt12(edited.start)} – ${fmt12(edited.end, true)}` : 'Too short'}</span>
                {valid && <span className="text-xs text-slate-600 dark:text-slate-400">• {durationLabel(edited.start, edited.end)}</span>}
                <button type="button" onClick={() => (setMove(0), setGrow(0))} className="ml-auto min-h-11 rounded-lg px-3 text-sm font-medium text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-night-card">
                  Reset
                </button>
              </div>
              {plan && plan.changes.length > 0 ? (
                <>
                  <p className="mb-1.5 flex items-center gap-1 text-xs font-bold text-brand dark:text-accent">
                    <Sparkles size={12} /> Suggested for the rest of the day
                  </p>
                  <ul className="flex flex-col gap-1.5" aria-label="Changes">
                    {plan.changes.map((c) => (
                      <ChangeRow key={c.id} c={c} />
                    ))}
                  </ul>
                  {plan.late > 0 && <p className="mt-2 text-xs font-semibold text-floor-ink">Day still runs {fmtMins(plan.late)} past {fmt12(plan.dayEnd)}</p>}
                  <div className="mt-3 flex flex-col gap-2">
                    <button type="button" onClick={() => apply(plan.blocks, 'Day re-planned')} className="h-12 rounded-2xl bg-brand text-sm font-bold text-white hover:bg-brand-2 dark:bg-accent dark:text-brand">
                      Apply suggested plan
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => apply(shiftOnly(blocks, edited, day), 'Later blocks shifted')} className="min-h-11 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-brand dark:border-night-line dark:bg-night-card dark:text-white">
                        Shift everything after
                      </button>
                      <button type="button" onClick={() => apply(blocks.map((b) => (b.id === block.id ? edited : b)), `${block.title} moved`)} className="min-h-11 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-brand dark:border-night-line dark:bg-night-card dark:text-white">
                        Only this block
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{valid ? 'Nothing else needs to change' : 'A block needs at least 5 minutes'}</p>
                  <button
                    type="button"
                    disabled={!valid}
                    onClick={() => apply(blocks.map((b) => (b.id === block.id ? edited : b)), `${block.title} updated`)}
                    className="mt-3 h-12 w-full rounded-2xl bg-brand text-sm font-bold text-white disabled:opacity-40 dark:bg-accent dark:text-brand"
                  >
                    Save
                  </button>
                </>
              )}
            </section>
          )}

          <div className="flex gap-2">
            <button type="button" onClick={() => setEditing(true)} className="flex h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl border-2 border-slate-200 text-sm font-semibold text-brand dark:border-night-line dark:text-white">
              <Pencil size={15} /> Edit details
            </button>
            <button
              type="button"
              aria-label={armed ? `Confirm delete ${block.title}` : `Delete ${block.title}`}
              onClick={() => {
                if (!armed) return setArmed(true)
                onApplied(blocks, `${block.title} deleted`)
                removeDayBlock(date, block.id)
                notify(`${block.title} deleted for this day`)
                onClose()
              }}
              className={cx('flex h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl text-sm font-semibold', armed ? 'bg-miss-solid text-white' : 'border-2 border-slate-200 text-miss-ink dark:border-night-line')}
            >
              <Trash2 size={15} /> {armed ? 'Tap to delete' : 'Delete block'}
            </button>
          </div>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            saveDetails()
          }}
        >
          <label className="block">
            <span className={label}>Title</span>
            <input value={draft.title} maxLength={24} onChange={(e) => setDraft({ ...draft, title: e.target.value })} aria-label="Block title" className={inputCls} />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={label}>Start</span>
              <input type="time" value={draft.start} onChange={(e) => setDraft({ ...draft, start: e.target.value })} aria-label="Start" className={inputCls} />
            </label>
            <label className="block">
              <span className={label}>End</span>
              <input type="time" value={draft.end} onChange={(e) => setDraft({ ...draft, end: e.target.value })} aria-label="End" className={inputCls} />
            </label>
          </div>
          <label className="block">
            <span className={label}>What to do • one per line</span>
            <textarea
              value={draft.details}
              maxLength={DETAILS_MAX}
              rows={3}
              onChange={(e) => setDraft({ ...draft, details: e.target.value })}
              placeholder={'Outline the report\nDraft the intro'}
              aria-label="Block details"
              className={cx(inputCls, 'resize-none py-2.5 leading-snug')}
            />
          </label>
          <CategoryPicker value={draft.category} onChange={(c) => setDraft({ ...draft, category: c })} />
          <div className="flex gap-2">
            <button type="button" onClick={() => setEditing(false)} className="h-12 flex-1 rounded-2xl border-2 border-slate-200 text-sm font-semibold text-slate-600 dark:border-night-line dark:text-slate-300">
              Back
            </button>
            <button className="h-12 flex-[2] rounded-2xl bg-brand text-sm font-bold text-white dark:bg-accent dark:text-brand">Save for this day</button>
          </div>
        </form>
      )}
    </BottomSheet>
  )
}

function ChangeRow({ c }: { c: PlanChange }) {
  return (
    <li className="flex items-start gap-2 rounded-xl bg-white px-2.5 py-2 text-sm dark:bg-night-card">
      <span
        className={cx(
          'mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold',
          c.kind === 'skip' ? 'bg-miss/10 text-miss-ink' : c.kind === 'trim' ? 'bg-floor/15 text-floor-ink' : 'bg-slate-100 text-slate-600 dark:bg-night dark:text-slate-300',
        )}
      >
        {c.kind === 'skip' ? 'Skip' : c.kind === 'trim' ? 'Shorter' : 'Move'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-brand dark:text-white">{c.title}</span>
        <span className="block text-xs tabular-nums text-slate-600 dark:text-slate-300">
          {c.to ? `${fmt12(c.to.start)} – ${fmt12(c.to.end)} • ${durationLabel(c.to.start, c.to.end)}` : `${fmt12(c.from.start)} – ${fmt12(c.from.end)} • not today`}
        </span>
        <span className="block text-xs text-slate-600 dark:text-slate-400">{c.reason}</span>
      </span>
    </li>
  )
}
