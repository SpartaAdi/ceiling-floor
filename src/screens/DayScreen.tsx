import { useState } from 'react'
import type { Block, DayResult } from '../types'
import { addDays, blocksOf, endMin, evaluate, habitState, PRODUCTIVE_AT, startMin, suggestMove, type Clock } from '../../supabase/functions/_shared/rules.ts'
import { areaLabel } from '../lib/areas'
import { addDayBlock, applyMove, copyBlocks, editDayBlock, newId, hhmm, removeDayBlock, resetDayToRoutine, setDayOff, setDayResult, setMinutes, toggleHabit } from '../lib/dayLogic'
import { dayTitle, dur, headline, RESULT_TEXT } from '../lib/format'
import { habitStreak } from '../lib/habits'
import { useStore } from '../store/AppStore'
import { BlockDialog } from '../components/BlockDialog'
import { BlockRow } from '../components/BlockRow'
import { CopyDay } from '../components/CopyDay'
import { Cause, Room } from '../components/Room'
import { Menu, Sheet } from '../components/ui'

export type DayDialog = { kind: 'block'; id?: string } | { kind: 'copy' } | { kind: 'verdict' } | null

export function DayScreen({ date, clock, dialog, setDialog, onCloseDay }: { date: string; clock: Clock; dialog: DayDialog; setDialog: (d: DayDialog) => void; onCloseDay: (date: string) => void }) {
  const { data, change } = useStore()
  const [showAll, setShowAll] = useState(false)
  // Decided when the day opens, so a row never vanishes under your finger
  const [folded] = useState(() => (blocksOf(data, date) as Block[]).filter((b) => endMin(b) <= clock.minutes && data.days[date]?.statuses[b.id]).map((b) => b.id))
  const e = evaluate(data, date, clock)
  const day = data.days[date]
  const { title, small } = headline(e)
  const isToday = e.phase === 'today'
  const markable = e.phase !== 'future' && !e.off
  const live = isToday && !e.closed

  const blocks = [...(blocksOf(data, date) as Block[])].sort((a, b) => startMin(a) - startMin(b))
  const earlier = live && !showAll ? blocks.filter((b) => folded.includes(b.id) && day?.statuses[b.id]) : []
  const shown = blocks.filter((b) => !earlier.includes(b))
  const move = e.off ? null : suggestMove(data, date, clock)
  const habits = data.habits.map((h) => ({ h, state: habitState(data, h, date), on: !!day?.habits[h.id] })).filter((x) => x.state !== 'rest' || x.on)
  const due = habits.filter((x) => x.state === 'due')

  const yesterday = addDays(clock.date, -1)
  const y = evaluate(data, yesterday, clock)
  const forgotten = isToday && !y.closed && !y.off && y.result !== 'none' && blocksOf(data, yesterday).length > 0

  const setMark = (b: Block) => (minutes: number | null | undefined, swiped?: boolean) =>
    change((d) => setMinutes(d, date, b.id, minutes), swiped ? `${b.title} ${minutes === null ? 'missed' : 'done'}` : undefined)
  const markOf = (b: Block) => ({ status: day?.statuses[b.id], minutes: day?.minutes?.[b.id] })

  const editing = dialog?.kind === 'block' ? blocks.find((b) => b.id === dialog.id) : undefined
  /** A new block starts after the current hour, or right after the last block on another day. */
  const blank = (): Block => {
    const from = isToday ? Math.min(Math.ceil(clock.minutes / 15) * 15, 1380) : Math.min(blocks.length ? endMin(blocks[blocks.length - 1]) : 540, 1380)
    return { id: newId(), start: hhmm(from), end: hhmm(Math.min(from + 60, 1440)), title: '', details: '', category: 'other' }
  }
  const scoreText = e.changed
    ? `${RESULT_TEXT[e.result]}, your call`
    : e.result === 'open'
      ? `${e.score} of 100, productive at ${PRODUCTIVE_AT}`
      : `${RESULT_TEXT[e.result]}, ${e.score} of 100`

  return (
    <div className="two">
      <div className="left">
        <Room
          data={data}
          title={title}
          small={small}
          {...(e.balance && e.result !== 'missed' ? { ranges: e.ranges, use: e.use, done: e.phase === 'future' ? e.use : e.done } : {})}
          footer={
            e.off ? (
              <>
                <p>It doesn’t count for or against you</p>
                <button type="button" className="btn" onClick={() => change((d) => setDayOff(d, date, false))}>Count this day</button>
              </>
            ) : move ? (
              <>
                <p>Move {dur(move.minutes)} from {move.from.title} to {areaLabel(data, move.to)}?</p>
                <button type="button" className="btn" onClick={() => change((d) => applyMove(d, date, move), `Moved ${dur(move.minutes)}`)}>Rebalance</button>
              </>
            ) : null
          }
        >
          {!e.off && (
            <>
              {e.result === 'missed' ? <p>Nothing was marked as done</p> : e.balance ? <p><Cause data={data} balance={e.balance} /></p> : !blocks.length && <p>Copy an earlier day, or add your first block</p>}
              {e.phase === 'future' ? e.balance && <p>This is the plan</p> : e.result !== 'none' && (
                <button type="button" className="verdict" onClick={() => setDialog({ kind: 'verdict' })}>{scoreText}</button>
              )}
            </>
          )}
        </Room>
        {markable && habits.length > 0 && (
          <section className="habits">
            <div className="head">
              <h2>Habits</h2>
              <span>{due.filter((x) => x.on).length} of {due.length}</span>
            </div>
            <div className="chips">
              {habits.map(({ h, on }) => {
                const run = habitStreak(data, h, date)
                return (
                  <button key={h.id} type="button" aria-pressed={on} onClick={() => change((d) => toggleHabit(d, date, h.id))}>
                    {h.label}
                    {run.n > 1 && <small title={`${run.n} ${run.unit}s in a row`}>{run.n}</small>}
                  </button>
                )
              })}
            </div>
          </section>
        )}
      </div>

      <section className="timeline">
        {forgotten && (
          <div className="late">
            <span>Yesterday is still open</span>
            <button type="button" className="btn quiet" onClick={() => onCloseDay(yesterday)}>Close yesterday</button>
          </div>
        )}
        <div className="head">
          <h2>{dayTitle(date, clock.date)}</h2>
          <div className="tools">
            {e.phase !== 'past' && !e.closed && <button type="button" className="btn quiet" onClick={() => setDialog({ kind: 'copy' })}>Copy a day</button>}
            <button type="button" className="btn quiet" onClick={() => setDialog({ kind: 'block' })}>Add a block</button>
            <Menu
              items={[
                ...(day?.blocks.length || day?.custom ? [['Back to routine', () => change((d) => resetDayToRoutine(d, date), 'Back to your routine')] as [string, () => void]] : []),
                e.off ? ['Count this day', () => change((d) => setDayOff(d, date, false))] : ['Day off', () => change((d) => setDayOff(d, date, true), 'Marked as a day off')],
              ]}
            />
          </div>
        </div>
        {earlier.length > 0 && <button type="button" className="fold" onClick={() => setShowAll(true)}>{earlier.length} earlier {earlier.length === 1 ? 'block' : 'blocks'} marked. Show</button>}
        <ul>
          {shown.map((b) => (
            <BlockRow
              key={b.id}
              data={data}
              block={b}
              onOpen={() => setDialog({ kind: 'block', id: b.id })}
              mark={markable ? { ...markOf(b), set: setMark(b) } : undefined}
              now={live && startMin(b) <= clock.minutes && endMin(b) > clock.minutes ? clock.minutes : undefined}
            />
          ))}
        </ul>
        {markable && blocks.length > 0 &&
          (e.closed ? (
            <p className="hint">Day closed <button type="button" className="link" onClick={() => onCloseDay(date)}>Change it</button></p>
          ) : (
            <>
              <button type="button" className="btn big" onClick={() => onCloseDay(date)}>Close the day</button>
              <p className="hint">{e.open.length > 0 && `${e.open.length} not ticked yet. `}Everything starts as done. Change only what was different.</p>
            </>
          ))}
      </section>

      {dialog?.kind === 'block' && (editing || !dialog.id) && (
        <BlockDialog
          key={dialog.id ?? 'new'}
          data={data}
          block={editing ?? blank()}
          isNew={!editing}
          mark={markable ? (editing ? markOf(editing) : {}) : undefined}
          onClose={() => setDialog(null)}
          onDelete={() => {
            change((d) => removeDayBlock(d, date, editing!.id), `${editing!.title} deleted`)
            setDialog(null)
          }}
          onSave={(b, minutes) => {
            change((d) => {
              if (!editing) return addDayBlock(d, date, b)
              if (JSON.stringify(b) !== JSON.stringify(editing)) editDayBlock(d, date, b)
              if (markable) setMinutes(d, date, b.id, minutes)
            }, `${b.title} saved`)
            setDialog(null)
          }}
        />
      )}
      {dialog?.kind === 'copy' && (
        <CopyDay
          data={data}
          date={date}
          clock={clock}
          onClose={() => setDialog(null)}
          onUse={(from, ids) => {
            // Counted on a draft first, so the message can say how many arrived
            const n = copyBlocks(structuredClone(data), from, date, ids)
            change((d) => copyBlocks(d, from, date, ids), `${n} ${n === 1 ? 'block' : 'blocks'} copied`)
            setDialog(null)
          }}
        />
      )}
      {dialog?.kind === 'verdict' && (
        <Sheet label="Change the verdict" onClose={() => setDialog(null)}>
          <h2>How was this day?</h2>
          <div className="pick">
            {([['Productive', 'productive'], ['Not productive', 'unproductive'], ['Missed', 'missed'], ['Decide from what I did', undefined]] as [string, DayResult | undefined][]).map(([text, v]) => (
              <button
                key={text}
                type="button"
                className="btn quiet"
                aria-pressed={day?.result === v}
                onClick={() => {
                  change((d) => setDayResult(d, date, v))
                  setDialog(null)
                }}
              >
                {text}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  )
}

/** The block going on right now, for the space bar. */
export const currentBlock = (blocks: Block[], clock: Clock) => blocks.find((b) => startMin(b) <= clock.minutes && endMin(b) > clock.minutes)
