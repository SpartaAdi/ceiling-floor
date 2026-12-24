import { useMemo, useState } from 'react'
import type { AppData, Block, Reason } from '../types'
import { feedbackQuestion, REASONS, reasonText } from '../../supabase/functions/_shared/coach.ts'
import { areaOf, blockLen, blocksOf, evaluate, habitState, rangesOn, startMin, type Clock } from '../../supabase/functions/_shared/rules.ts'
import { closeDay, closeMarks, MAX_EXTRA, type Touched } from '../lib/dayLogic'
import { balanceText, clockLabel, dayTitle, dur, longDate, RESULT_TEXT } from '../lib/format'
import { useSync } from '../sync/SyncProvider'
import { NOTE_MAX } from './Coach'
import { Cause } from './Room'
import { Sheet, Stepper } from './ui'

/** Time outside your areas gets its own row from this length on: work that runs over takes the evening with it */
const LONG = 90

/** The main way to log: everything starts as done, you change only the exceptions. */
export function CloseDay({ data, date, clock, onSave, onClose }: {
  data: AppData
  date: string
  clock: Clock
  onSave: (v: Touched) => void
  onClose: () => void
}) {
  const day = data.days[date]
  const blocks = useMemo(() => [...(blocksOf(data, date) as Block[])].sort((a, b) => startMin(a) - startMin(b)), [data, date])
  const habits = data.habits.filter((h) => habitState(data, h, date) !== 'rest' || day?.habits[h.id])
  const { settled } = useSync()
  const [touched, setTouched] = useState<Touched>({ minutes: {}, habits: {} })
  const { minutes, habits: ticked, why, note } = useMemo(() => closeMarks(data, date, clock, touched), [data, date, clock, touched])

  const e = useMemo(() => {
    const d = structuredClone(data)
    closeDay(d, date, { minutes, habits: ticked })
    return evaluate(d, date, clock)
  }, [data, date, clock, minutes, ticked])

  const ranges = rangesOn(data.settings, date)
  const isRest = (b: Block) => blockLen(b) < LONG && !ranges[areaOf(data.settings, b.category, date) ?? '']
  const nameOf = (b: Block) => (blocks.some((x) => x !== b && x.title === b.title) ? `${b.title}, ${clockLabel(b.start)}` : b.title)
  const rest = blocks.filter(isRest)
  const restOn = rest.every((b) => minutes[b.id] > 0)
  const set = (minutes: Record<string, number>) => setTouched((v) => ({ ...v, minutes: { ...v.minutes, ...minutes } }))
  const title = dayTitle(date, clock.date)

  return (
    <Sheet label="Close the day" wide onClose={onClose}>
      <div className="top" aria-live="polite">
        <p>{title === longDate(date) ? title : `${title}, ${longDate(date)}`}</p>
        <h2>{e.balance && e.result !== 'missed' ? `${RESULT_TEXT[e.result]}. ${balanceText(e.balance)}` : RESULT_TEXT[e.result]}</h2>
        <p>{e.balance ? <Cause data={data} balance={e.balance} /> : 'No time is marked as done'}</p>
      </div>
      <div className="scroll">
        {blocks.filter((b) => !isRest(b)).map((b) => {
          const m = minutes[b.id]
          const len = blockLen(b)
          return (
            <div key={b.id} className={`check ${m ? 'on' : 'off'}`}>
              <button type="button" className="text" aria-label={nameOf(b)} aria-pressed={m > 0} onClick={() => set({ [b.id]: m ? 0 : len })}>
                <i aria-hidden className="ring">{m ? '✓' : ''}</i>
                <span>
                  <b>{b.title}</b>
                  <small>{!m ? 'Missed' : m === len ? clockLabel(b.start) : `planned ${dur(len)}`}</small>
                </span>
              </button>
              {m > 0 && <Stepper label={[`Less ${nameOf(b)}`, `More ${nameOf(b)}`]} value={dur(m)} less={m <= 15} more={m >= len + MAX_EXTRA} onLess={() => set({ [b.id]: Math.max(15, m - 15) })} onMore={() => set({ [b.id]: Math.min(len + MAX_EXTRA, m + 15) })} />}
              {!m && (
                <select aria-label={`Why ${nameOf(b)}`} value={why?.[b.id] ?? ''} onChange={(x) => setTouched((v) => ({ ...v, why: { ...v.why, [b.id]: (x.target.value || undefined) as Reason | undefined } }))}>
                  <option value="">Why?</option>
                  {REASONS.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
                  {why?.[b.id] && !REASONS.some(([id]) => id === why[b.id]) && <option value={why[b.id]}>{reasonText(why[b.id]!)}</option>}
                </select>
              )}
            </div>
          )
        })}
        {rest.length > 0 && (
          <div className={`check ${restOn ? 'on' : 'off'}`}>
            <button type="button" className="text" aria-label="Everything else" aria-pressed={restOn} onClick={() => set(Object.fromEntries(rest.map((b) => [b.id, restOn ? 0 : blockLen(b)])))}>
              <i aria-hidden className="ring">{restOn ? '✓' : ''}</i>
              <span>
                <b>Everything else</b>
                <small>{rest.map((b) => b.title).join(', ')}</small>
              </span>
            </button>
          </div>
        )}
        {habits.length > 0 && (
          <div className="chips">
            {habits.map((h) => (
              <button key={h.id} type="button" aria-pressed={ticked.includes(h.id)} onClick={() => setTouched((v) => ({ ...v, habits: { ...v.habits, [h.id]: !ticked.includes(h.id) } }))}>{h.label}</button>
            ))}
          </div>
        )}
      </div>
      <div className="feedback">
        <label>
          <b>Your feedback</b>
          <small>{feedbackQuestion(data, date, minutes)}</small>
          <textarea rows={2} maxLength={NOTE_MAX} placeholder="Write it as it was. The next tip is built on it." value={note ?? ''} onChange={(x) => setTouched((v) => ({ ...v, note: x.target.value }))} />
        </label>
      </div>
      <div className="actions">
        <button type="button" className="btn" disabled={!settled} onClick={() => onSave(touched)}>{settled ? 'Save the day' : 'Getting the latest'}</button>
        <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
      </div>
    </Sheet>
  )
}
