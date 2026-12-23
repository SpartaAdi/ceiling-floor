import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'
import type { AppData, Block } from '../types'
import { areaOf, blockLen, startMin } from '../../supabase/functions/_shared/rules.ts'
import { hhmm } from '../lib/dayLogic'
import { clockLabel, detailText, dur, spanLabel } from '../lib/format'
import { columns } from '../lib/now'
import { dropIn, LAST, slide, type Grip, type Span } from '../lib/slide'
import { hour, spanOf } from './Timeline'
import { colorVars } from './ui'

/** Resting this close to the top or bottom of the window scrolls the page, faster the closer; a quick pull does not */
const NEAR = 48
const REST = 250
/** The header stays on top */
const HEAD = 76

interface Mark { status?: 'completed' | 'missed'; minutes?: number; set: (minutes: number | null | undefined) => void }

/** Where a block goes */
export interface Moved { id: string; start: string; end: string }

/** The day at one pixel a minute: slide a block to move it, pull an edge to change its length, click it for the rest. */
export function DayLine({ data, blocks, hidden, now, free, fixed = [], full, sliding, onSlide, onDrop, onOpen, onAdd, onLocked, mark }: {
  data: AppData
  /** All of the day, with the block being slid where it is now */
  blocks: Block[]
  /** Folded away above the timeline */
  hidden: Block[]
  /** Minutes, only today */
  now?: number
  free: Span[]
  /** Marked blocks: they stay where they are */
  fixed?: string[]
  /** The whole day, not from now on */
  full: boolean
  sliding?: string
  onSlide: (to: Moved | null) => void
  onDrop: (to: Moved) => void
  onOpen: (id: string) => void
  onAdd: (at: Span) => void
  onLocked?: (block: Block) => void
  mark?: (b: Block) => Mark
}) {
  const box = useRef<HTMLDivElement>(null)
  const shown = blocks.filter((b) => !hidden.some((h) => h.id === b.id))
  // Six to midnight, today from the hour it is now; more when a block needs it, with an hour before the first to go earlier
  const starts = shown.filter((b) => b.id !== sliding).map(startMin)
  const first = full || now === undefined ? Math.max(0, Math.min(360, ...starts.map((s) => s - 60))) : Math.min(now, ...starts)
  const from = Math.max(Math.floor(first / 60) * 60, ...hidden.map((b) => spanOf(b).end).filter((end) => end <= first))
  // It never gets shorter while you look at it, so nothing jumps
  const [top, setTop] = useState(from)
  if (from < top) setTop(from)
  const last = Math.max(1440, Math.min(1500, Math.max(0, ...shown.map((b) => spanOf(b).end))))
  const [until, setUntil] = useState(last)
  if (last > until) setUntil(last)

  const live = useRef({ blocks, top, onSlide, onDrop, onLocked })
  live.current = { blocks, top, onSlide, onDrop, onLocked }
  const stop = useRef(() => {})
  const slid = useRef(false)
  useEffect(() => () => stop.current(), [])

  const yOf = (clientY: number) => clientY - box.current!.getBoundingClientRect().top + live.current.top
  const grab = (b: Block, locked: boolean) => (e: PointerEvent<HTMLElement>) => {
    if (e.button || e.ctrlKey || !e.isPrimary || e.pointerType === 'touch') return
    const grip: Grip = (e.target as HTMLElement).dataset.grip as Grip ?? 'move'
    const was = spanOf(b)
    // It also meets where it was itself, off the quarter hour too
    const snap = [...blocks.filter((o) => o.id !== b.id).map(spanOf), { start: was.end, end: was.start }]
    const off = yOf(e.clientY) - (grip === 'end' ? was.end : was.start)
    const y0 = e.clientY
    let y = y0
    let at = was
    let frame = 0
    let moved = false
    const follow = () => {
      const next = slide(grip, yOf(y) - off, was, snap, Math.min(live.current.top, was.start), was.end > 1440 ? LAST : 1440)
      if (next.start === at.start && next.end === at.end) return
      at = next
      live.current.onSlide({ id: b.id, start: hhmm(at.start), end: hhmm(at.end) })
    }
    // Every frame, so the block also follows when the page scrolls under it
    const run = (last: number, since: number) => (t: number) => {
      const by = y < HEAD + NEAR && y < y0 ? y - HEAD - NEAR : y > innerHeight - NEAR && y > y0 ? y - innerHeight + NEAR : 0
      const from = by ? since : t
      if (t - from > REST) scrollBy(0, (Math.max(-NEAR, Math.min(NEAR, by)) / NEAR) * 0.3 * Math.min(50, t - last))
      follow()
      frame = requestAnimationFrame(run(t, from))
    }
    const end = (drop: boolean) => () => {
      stop.current()
      // The click that ends a slide comes right after; one later is a real one
      setTimeout(() => (slid.current = false))
      if (!moved || locked) return
      if (drop) follow()
      live.current.onSlide(null)
      if (drop && (at.start !== was.start || at.end !== was.end)) live.current.onDrop({ id: b.id, start: hhmm(at.start), end: hhmm(at.end) })
    }
    const [up, cancel] = [end(true), end(false)]
    const move = (e: globalThis.PointerEvent) => {
      if (!e.buttons) return up() // let go where the page could not see it
      y = e.clientY
      if (moved || Math.abs(y - y0) <= 3) return
      moved = slid.current = true
      if (locked) live.current.onLocked?.(b)
      else {
        box.current!.classList.add('sliding')
        frame = requestAnimationFrame((t) => run(t, t)(t))
      }
    }
    // Your hand is on the mouse: a key must not press the block or leave the page
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey) return
      e.preventDefault()
      e.stopPropagation()
      if (e.key === 'Escape') cancel()
    }
    stop.current()
    addEventListener('pointermove', move)
    addEventListener('pointerup', up)
    addEventListener('pointercancel', cancel)
    addEventListener('blur', cancel)
    addEventListener('keydown', key, true)
    addEventListener('keyup', key, true)
    stop.current = () => {
      cancelAnimationFrame(frame)
      box.current?.classList.remove('sliding')
      removeEventListener('pointermove', move)
      removeEventListener('pointerup', up)
      removeEventListener('pointercancel', cancel)
      removeEventListener('blur', cancel)
      removeEventListener('keydown', key, true)
      removeEventListener('keyup', key, true)
      stop.current = () => {}
    }
  }

  const spans = blocks.map(spanOf)
  const add = (e: MouseEvent) => {
    const at = yOf(e.clientY)
    if (at < 1440 && !spans.some((o) => o.start <= at && at < o.end)) onAdd(dropIn(at, { start: 0, end: 60 }, spans))
  }
  // Very short ones are drawn a quarter of an hour high, so they can be read
  const drawn = (b: Block) => Math.max(15, Math.min(spanOf(b).end, until) - startMin(b))
  const place = columns(shown.filter((b) => b.id !== sliding).map((b) => (blockLen(b) < 15 ? { ...b, end: hhmm(startMin(b) + 15) } : b)))
  const y = (m: number) => m - top
  return (
    <div
      ref={box}
      className="dayline"
      role="group"
      aria-label="Timeline"
      style={{ height: until - top }}
      onPointerDownCapture={() => (slid.current = false)}
      onClickCapture={(e) => {
        // The end of a slide is not a click
        if (!slid.current) return
        slid.current = false
        e.stopPropagation()
      }}
      onClick={(e) => e.target === e.currentTarget && add(e)}
    >
      {Array.from({ length: Math.floor((until - 1) / 60) - Math.ceil(top / 60) + 1 }, (_, i) => Math.ceil(top / 60) + i).map((h) => (
        <time key={h} style={{ top: y(h * 60) }}>{now !== undefined && Math.abs(now - h * 60 - 2) < 16 ? '' : hour(h)}</time>
      ))}
      <ul>
        {free.filter((g) => g.end > top).map(({ start, end }) => {
          const g = { start: Math.max(start, top), end }
          return (
            <li key={`free${g.end}`} style={{ top: y(g.start), height: g.end - g.start }}>
              <button
                type="button"
                className="free"
                aria-label={`${dur(g.end - g.start)} free, ${spanLabel(hhmm(g.start), hhmm(g.end))}`}
                onClick={(e) => (g.end - g.start <= 60 ? onAdd(g) : e.detail ? add(e) : onAdd({ start: g.start, end: g.start + 60 }))}
              >
                {dur(g.end - g.start)} free
              </button>
            </li>
          )
        })}
        {shown.map((b) => {
          const span = spanOf(b)
          const { status, minutes, set } = mark?.(b) ?? {}
          const len = blockLen(b)
          const col = place.get(b.id) ?? { at: 0, of: 1 }
          const height = drawn(b)
          const note = [status === 'missed' ? 'Missed' : status && minutes !== undefined ? `${dur(minutes)} of ${dur(len)}` : dur(len), detailText(b.details)].filter(Boolean).join(', ')
          return (
            <li
              key={b.id}
              className={`slot ${status ?? ''} ${height < 45 ? 'short' : ''} ${height < 25 ? 'tiny' : ''} ${b.id === sliding ? 'held' : ''} ${fixed.includes(b.id) ? 'locked' : ''}`}
              aria-current={now !== undefined && span.start <= now && span.end > now ? 'time' : undefined}
              style={{ top: y(span.start), height, left: `${(col.at / col.of) * 100}%`, width: `${100 / col.of}%`, ...colorVars(data, areaOf(data.settings, b.category)) }}
              onPointerDown={grab(b, fixed.includes(b.id))}
            >
              <button type="button" className="text" aria-label={`${b.title}, ${note}`} onClick={() => onOpen(b.id)}>
                <b>{b.title}</b>
                <span>{spanLabel(b.start, b.end)}, {note}</span>
              </button>
              <i className="edge up" data-grip="start" onClick={() => onOpen(b.id)} />
              {span.end <= until && <i className="edge down" data-grip="end" onClick={() => onOpen(b.id)} />}
              {set && (
                <button type="button" className="tick" aria-label={`${b.title} done`} aria-pressed={status === 'completed'} onPointerDown={(e) => e.stopPropagation()} onClick={() => set(status ? undefined : len)}>
                  <i>{status === 'completed' ? '✓' : status === 'missed' ? '✕' : ''}</i>
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {now !== undefined && now >= top && <p className="at" style={{ top: y(now) }}>{clockLabel(hhmm(now))}</p>}
    </div>
  )
}
