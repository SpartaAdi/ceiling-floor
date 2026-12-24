import { Fragment, useEffect, useRef, useState } from 'react'
import type { AppData, Block, DayResult } from '../types'
import { coachOn, reviewOf } from '../../supabase/functions/_shared/coach.ts'
import { addDays, blocksOf, endMin, evaluate, habitState, PRODUCTIVE_AT, routineOf, startMin, suggestMove, type Clock } from '../../supabase/functions/_shared/rules.ts'
import { areaLabel } from '../lib/areas'
import { addDayBlock, applyMove, copyBlocks, editDayBlock, hhmm, newId, removeDayBlock, resetDayToRoutine, setDayOff, setDayResult, setMinutes, switchRoutine, tickEarlier, toggleHabit } from '../lib/dayLogic'
import { dayTitle, dur, headline, RESULT_TEXT, spanLabel } from '../lib/format'
import { habitStreak } from '../lib/habits'
import { firstClash, freeSlot, gaps, nowCard } from '../lib/now'
import type { Span } from '../lib/slide'
import { linkTo } from '../lib/view'
import { useMouse } from '../hooks/useMouse'
import { useStore } from '../store/AppStore'
import { BlockDialog } from '../components/BlockDialog'
import { BlockRow } from '../components/BlockRow'
import { ClashBar } from '../components/ClashBar'
import { Feedback, LastNight, Tip } from '../components/Coach'
import { CopyDay } from '../components/CopyDay'
import { DayLine, type Moved } from '../components/DayLine'
import { NowCard } from '../components/NowCard'
import { Cause, Follow, type Held, holdRoom, Room } from '../components/Room'
import { Menu, Sheet } from '../components/ui'

export type DayDialog = { kind: 'block'; id?: string; at?: Span } | { kind: 'copy' } | { kind: 'verdict' } | null

/** `onNews`: you added last night, or wrote feedback (`told`) */
export interface CoachLink { canAsk: boolean; reading: boolean; onNews: (date: string, told: boolean) => void }

export function DayScreen({ date, clock, dialog, setDialog, onCloseDay, coach }: { date: string; clock: Clock; dialog: DayDialog; setDialog: (d: DayDialog) => void; onCloseDay: (date: string) => void; coach: CoachLink }) {
  const { data, change, notify } = useStore()
  const asLine = useMouse()
  // A block being slid on the timeline: counted already, saved when you let go
  const [sliding, setSliding] = useState<(Moved & Held) | null>(null)
  const room = useRef<HTMLElement>(null)
  const [showAll, setShowAll] = useState(false)
  const [askSleep, setAskSleep] = useState(false)
  const over = () => (date === clock.date ? (blocksOf(data, date) as Block[]) : []).filter((b) => endMin(b) <= clock.minutes).map((b) => b.id)
  // Decided when the day opens or you come back to it, so a row never vanishes under your finger
  const [folded, setFolded] = useState(over)
  const foldButton = useRef<HTMLButtonElement>(null)
  const refold = useRef(() => {})
  refold.current = () => {
    setFolded(over())
    setShowAll(false)
  }
  useEffect(() => {
    const on = () => document.visibilityState === 'visible' && refold.current()
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])
  const day = data.days[date]
  /** The data as it would be */
  const tryOut = (fn: (d: AppData) => void) => {
    const d = { ...data, days: { ...data.days } }
    if (day) d.days[date] = structuredClone(day)
    fn(d)
    return d
  }
  /** Only its times: the rest may have changed on another device meanwhile */
  const slideBlock = (d: AppData, { id, start, end }: Moved) => {
    const b = (blocksOf(d, date) as Block[]).find((x) => x.id === id)
    if (b) editDayBlock(d, date, { ...b, start, end })
  }
  const seen = sliding ? tryOut((d) => slideBlock(d, sliding)) : data
  const e = evaluate(seen, date, clock)
  const { title, small } = headline(e)
  const isToday = e.phase === 'today'
  const markable = e.phase !== 'future' && !e.off
  const live = isToday && !e.closed

  const byStart = (d: AppData) => [...(blocksOf(d, date) as Block[])].sort((a, b) => startMin(a) - startMin(b))
  const blocks = byStart(data)
  const earlier = live ? blocks.filter((b) => folded.includes(b.id) && endMin(b) <= clock.minutes) : []
  const unticked = earlier.filter((b) => !day?.statuses[b.id]).length
  const shown = showAll ? blocks : blocks.filter((b) => !earlier.includes(b))
  // The panel keeps its shape while you slide: in a narrow window it sits above the timeline
  const still = sliding ? evaluate(data, date, clock) : e
  const move = still.off || still.balance?.ok ? null : suggestMove(data, date, clock)
  const card = isToday ? nowCard(data, clock) : null
  const other = routineOf(day, date) === 'weekday' ? 'weekend' : 'weekday'
  const canSwitch = e.phase !== 'past' && !e.closed && data.templates[other].length > 0
  const habits = data.habits.map((h) => ({ h, state: habitState(data, h, date), on: !!day?.habits[h.id] })).filter((x) => x.state !== 'rest' || x.on)
  const due = habits.filter((x) => x.state === 'due')
  const anyDay = habits.filter((x) => x.state !== 'due')
  const chip = ({ h, on }: (typeof habits)[number]) => {
    const run = habitStreak(data, h, date)
    return (
      <button key={h.id} type="button" aria-pressed={on} onClick={() => change((d) => toggleHabit(d, date, h.id))}>
        {h.label}
        {run.n > 1 && <small title={`${run.n} ${run.unit}s in a row`}>{run.n}</small>}
      </button>
    )
  }

  const yesterday = addDays(clock.date, -1)
  const y = evaluate(data, yesterday, clock)
  const forgotten = isToday && !y.closed && !y.off && y.result !== 'none' && blocksOf(data, yesterday).length > 0

  const coached = coachOn(data)
  // Asked from four in the morning to three in the afternoon; after that the menu still takes it
  const wantsSleep = isToday && (askSleep || (!day?.sleep && live && !e.off && clock.minutes >= 240 && clock.minutes < 900 && coached))

  const setMark = (b: Block) => (minutes: number | null | undefined, swiped?: boolean) =>
    change((d) => setMinutes(d, date, b.id, minutes), swiped ? `${b.title} ${minutes === null ? 'missed' : 'done'}` : undefined)
  const markOf = (b: Block) => ({ status: day?.statuses[b.id], minutes: day?.minutes?.[b.id] })

  const saveBlock = (d: AppData, b: Block, minutes: number | null | undefined, moved: Block[]) => {
    if (!editing) addDayBlock(d, date, b)
    else if (JSON.stringify(b) !== JSON.stringify(editing)) editDayBlock(d, date, b)
    for (const m of moved) editDayBlock(d, date, m)
    if (editing && markable) setMinutes(d, date, b.id, minutes)
  }
  const quarter = isToday ? Math.ceil(clock.minutes / 15) * 15 : undefined
  const free = e.phase === 'past' || e.off ? [] : gaps(byStart(seen), quarter)
  const fixed = Object.keys(day?.statuses ?? {})
  const clash = asLine && !e.off && e.phase !== 'past' ? firstClash(blocks, fixed, isToday ? clock.minutes : 0) : null
  const locked = (b: Block) => notify(e.off ? `Count this day to move ${b.title}` : `${day?.statuses[b.id] === 'missed' ? 'Unmark' : 'Untick'} ${b.title} to move it`)
  const add = (at: Span) => setDialog({ kind: 'block', at })
  const editing = dialog?.kind === 'block' ? blocks.find((b) => b.id === dialog.id) : undefined
  /** A new block starts in the first free time, from now on or from the first block of another day. */
  const blank = (): Block => ({ id: newId(), ...(dialog?.kind === 'block' && dialog.at ? { start: hhmm(dialog.at.start), end: hhmm(dialog.at.end) } : freeSlot(blocks, quarter ?? (blocks.length ? startMin(blocks[0]) : 540))), title: '', details: '', category: 'other' })
  const scoreText = e.changed
    ? `${RESULT_TEXT[e.result]}, your call`
    : e.result === 'open'
      ? e.score ? `${e.score} of ${PRODUCTIVE_AT} to a productive day` : 'Nothing ticked yet'
      : `${RESULT_TEXT[e.result]}, ${e.score} of 100`

  return (
    <div className="two day">
      {sliding?.away && <Follow data={data} title={title} balance={e.balance} />}
      {e.phase !== 'future' && (
        <div className="first">
          {forgotten && (
            <div className="late">
              <span>Yesterday is still open</span>
              <button type="button" className="btn quiet" onClick={() => onCloseDay(yesterday)}>Close yesterday</button>
            </div>
          )}
          {card && <NowCard card={card} clock={clock} onCloseDay={() => onCloseDay(date)} />}
          {wantsSleep && <LastNight clock={clock} onDone={() => {
            setAskSleep(false)
            coach.onNews(date, false)
          }} />}
          {live && <Tip data={data} date={date} reading={coach.reading} />}
          <Feedback
            key={String(e.closed)}
            date={date}
            open={live && !e.off}
            toCoach={coach.canAsk && data.settings.coach?.tips !== false && !e.off && date >= yesterday}
            onSend={() => {
              coach.onNews(date, true)
              notify(isToday && e.closed ? 'Sent. Tomorrow’s tip is built on it' : 'Sent. A new tip takes up to a minute')
            }}
          />
          {live && reviewOf(data, clock).state === 'due' && (
            <div className="late">
              <span>Your routine review is ready</span>
              <a className="btn quiet" href={linkTo('plan', date, clock.date)} aria-label="See your routine review">See it</a>
            </div>
          )}
        </div>
      )}
      <div className="left">
        <Room
          ref={room}
          height={sliding?.panel}
          data={data}
          title={title}
          small={small}
          {...(e.balance && e.result !== 'missed' ? { ranges: e.ranges, use: e.use, done: e.phase === 'future' ? {} : e.done } : {})}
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
              {e.result === 'missed' ? <p>Nothing was marked as done</p> : e.balance ? <p><Cause data={data} balance={e.balance} /></p> : !blocks.length && <p>Fill it in one tap, or leave it free</p>}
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
            <div className="chips" role="group" aria-label={isToday ? 'Today’s habits' : 'Habits'}>{due.map(chip)}</div>
            {anyDay.length > 0 && (
              <>
                <h3>Any day this week</h3>
                <div className="chips" role="group" aria-label="Any day this week">{anyDay.map(chip)}</div>
              </>
            )}
          </section>
        )}
      </div>

      <section className="timeline">
        <div className="head">
          <h2>{dayTitle(date, clock.date)}</h2>
          <div className="tools">
            {e.phase !== 'past' && !e.closed && <button type="button" className="btn quiet" onClick={() => setDialog({ kind: 'copy' })}>Copy a day</button>}
            <button type="button" className="btn quiet" onClick={() => setDialog({ kind: 'block' })}>Add a block</button>
            <Menu
              items={[
                ...(canSwitch ? [[`Use the ${other} routine`, () => change((d) => switchRoutine(d, date), `This day uses the ${other} routine`)] as [string, () => void]] : []),
                ...(day?.blocks.length || day?.custom ? [['Back to routine', () => change((d) => resetDayToRoutine(d, date), 'Back to your routine')] as [string, () => void]] : []),
                ...(isToday && !wantsSleep && (day?.sleep || coached) ? [[day?.sleep ? 'Change last night' : 'Add last night', () => setAskSleep(true)] as [string, () => void]] : []),
                e.off ? ['Count this day', () => change((d) => setDayOff(d, date, false))] : ['Day off', () => change((d) => setDayOff(d, date, true), 'Marked as a day off')],
              ]}
            />
          </div>
        </div>
        {earlier.length > 0 && (
          <div className="fold">
            <span>{earlier.length} earlier, {unticked ? `${unticked} not ticked` : 'all marked'}</span>
            {unticked > 0 && (
              <button
                type="button"
                className="btn quiet"
                onClick={() => {
                  const n = e.open.length
                  change((d) => void tickEarlier(d, date, clock), `${n} ${n === 1 ? 'block' : 'blocks'} done`)
                  foldButton.current?.focus()
                }}
              >
                All done
              </button>
            )}
            <button ref={foldButton} type="button" className="link" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>{showAll ? 'Hide' : 'Show'}</button>
          </div>
        )}
        {!blocks.length && !e.off && e.phase !== 'past' && (
          <div className="empty">
            {canSwitch && <button type="button" className="btn big" onClick={() => change((d) => switchRoutine(d, date), `This day uses the ${other} routine`)}>Use my {other} routine</button>}
            {canSwitch && !data.templates[routineOf(undefined, date)].length && <a className="link" href={linkTo('plan', date, clock.date)}>Set up a {routineOf(undefined, date)} routine</a>}
          </div>
        )}
        {asLine && shown.length > 0 && (
          <DayLine
            key={`${showAll}${folded.join()}`}
            data={data}
            blocks={byStart(seen)}
            hidden={showAll ? [] : earlier}
            now={isToday ? clock.minutes : undefined}
            free={free}
            fixed={fixed}
            full={showAll || !live}
            sliding={sliding?.id}
            onSlide={(to) => setSliding(to && { ...to, ...holdRoom(room.current!, sliding) })}
            onDrop={(to) => {
              const b = blocks.find((x) => x.id === to.id) // gone when another device deleted it meanwhile
              if (b && fixed.includes(b.id)) locked(b)
              else if (b) change((d) => slideBlock(d, to), `${b.title} ${spanLabel(to.start, to.end)}`)
            }}
            onOpen={(id) => setDialog({ kind: 'block', id })}
            onAdd={add}
            onLocked={locked}
            mark={markable ? (b) => ({ ...markOf(b), set: setMark(b) }) : undefined}
          />
        )}
        <ClashBar clash={clash} hidden={!!sliding} onPush={(moved, message) => change((d) => moved.forEach((b) => editDayBlock(d, date, b)), message)} />
        {!asLine && (
          <ul>
            {shown.map((b, i) => {
              const gap = !shown.slice(0, i).some((o) => o.start === b.start) && free.find((g) => g.end === startMin(b))
              return (
                <Fragment key={b.id}>
                  {gap && (
                    <li className="gap">
                      <button type="button" className="free" aria-label={`${dur(gap.end - gap.start)} free, ${spanLabel(hhmm(gap.start), hhmm(gap.end))}`} onClick={() => add({ start: gap.start, end: Math.min(gap.end, gap.start + 60) })}>
                        {dur(gap.end - gap.start)} free
                      </button>
                    </li>
                  )}
                  <BlockRow
                    data={data}
                    block={b}
                    onOpen={() => setDialog({ kind: 'block', id: b.id })}
                    mark={markable ? { ...markOf(b), set: setMark(b) } : undefined}
                    now={live && startMin(b) <= clock.minutes && endMin(b) > clock.minutes}
                  />
                </Fragment>
              )
            })}
          </ul>
        )}
        {markable && blocks.length > 0 &&
          (e.closed ? (
            <p className="hint">Day closed <button type="button" className="link" onClick={() => onCloseDay(date)}>Change it</button></p>
          ) : (
            <>
              {card?.kind !== 'close' && (
                <>
                  <button type="button" className={`btn big ${isToday ? 'quiet' : ''}`} onClick={() => onCloseDay(date)}>Close the day</button>
                  <p className="hint">Everything starts as done. Change only what was different.</p>
                </>
              )}
            </>
          ))}
      </section>

      {dialog?.kind === 'block' && (editing || !dialog.id) && (
        <BlockDialog
          key={dialog.id ?? 'new'}
          data={data}
          block={editing ?? blank()}
          others={blocks}
          fixed={fixed}
          isNew={!editing}
          balance={e.balance}
          preview={(...block) => {
            return evaluate(tryOut((d) => saveBlock(d, ...block)), date, clock).balance
          }}
          mark={markable ? (editing ? markOf(editing) : {}) : undefined}
          onClose={() => setDialog(null)}
          onDelete={() => {
            change((d) => removeDayBlock(d, date, editing!.id), `${editing!.title} deleted`)
            setDialog(null)
          }}
          onSave={(...block) => {
            change((d) => saveBlock(d, ...block), `${block[0].title} saved`)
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
