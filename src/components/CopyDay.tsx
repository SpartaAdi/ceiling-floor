import { useState } from 'react'
import type { AppData, Block } from '../types'
import { addDays, blockLen, blocksOf, evaluate, startMin, type Clock } from '../../supabase/functions/_shared/rules.ts'
import { clockLabel, dayTitle, dur, longDate, RESULT_TEXT } from '../lib/format'
import { Mark, Sheet } from './ui'

/** Use the blocks of one of the last seven days. */
export function CopyDay({ data, date, clock, onUse, onClose }: { data: AppData; date: string; clock: Clock; onUse: (from: string, ids: string[]) => void; onClose: () => void }) {
  const [from, setFrom] = useState<string | null>(null)
  const [off, setOff] = useState<string[]>([])
  const newest = date > clock.date ? clock.date : addDays(date, -1)
  const blocks = (key: string) => [...(blocksOf(data, key) as Block[])].sort((a, b) => startMin(a) - startMin(b))
  const picked = from ? blocks(from).filter((b) => !off.includes(b.id)) : []
  const name = (key: string) => {
    const t = dayTitle(key, clock.date)
    return t === longDate(key) ? t : `${t}, ${longDate(key)}`
  }
  return (
    <Sheet label="Copy a day" wide onClose={onClose}>
      <div className="top">
        <h2>{from ? name(from) : 'Copy a day'}</h2>
        <p>{from ? 'Leave out what you don’t want. Blocks you already marked stay.' : 'Pick a day from the last week'}</p>
      </div>
      <div className="scroll">
        {!from
          ? Array.from({ length: 7 }, (_, i) => addDays(newest, -i)).map((key) => {
              const e = evaluate(data, key, clock)
              const n = blocks(key).length
              return (
                <div className="check" key={key}>
                  <button type="button" className="text" disabled={!n} onClick={() => setFrom(key)}>
                    <Mark result={e.result} />
                    <span>
                      <b>{name(key)}</b>
                      <small>{n ? `${n} blocks` : 'No blocks planned'}, {RESULT_TEXT[e.result].toLowerCase()}</small>
                    </span>
                  </button>
                </div>
              )
            })
          : blocks(from).map((b) => {
              const on = !off.includes(b.id)
              return (
                <div className={`check ${on ? 'on' : 'off'}`} key={b.id}>
                  <button type="button" className="text" aria-pressed={on} onClick={() => setOff(on ? [...off, b.id] : off.filter((x) => x !== b.id))}>
                    <i aria-hidden className="ring">{on ? '✓' : ''}</i>
                    <span>
                      <b>{b.title}</b>
                      <small>{clockLabel(b.start)}, {dur(blockLen(b))}</small>
                    </span>
                  </button>
                </div>
              )
            })}
      </div>
      <div className="actions">
        {from ? (
          <>
            <button type="button" className="btn" disabled={!picked.length} onClick={() => onUse(from, picked.map((b) => b.id))}>Use {picked.length} blocks</button>
            <button type="button" className="btn quiet" onClick={() => { setFrom(null); setOff([]) }}>Back</button>
          </>
        ) : (
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
        )}
      </div>
    </Sheet>
  )
}
