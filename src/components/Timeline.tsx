import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react'
import type { AppData, Block } from '../types'
import { areaOf, endMin, startMin } from '../../supabase/functions/_shared/rules.ts'
import { hhmm } from '../lib/dayLogic'
import { spanLabel } from '../lib/format'
import { LAST, slide, type Grip, type Span } from '../lib/slide'
import { colorVars } from './ui'

export const spanOf = (b: Pick<Block, 'start' | 'end'>): Span => ({ start: startMin(b), end: endMin(b) })

/** Holding past the top or bottom scrolls on, faster the further out you are; a quick pull does not */
const EDGE = 8
const REACH = 48
const REST = 200
export const hour = (h: number) => `${h % 12 || 12} ${h % 24 < 12 ? 'am' : 'pm'}`

/** Part of a day, one pixel a minute: slide the block to move it, pull an edge to change its length. */
export function Timeline({ data, title, area, span, others, clash, snap, onChange, onTap }: {
  data: AppData
  title: string
  area: string | null
  span: Span
  /** Shown around it, where they would end up */
  others: Block[]
  clash?: string
  /** What the block can meet exactly: the others where they are now */
  snap: Span[]
  onChange: (span: Span) => void
  /** A tap on a free spot */
  onTap?: (at: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const live = useRef({ span, snap, onChange })
  live.current = { span, snap, onChange }
  const held = useRef<{ id: number; grip: Grip; from: Span; off: number; y: number; y0: number; moved: boolean } | null>(null)
  const frame = useRef(0)
  const slid = useRef(false)
  /** What was held last: a block longer than the timeline shows that part */
  const part = useRef<Grip>('move')

  const show = () => {
    const el = box.current!
    const { start, end } = live.current.span
    const [top, bottom] = [el.scrollTop + 8, el.scrollTop + el.clientHeight - 8]
    if (held.current || !el.clientHeight) return
    const seen = (y: number) => y >= top && y <= bottom
    if (end - start <= bottom - top) {
      if (!seen(start) || !seen(end)) el.scrollTop = (start + end - el.clientHeight) / 2
    } else if (part.current === 'end') {
      if (!seen(end)) el.scrollTop = end - el.clientHeight + 24
    } else if (part.current === 'start' ? !seen(start) : start > bottom || end < top) el.scrollTop = start - 24
  }
  // The window opens after this is drawn, and only then does the timeline have a height
  useEffect(() => {
    const seen = new ResizeObserver(show)
    seen.observe(box.current!)
    return () => {
      seen.disconnect()
      cancelAnimationFrame(frame.current)
    }
  }, [])
  useEffect(show, [span.start, span.end])

  const yOf = (clientY: number) => clientY - box.current!.getBoundingClientRect().top + box.current!.scrollTop
  const follow = () => {
    const h = held.current!
    if (!h.moved) return
    const now = live.current
    const next = slide(h.grip, yOf(h.y) - h.off, h.from, now.snap)
    if (next.start !== now.span.start || next.end !== now.span.end) now.onChange(next)
  }
  const scrollOn = (last: number, since: number) => (t: number) => {
    const h = held.current
    if (!h) return
    const r = box.current!.getBoundingClientRect()
    const [above, below] = [h.y < h.y0 ? r.top + EDGE - h.y : 0, h.y > h.y0 ? h.y - r.bottom + EDGE : 0]
    const by = Math.min(REACH, Math.max(above, below, 0))
    const from = by ? since : t
    if (t - from > REST) {
      box.current!.scrollTop += (above > 0 ? -1 : 1) * (by / REACH) * 0.25 * Math.min(50, t - last)
      follow()
    }
    frame.current = requestAnimationFrame(scrollOn(t, from))
  }
  const grab = (grip: Grip) => (e: PointerEvent) => {
    e.stopPropagation()
    if (e.button || !e.isPrimary) return
    part.current = grip
    e.currentTarget.setPointerCapture(e.pointerId)
    held.current = { id: e.pointerId, grip, from: span, off: yOf(e.clientY) - (grip === 'end' ? span.end : span.start), y: e.clientY, y0: e.clientY, moved: false }
    cancelAnimationFrame(frame.current)
    frame.current = requestAnimationFrame((t) => scrollOn(t, t)(t))
  }
  const hold = (grip: Grip) => ({
    onPointerDown: grab(grip),
    onPointerMove: (e: PointerEvent) => {
      const h = held.current
      if (h?.id !== e.pointerId) return
      h.y = e.clientY
      h.moved ||= Math.abs(h.y - h.y0) > 3
      slid.current = h.moved
      follow()
    },
    onPointerUp: letGo,
    onPointerCancel: letGo,
    onLostPointerCapture: letGo,
  })
  function letGo(e: PointerEvent) {
    if (held.current?.id !== e.pointerId) return
    held.current = null
    cancelAnimationFrame(frame.current)
    show()
  }
  const onKeyDown = (e: KeyboardEvent) => {
    const by = { ArrowDown: 15, ArrowRight: 15, ArrowUp: -15, ArrowLeft: -15 }[e.key]
    if (!by) return
    e.preventDefault()
    part.current = e.shiftKey ? 'end' : 'move'
    onChange(e.shiftKey ? slide('end', span.end + by, span, snap) : slide('move', span.start + by, span, snap))
  }

  const until = Math.min(LAST, Math.max(1440, span.end, ...others.map(endMin)) + 60)
  return (
    <div
      ref={box}
      className="slider"
      onPointerDownCapture={() => (slid.current = false)}
      onClick={(e) => {
        const at = yOf(e.clientY)
        // The block's reach goes past its edges: a tap there still counts as the free spot next to it, not on a handle
        if (onTap && !slid.current && at < 1440 && ![{ start: span.start - 8, end: span.end + 8 }, ...snap].some((o) => o.start <= at && at < o.end)) onTap(at)
      }}
    >
      <div style={{ height: until }}>
        {Array.from({ length: Math.floor((until - 1) / 60) + 1 }, (_, h) => <time key={h} style={{ top: h * 60 }}>{hour(h)}</time>)}
        {others.map((b) => {
          const { start, end } = spanOf(b)
          return <div key={b.id} className={`other ${b.id === clash ? 'clash' : ''}`} style={{ top: start, height: end - start, ...colorVars(data, areaOf(data.settings, b.category)) }}>{b.title}</div>
        })}
        <div
          className={`mine ${clash ? 'over' : ''}`}
          role="slider"
          tabIndex={0}
          aria-label="Move the block"
          aria-orientation="vertical"
          aria-valuemin={0}
          aria-valuemax={1425}
          aria-valuenow={span.start}
          aria-valuetext={spanLabel(hhmm(span.start), hhmm(span.end))}
          style={{ top: span.start, height: span.end - span.start, ...colorVars(data, area) }}
          onKeyDown={onKeyDown}
          {...hold('move')}
        >
          <b>{title}</b>
          <i className="edge up" {...hold('start')} />
          <i className="edge down" {...hold('end')} />
        </div>
      </div>
    </div>
  )
}
