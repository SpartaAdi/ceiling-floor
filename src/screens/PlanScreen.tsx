import { useState } from 'react'
import type { AppData, Block, Habit, LifeArea, TemplateKey } from '../types'
import { addDays, dayTypeOf, evaluate, startMin, suggestMove, type Clock } from '../../supabase/functions/_shared/rules.ts'
import { AREA_COLORS, areaLabel, areaList, MAX_AREAS } from '../lib/areas'
import { applyRoutineMove, newId } from '../lib/dayLogic'
import { freeSlot } from '../lib/now'
import { balanceText, clockLabel, dur } from '../lib/format'
import { freqLabel } from '../lib/habits'
import { useStore } from '../store/AppStore'
import { AreaDialog } from '../components/AreaDialog'
import { BlockDialog } from '../components/BlockDialog'
import { BlockRow } from '../components/BlockRow'
import { HabitDialog } from '../components/HabitDialog'
import { Notifications } from '../components/Notifications'
import { Cause, Room } from '../components/Room'
import { SettingsDialog } from '../components/SettingsDialog'
import { Choice, colorVars, Stepper } from '../components/ui'

const STEP = 15
const MOST = 16 * 60
type Dialog = { kind: 'area'; id?: string } | { kind: 'block'; id?: string } | { kind: 'habit'; id?: string } | { kind: 'settings' } | null

/** The routine as if you did all of it, judged like a real day of that type. */
function preview(data: AppData, type: TemplateKey, today: string) {
  let date = addDays(today, 1)
  while (dayTypeOf(date) !== type) date = addDays(date, 1)
  const args = [{ ...data, days: {} }, date, { date: today, minutes: 0 }] as const
  return { e: evaluate(...args), move: suggestMove(...args) }
}

const sorted = (blocks: Block[]) => [...blocks].sort((a, b) => startMin(a) - startMin(b))

export function PlanScreen({ date, clock }: { date: string; clock: Clock }) {
  const { data, change } = useStore()
  const [type, setType] = useState<TemplateKey>(dayTypeOf(date))
  const [dialog, setDialog] = useState<Dialog>(null)
  const close = () => setDialog(null)
  const blocks = sorted(data.templates[type])
  const { e, move } = preview(data, type, clock.date)
  const areas = areaList(data)

  const setRange = (id: string, side: 'floor' | 'ceiling', by: number) =>
    change((d) => {
      const r = d.settings.lifeAreas!.find((a) => a.id === id)!.range![type]
      r[side] += by
    })

  const area = dialog?.kind === 'area' ? areas.find((a) => a.id === dialog.id) : undefined
  const freeColor = AREA_COLORS.find((c) => !areas.some((a) => a.color.toLowerCase() === c.light)) ?? AREA_COLORS[0]
  const blankArea: LifeArea = { id: '', label: '', categories: [], color: freeColor.light }
  const block = dialog?.kind === 'block' ? blocks.find((b) => b.id === dialog.id) : undefined
  const blankBlock = (): Block => ({ id: newId(), ...freeSlot(blocks, blocks.length ? startMin(blocks[0]) : 540), title: '', details: '', category: 'other' })
  const withBlock = (d: AppData, b: Block, moved: Block[]) => sorted([...d.templates[type].filter((x) => ![b, ...moved].some((n) => n.id === x.id)), b, ...moved])
  const habit = dialog?.kind === 'habit' ? data.habits.find((h) => h.id === dialog.id) : undefined
  const blankHabit: Habit = { id: '', label: '', kind: 'daily' }

  return (
    <>
      <div className="head plan-head">
        <Choice name="Routine" value={type} onChange={setType} options={[['weekday', 'Weekday'], ['weekend', 'Weekend']]} />
        <button type="button" className="btn quiet" onClick={() => setDialog({ kind: 'settings' })}>Settings</button>
      </div>
      <div className="two plain">
        <div className="left">
          <Room
            data={data}
            title={e.balance ? balanceText(e.balance) : 'Nothing planned yet'}
            small={e.balance ? 'If you do all of it' : undefined}
            {...(e.balance ? { ranges: e.ranges, use: e.use } : {})}
            footer={
              move && (
                <>
                  <p>Move {dur(move.minutes)} from {move.from.title} to {areaLabel(data, move.to)} on every {type === 'weekday' ? 'weekday' : 'weekend day'}?</p>
                  <button type="button" className="btn" onClick={() => change((d) => applyRoutineMove(d, type, move), 'Routine changed')}>Change the routine</button>
                </>
              )
            }
          >
            <p>{e.balance ? <Cause data={data} balance={e.balance} /> : `Your ${type} routine is empty`}</p>
          </Room>
          <section>
            <h2>Floor and ceiling</h2>
            {areas.map((a) => {
              const r = a.range?.[type]
              return (
                <div className="range" key={a.id}>
                  <button type="button" className="name" aria-label={`Edit ${a.label}`} style={colorVars(data, a.id)} onClick={() => setDialog({ kind: 'area', id: a.id })}>
                    <i className="bar" />
                    {a.label}
                  </button>
                  {r ? (
                    (['floor', 'ceiling'] as const).map((side) => (
                      <div key={side}>
                        <small>{side === 'floor' ? 'Floor' : 'Ceiling'}</small>
                        <Stepper
                          label={[`Lower ${side} for ${a.label}`, `Raise ${side} for ${a.label}`]}
                          value={dur(r[side])}
                          less={side === 'floor' ? r.floor < STEP : r.ceiling - STEP < r.floor + STEP}
                          more={side === 'floor' ? r.floor + STEP > r.ceiling - STEP : r.ceiling + STEP > MOST}
                          onLess={() => setRange(a.id, side, -STEP)}
                          onMore={() => setRange(a.id, side, STEP)}
                        />
                      </div>
                    ))
                  ) : (
                    <div className="unjudged">
                      <small>Not judged</small>
                      <button type="button" className="link" aria-label={`Set a range for ${a.label}`} onClick={() => change((d) => void (d.settings.lifeAreas!.find((x) => x.id === a.id)!.range = { weekday: { floor: 60, ceiling: 120 }, weekend: { floor: 60, ceiling: 120 } }))}>Set a range</button>
                    </div>
                  )}
                </div>
              )
            })}
            {areas.length < MAX_AREAS && <button type="button" className="link" onClick={() => setDialog({ kind: 'area' })}>Add an area</button>}
          </section>
          <Notifications clock={clock} openSettings={() => setDialog({ kind: 'settings' })} />
        </div>

        <div className="right">
          <section>
            <div className="head">
              <h2>{type === 'weekday' ? 'Weekday' : 'Weekend'} routine</h2>
              <button type="button" className="btn quiet" onClick={() => setDialog({ kind: 'block' })}>Add a block</button>
            </div>
            {blocks.length ? (
              <ul>{blocks.map((b) => <BlockRow key={b.id} data={data} block={b} onOpen={() => setDialog({ kind: 'block', id: b.id })} />)}</ul>
            ) : (
              data.templates[type === 'weekday' ? 'weekend' : 'weekday'].length > 0 && (
                <button
                  type="button"
                  className="btn big"
                  onClick={() => change((d) => void (d.templates[type] = d.templates[type === 'weekday' ? 'weekend' : 'weekday'].map((b) => ({ ...b, id: newId() }))), 'Routine copied')}
                >
                  Start from the {type === 'weekday' ? 'weekend' : 'weekday'} routine
                </button>
              )
            )}
          </section>
          <section>
            <div className="head">
              <h2>Habits</h2>
              <button type="button" className="btn quiet" onClick={() => setDialog({ kind: 'habit' })}>Add a habit</button>
            </div>
            {data.habits.map((h) => (
              <button type="button" className="row" key={h.id} onClick={() => setDialog({ kind: 'habit', id: h.id })}>
                <span>{h.label}</span>
                <small>{[freqLabel(h), ...(h.times ?? []).map((t) => clockLabel(t))].join(', ')}</small>
              </button>
            ))}
          </section>
        </div>
      </div>

      {dialog?.kind === 'settings' && <SettingsDialog onClose={close} />}
      {dialog?.kind === 'area' && (
        <AreaDialog
          area={area ?? blankArea}
          isNew={!area}
          onClose={close}
          onRemove={() => {
            change((d) => void (d.settings.lifeAreas!.find((a) => a.id === area!.id)!.hidden = true), `${area!.label} removed`)
            close()
          }}
          onSave={(v) => {
            change((d) => {
              if (area) return void Object.assign(d.settings.lifeAreas!.find((a) => a.id === area.id)!, v)
              const id = `area-${newId()}`
              d.settings.lifeAreas!.push({ id, ...v, categories: [id], range: { weekday: { floor: 30, ceiling: 120 }, weekend: { floor: 30, ceiling: 120 } } })
            })
            close()
          }}
        />
      )}
      {dialog?.kind === 'block' && (
        <BlockDialog
          data={data}
          block={block ?? blankBlock()}
          others={blocks}
          isNew={!block}
          balance={e.balance}
          preview={(b, _minutes, moved) => preview({ ...data, templates: { ...data.templates, [type]: withBlock(data, b, moved) } }, type, clock.date).e.balance}
          onClose={close}
          onDelete={() => {
            change((d) => void (d.templates[type] = d.templates[type].filter((b) => b.id !== block!.id)), `${block!.title} deleted`)
            close()
          }}
          onSave={(b, _minutes, moved) => {
            change((d) => void (d.templates[type] = withBlock(d, b, moved)), `${b.title} saved`)
            close()
          }}
        />
      )}
      {dialog?.kind === 'habit' && (
        <HabitDialog
          habit={habit ?? blankHabit}
          isNew={!habit}
          onClose={close}
          onDelete={() => {
            change((d) => void (d.habits = d.habits.filter((h) => h.id !== habit!.id)), `${habit!.label} deleted`)
            close()
          }}
          onSave={(h) => {
            change((d) => {
              if (habit) d.habits[d.habits.findIndex((x) => x.id === habit.id)] = h
              else d.habits.push({ ...h, id: `habit-${newId()}` })
            })
            close()
          }}
        />
      )}
    </>
  )
}
