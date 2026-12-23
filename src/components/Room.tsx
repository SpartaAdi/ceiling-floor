import type { ReactNode, Ref } from 'react'
import type { Balance, Range } from '../../supabase/functions/_shared/rules.ts'
import type { AppData } from '../types'
import { areaLabel } from '../lib/areas'
import { causeParts, dur } from '../lib/format'
import { colorVars } from './ui'

/** Where the two lines sit, in % of the room's height */
export const FLOOR = 36
export const CEILING = 74
/** Minutes → height: the floor and ceiling lines are the same for every area. */
export function heightOf(v: number, { floor, ceiling }: Range) {
  if (v <= floor) return floor ? (v / floor) * FLOOR : FLOOR
  if (v <= ceiling) return FLOOR + ((v - floor) / (ceiling - floor || 1)) * (CEILING - FLOOR)
  return CEILING + Math.min(1, (v - ceiling) / Math.max(ceiling, 60)) * (100 - CEILING)
}

export function Cause({ data, balance }: { data: AppData; balance: Balance }) {
  const parts = causeParts(data, balance)
  if (!parts.length) return <>Every area is between its floor and ceiling</>
  return parts.map((p, i) => (
    <span key={p.label}>
      {i > 0 && ', '}
      {p.label} <b>{p.text}</b>
    </span>
  ))
}

/** The panel while a block is slid: it keeps its height, and `away` once its headline is scrolled out of sight */
export interface Held { panel: number; away: boolean }
export function holdRoom(el: HTMLElement, was?: Held | null): Held {
  const { top, height } = el.getBoundingClientRect()
  return { panel: was?.panel ?? height, away: top < 20 }
}

/** The headline again, near the top of the window. For the eye only: the panel says it already. */
export function Follow({ data, title, balance }: { data: AppData; title: string; balance?: Balance | null }) {
  return (
    <div className="follow" aria-hidden="true">
      <p><strong>{title}</strong>{balance && <small><Cause data={data} balance={balance} /></small>}</p>
    </div>
  )
}

/** Areas in your order; ones removed since stay visible on the days they were judged. */
export const judged = (data: AppData, ranges: Record<string, Range>) => (data.settings.lifeAreas ?? []).map((a) => a.id).filter((id) => ranges[id])

/** The green panel: one column per area between its floor and its ceiling. */
export function Room({ data, title, small, children, ranges, use, done, footer, ref, height }: {
  data: AppData
  title: string
  small?: string
  children?: ReactNode
  /** Leave out to show the words only. Planned time is an outline; what is done fills it. */
  ranges?: Record<string, Range>
  use?: Record<string, number>
  done?: Record<string, number>
  footer?: ReactNode
  ref?: Ref<HTMLElement>
  /** Held at this height; the columns take up the difference */
  height?: number
}) {
  const ids = ranges ? judged(data, ranges) : []
  const cols = { gridTemplateColumns: `repeat(${ids.length}, minmax(0, 1fr))` }
  return (
    <section ref={ref} className={`room ${height ? 'held' : ''}`} style={{ height }}>
      <h1>
        {small && <small>{small}</small>}
        {title}
      </h1>
      {children}
      {ranges && use && ids.length > 0 && (
        <>
          <div className="box" style={cols} role="img" aria-label={ids.map((id) => `${areaLabel(data, id)} ${dur(use[id])}, healthy range ${dur(ranges[id].floor)} to ${dur(ranges[id].ceiling)}`).join('. ')}>
            <div className="line" style={{ bottom: `${CEILING}%` }}>Ceiling</div>
            <div className="line" style={{ bottom: `${FLOOR}%` }}>Floor</div>
            {ids.map((id) => {
              const h = heightOf(use[id], ranges[id])
              const did = done ? (done[id] ?? 0) : use[id]
              const d = Math.min(h, heightOf(did, ranges[id]))
              return (
                <div key={id} className="col" style={colorVars(data, id)}>
                  {use[id] > 0 && <i className="soft" style={{ height: `${Math.min(h, CEILING)}%` }} />}
                  {did > 0 && <i style={{ height: `${Math.min(d, CEILING)}%` }} />}
                  {h > CEILING && <i className="over" style={{ bottom: `${CEILING}%`, height: `${h - CEILING}%` }} />}
                  {h < FLOOR && <i className="under" style={{ bottom: `${h}%`, height: `${FLOOR - h}%` }} />}
                </div>
              )
            })}
          </div>
          <div className="names" style={cols}>
            {ids.map((id) => (
              <div key={id}>
                <strong>{dur(use[id])}</strong>
                {areaLabel(data, id)}
                <span>{dur(ranges[id].floor)} to {dur(ranges[id].ceiling)}</span>
              </div>
            ))}
          </div>
        </>
      )}
      {footer && <div className="foot">{footer}</div>}
    </section>
  )
}
