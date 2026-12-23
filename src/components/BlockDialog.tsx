import { useState } from 'react'
import type { AppData, Block } from '../types'
import { areaOf, blockLen, startMin } from '../../supabase/functions/_shared/rules.ts'
import { areaLabel, areaList, categoryFor } from '../lib/areas'
import { hhmm, MAX_EXTRA } from '../lib/dayLogic'
import { overlapping } from '../lib/now'
import { dur } from '../lib/format'
import { Choice, Sheet, Stepper } from './ui'

type Done = 'open' | 'done' | 'missed'
const LENGTHS = [15, 30, 60, 90, 120]

interface Props {
  data: AppData
  block: Block
  /** The rest of that day, to warn about overlaps */
  others: Block[]
  isNew?: boolean
  /** What is marked now; leave out where nothing can be marked (routine, future days) */
  mark?: { status?: 'completed' | 'missed'; minutes?: number }
  onSave: (block: Block, minutes: number | null | undefined) => void
  onDelete: () => void
  onClose: () => void
}

export function BlockDialog({ data, block, others, isNew, mark, onSave, onDelete, onClose }: Props) {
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
  const setStart = (start: string) => set({ start, ...(start && keep ? { end: hhmm(startMin({ start }) + keep) } : {}) })
  const setEnd = (end: string) => {
    set({ end })
    if (f.start && end && end !== f.start) setKeep(end < f.start ? null : blockLen({ start: f.start, end }))
  }
  const clash = valid ? overlapping(others, { ...block, ...f }) : undefined
  const areas = areaList(data)
  return (
    <Sheet label={isNew ? 'Add a block' : 'Edit block'} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          onSave(
            { ...block, title: f.title.trim() || 'Block', details: f.details.trim(), start: f.start, end: f.end, category: f.area === area ? block.category : categoryFor(data, f.area || null) },
            done === 'open' ? undefined : done === 'missed' ? null : did,
          )
        }}
      >
        <h2>{isNew ? 'Add a block' : 'Edit block'}</h2>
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
        <div className="pair">
          <label>Start<input type="time" required value={f.start} onChange={(e) => setStart(e.target.value)} /></label>
          <label>End<input type="time" required value={f.end} onChange={(e) => setEnd(e.target.value)} /></label>
        </div>
        <div className="chips lengths" role="group" aria-label="Length">
          {LENGTHS.map((m) => (
            <button key={m} type="button" aria-pressed={len === m} disabled={!f.start} onClick={() => setEnd(hhmm(startMin(f) + m))}>{dur(m)}</button>
          ))}
        </div>
        <p className="hint" aria-live="polite">{!valid ? 'Start and end must differ' : `${dur(len)}${f.end < f.start ? ', ends next morning' : ''}${clash ? `, overlaps ${clash.title}` : ''}`}</p>
        <label>Notes<input maxLength={240} value={f.details} onChange={(e) => set({ details: e.target.value })} /></label>
        <div className="actions">
          <button className="btn" disabled={!valid}>Save</button>
          {!isNew && <button type="button" className="btn quiet" onClick={onDelete}>Delete</button>}
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Sheet>
  )
}
