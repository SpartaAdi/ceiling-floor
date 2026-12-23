import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { PRODUCTIVE_AT, type DayEval } from '../../supabase/functions/_shared/rules.ts'
import type { AppData } from '../types'
import { areaById, areaColor, REST_COLOR } from '../lib/areas'

/** --c on a white page, --cd on the green panel and in dark mode */
export const colorVars = (data: AppData, id: string | null): CSSProperties => {
  const hex = areaById(data, id)?.color
  const c = hex ? areaColor(hex) : REST_COLOR
  return { '--c': c.light, '--cd': c.dark } as CSSProperties
}

/** A day's verdict as a shape: filled, half, empty, dash. Today is a ring that closes as you get there; no verdict yet is a dot. */
export const Mark = ({ e }: { e: DayEval }) =>
  e.phase === 'today' && e.result === 'open' ? (
    <span aria-hidden className="mark ring-mark" style={{ '--p': `${Math.min(100, (e.score / PRODUCTIVE_AT) * 100)}%` } as CSSProperties} />
  ) : (
    <span aria-hidden className={`mark ${e.phase === 'future' && !e.off ? 'open' : e.result}`} />
  )

/** A modal window. Closes on Escape, on the backdrop, and through onClose. */
export function Sheet({ label, wide, onClose, children }: { label: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  // Read while rendering: a field with autoFocus takes the focus before the effect runs
  const [opener] = useState(() => document.activeElement)
  useEffect(() => {
    const el = ref.current!
    if (!el.open) el.showModal()
    // Without this the browser outlines the first scrolling part
    if (!el.querySelector('input:focus')) el.focus()
    return () => {
      el.close()
      const at = document.activeElement
      if (!opener || opener === document.body || (at && at !== document.body && !el.contains(at))) return
      const back = opener.isConnected ? opener : document.querySelector('main')
      if (back instanceof HTMLElement) back.focus({ preventScroll: true })
    }
  }, [opener])
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-label={label}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onPointerDown={(e) => {
        // The form's own margin is the dialog too: only a press outside its box is the backdrop
        const r = ref.current!.getBoundingClientRect()
        if (e.target === ref.current && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)) onClose()
      }}
    >
      {children}
    </dialog>
  )
}

export function Stepper({ value, less, more, onLess, onMore, label }: { value: string; less?: boolean; more?: boolean; onLess: () => void; onMore: () => void; label: [string, string] }) {
  return (
    <div className="stepper">
      <button type="button" aria-label={label[0]} disabled={less} onClick={onLess}>−</button>
      <output>{value}</output>
      <button type="button" aria-label={label[1]} disabled={more} onClick={onMore}>+</button>
    </div>
  )
}

export function Choice<T extends string>({ name, value, options, onChange }: { name: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={name} className="choice">
      {options.map(([v, text]) => (
        <label key={v}>
          <input type="radio" name={name} checked={value === v} onChange={() => onChange(v)} />
          <span>{text}</span>
        </label>
      ))}
    </div>
  )
}

export function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)} />
}

/** A button that opens a short list; "…" unless it has a label. */
export function Menu({ items, label }: { items: [string, () => void][]; label?: string }) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const close = () => {
    setOpen(false)
    ref.current?.querySelector('button')?.focus()
  }
  useEffect(() => {
    if (!open) return
    ref.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus()
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent) {
        if (e.key === 'Escape') close()
      } else if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', away)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', away)
    }
  }, [open])
  return (
    <div className="menu" ref={ref}>
      <button type="button" className={`btn quiet ${label ? '' : 'dots'}`} aria-label={label ?? 'More'} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>{label ?? '…'}</button>
      {open && (
        <div role="menu">
          {items.map(([text, run]) => (
            <button
              key={text}
              type="button"
              role="menuitem"
              onClick={() => {
                close()
                run()
              }}
            >
              {text}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/** Horizontal swipes by touch only; `moved` stops the tap that follows a swipe. */
export function useSwipe(onSwipe: (dir: 'left' | 'right') => void, follow = false) {
  const start = useRef<{ x: number; id: number } | null>(null)
  const moved = useRef(false)
  const [dx, setDx] = useState(0)
  const end = () => {
    start.current = null
    setDx(0)
  }
  return {
    dx,
    props: {
      onPointerDown: (e: React.PointerEvent) => {
        moved.current = false
        start.current = e.pointerType === 'mouse' ? null : { x: e.clientX, id: e.pointerId }
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (!start.current) return
        const d = e.clientX - start.current.x
        if (Math.abs(d) > 10) {
          moved.current = true
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.setPointerCapture(e.pointerId)
        }
        if (follow && moved.current) setDx(Math.max(-120, Math.min(120, d)))
      },
      onPointerUp: (e: React.PointerEvent) => {
        if (!start.current) return
        const d = e.clientX - start.current.x
        end()
        if (Math.abs(d) > 70) onSwipe(d > 0 ? 'right' : 'left')
      },
      onPointerCancel: end,
      onClickCapture: (e: React.MouseEvent) => {
        if (moved.current) {
          e.preventDefault()
          e.stopPropagation()
          moved.current = false
        }
      },
    },
  }
}
