import { useState } from 'react'
import type { AppData, Block } from '../types'
import { areaOf, blockLen, startMin, type Balance } from '../../supabase/functions/_shared/rules.ts'
import { areaLabel, areaList, categoryFor } from '../lib/areas'
import { hhmm, MAX_EXTRA } from '../lib/dayLogic'
import { overlapping, pushLater } from '../lib/now'
import { clockLabel, dur, effectText, spanLabel } from '../lib/format'
import { dropIn, type Span } from '../lib/slide'
import { spanOf, Timeline } from './Timeline'
import { Choice, Sheet, Stepper } from './ui'

type Done = 'open' | 'done' | 'missed'
const LENGTHS = [15, 30, 60, 90, 120]

/** The block, the minutes done, and the later blocks that make room for it */
type Save<T> = (block: Block, minutes: number | null | undefined, moved: Block[]) => T

interface Props {
  data: AppData
  block: Block
  /** The rest of that day */
  others: Block[]
  /** Blocks that never move out of the way: already marked */
  fixed?: string[]
  isNew?: boolean
  /** What is marked now; leave out where nothing can be marked (routine, future days) */
  mark?: { status?: 'completed' | 'missed'; minutes?: number }
  /** The balance now, and as it would be */
  balance: Balance | null
  preview: Save<Balance | null>
  onSave: Save<void>
  onDelete: () => void
  onClose: () => void
}

export function BlockDialog({ data, block, others, fixed, isNew, mark, balance, preview, onSave, onDelete, onClose }: Props) {
  const area = areaOf(data.settings, block.category) ?? ''
  const [f, setF] = useState({ title: block.title, details: block.details, start: block.start, end: block.end, area })
  const [done, setDone] = useState<Done>(mark?.status === 'completed' ? 'done' : (mark?.status ?? 'open'))
  const [minutes, setMinutes] = useState<number | null>(mark?.minutes ?? null) // null = all of it
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch })
  const valid = !!f.start && !!f.end && f.start !== f.end
  const len = valid ? blockLen(f) : 0
  const did = minutes ?? len
  // A later start keeps the length; sleep into the next morning keeps its end
  const [keep, setKeep] = useState<number | null>(block.end < block.start ? null : blockLen(block))
  // What the timeline shows; stays put while a time is half typed
  const [span, setSpan] = useState(spanOf(block))
  const [want, setWant] = useState(blockLen(block))
  const [push, setPush] = useState(false)
  const setTimes = (start: string, end: string) => {
    set({ start, end })
    if (start && end && start !== end) setSpan(spanOf({ start, end }))
  }
  const setStart = (start: string) => setTimes(start, start && keep ? hhmm(startMin({ start }) + keep) : f.end)
  const setEnd = (end: string) => {
    setTimes(f.start, end)
    if (!f.start || !end || end === f.start) return
    const length = blockLen({ start: f.start, end })
    setKeep(end < f.start ? null : length)
    setWant(length)
  }
  const slideTo = ({ start, end }: Span, length = end - start) => {
    setTimes(hhmm(start), hhmm(end))
    if (end - start !== span.end - span.start) setKeep(end > 1440 ? null : end - start)
    setWant(length)
  }
  const at = { ...block, start: hhmm(span.start), end: hhmm(span.end) }
  const room = pushLater(others, at, fixed)
  const moved = (push && room) || []
  const around = others.filter((b) => b.id !== block.id).map((b) => moved.find((m) => m.id === b.id) ?? b)
  const clash = overlapping(around, at)
  const snap = others.filter((b) => b.id !== block.id).map(spanOf)
  const result: Parameters<Save<void>> = [
    { ...block, title: f.title.trim() || 'Block', details: f.details.trim(), start: at.start, end: at.end, category: f.area === area ? block.category : categoryFor(data, f.area || null) },
    done === 'open' ? undefined : done === 'missed' ? null : did,
    moved,
  ]
  const news = [
    clash && `Overlaps ${clash.title}${room ? '' : ', no room to push it later'}`,
    moved.length && `${moved[0].title} moves to ${clockLabel(moved[0].start)}${moved.length > 1 ? `, ${moved.length - 1} more` : ''}`,
  ].filter(Boolean)
  const hint = !valid ? 'Start and end must differ'
    : news.join('. ') || (span.end > 1440 ? 'Ends next morning' : `${isNew ? 'Tap a free spot, slide' : 'Slide'} the block or pull an edge`)
  const areas = areaList(data)
  return (
    <Sheet label={isNew ? 'Add a block' : 'Edit block'} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          onSave(...result)
        }}
      >
        <h2>{isNew ? 'Add a block' : 'Edit block'}</h2>
        <div className="block-form">
          <div className="who">
            {mark && !isNew && (
              <div className="done-row">
                <Choice name="How it went" value={done} onChange={setDone} options={[['open', 'Not marked'], ['done', 'Done'], ['missed', 'Missed']]} />
                {done === 'done' && (
                  <Stepper label={['Less time', 'More time']} value={dur(did)} less={did <= 15} more={did >= len + MAX_EXTRA} onLess={() => setMinutes(Math.max(15, did - 15))} onMore={() => setMinutes(did + 15)} />
                )}
              </div>
            )}
            <label>Name<input required maxLength={60} value={f.title} onChange={(e) => set({ title: e.target.value })} autoFocus={isNew} /></label>
            <label>
              Area
              <select value={f.area} onChange={(e) => set({ area: e.target.value })}>
                {f.area && !areas.some((a) => a.id === f.area) && <option value={f.area}>{areaLabel(data, f.area)}</option>}
                {areas.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                <option value="">Everything else</option>
              </select>
            </label>
          </div>
          <div className="when">
            <p className="readout">
              <strong>{spanLabel(at.start, at.end)}</strong>
              <span>{dur(span.end - span.start)}</span>
              <small aria-live="polite">{effectText(data, balance, preview(...result))}</small>
            </p>
            <Timeline
              data={data}
              title={f.title || 'New block'}
              area={f.area || null}
              span={span}
              others={around}
              clash={clash?.id}
              snap={snap}
              onChange={slideTo}
              onTap={isNew ? (y) => slideTo(dropIn(y, { start: 0, end: want }, snap), want) : undefined}
            />
            <div className="beside">
              <p className="hint" aria-live="polite">{hint}</p>
              {(push || (clash && !!room?.length)) && <button type="button" className="btn quiet" aria-pressed={push} onClick={() => setPush(!push)}>Push the rest later</button>}
            </div>
          </div>
          <div className="exact">
            <div className="pair">
              <label>Start<input type="time" required value={f.start} onChange={(e) => setStart(e.target.value)} /></label>
              <label>End<input type="time" required value={f.end} onChange={(e) => setEnd(e.target.value)} /></label>
            </div>
            <div className="chips lengths" role="group" aria-label="Length">
              {LENGTHS.map((m) => (
                <button key={m} type="button" aria-pressed={len === m} disabled={!f.start} onClick={() => setEnd(hhmm(startMin(f) + m))}>{dur(m)}</button>
              ))}
            </div>
            <label>Notes<input maxLength={240} value={f.details} onChange={(e) => set({ details: e.target.value })} /></label>
          </div>
        </div>
        <div className="actions">
          <button className="btn" disabled={!valid}>Save</button>
          {!isNew && <button type="button" className="btn quiet" onClick={onDelete}>Delete</button>}
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Sheet>
  )
}
