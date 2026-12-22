import { useMemo, useState } from 'react'
import type { AppData, Block } from '../types'
import { areaOf, blockLen, blocksOf, evaluate, habitState, rangesOn, startMin, type Clock } from '../../supabase/functions/_shared/rules.ts'
import { closeDay, MAX_EXTRA } from '../lib/dayLogic'
import { balanceText, clockLabel, dayTitle, dur, longDate, RESULT_TEXT } from '../lib/format'
import { Cause } from './Room'
import { Sheet, Stepper } from './ui'

/** The main way to log: everything starts as done, you change only the exceptions. */
export function CloseDay({ data, date, clock, onSave, onClose }: {
  data: AppData
  date: string
  clock: Clock
  onSave: (v: { minutes: Record<string, number>; habits: string[] }) => void
  onClose: () => void
}) {
  const day = data.days[date]
  const blocks = useMemo(() => [...(blocksOf(data, date) as Block[])].sort((a, b) => startMin(a) - startMin(b)), [data, date])
  const habits = data.habits.filter((h) => habitState(data, h, date) !== 'rest' || day?.habits[h.id])
  // What was already marked keeps its value
  const [minutes, setMinutes] = useState<Record<string, number>>(() =>
    Object.fromEntries(blocks.map((b) => [b.id, day?.statuses[b.id] === 'missed' ? 0 : (day?.minutes?.[b.id] ?? blockLen(b))])),
  )
  const [ticked, setTicked] = useState<string[]>(() => habits.filter((h) => (day?.confirmed ? day.habits[h.id] : day?.habits[h.id] || habitState(data, h, date) === 'due')).map((h) => h.id))

  const e = useMemo(() => {
    const d = structuredClone(data)
    closeDay(d, date, { minutes, habits: ticked })
    return evaluate(d, date, clock)
  }, [data, date, clock, minutes, ticked])

  const ranges = rangesOn(data.settings, date)
  const isRest = (b: Block) => !ranges[areaOf(data.settings, b.category, date) ?? '']
  const rest = blocks.filter(isRest)
  const restOn = rest.every((b) => minutes[b.id] > 0)
  const set = (id: string, m: number) => setMinutes((v) => ({ ...v, [id]: m }))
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
              <button type="button" className="text" aria-label={b.title} aria-pressed={m > 0} onClick={() => set(b.id, m ? 0 : len)}>
                <i aria-hidden className="ring">{m ? '✓' : ''}</i>
                <span>
                  <b>{b.title}</b>
                  <small>{!m ? 'Missed' : m === len ? clockLabel(b.start) : `planned ${dur(len)}`}</small>
                </span>
              </button>
              {m > 0 && <Stepper label={[`Less ${b.title}`, `More ${b.title}`]} value={dur(m)} less={m <= 15} more={m >= len + MAX_EXTRA} onLess={() => set(b.id, Math.max(15, m - 15))} onMore={() => set(b.id, Math.min(len + MAX_EXTRA, m + 15))} />}
            </div>
          )
        })}
        {rest.length > 0 && (
          <div className={`check ${restOn ? 'on' : 'off'}`}>
            <button type="button" className="text" aria-label="Everything else" aria-pressed={restOn} onClick={() => setMinutes((v) => ({ ...v, ...Object.fromEntries(rest.map((b) => [b.id, restOn ? 0 : blockLen(b)])) }))}>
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
              <button key={h.id} type="button" aria-pressed={ticked.includes(h.id)} onClick={() => setTicked((v) => (v.includes(h.id) ? v.filter((x) => x !== h.id) : [...v, h.id]))}>{h.label}</button>
            ))}
          </div>
        )}
      </div>
      <div className="actions">
        <button type="button" className="btn" onClick={() => onSave({ minutes, habits: ticked })}>Save the day</button>
        <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
      </div>
    </Sheet>
  )
}
