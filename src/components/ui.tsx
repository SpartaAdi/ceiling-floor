import { useEffect, useId, useState, type ReactNode } from 'react'
import { ChevronDown, Search, X } from 'lucide-react'
import { useNav } from '../nav'
import type { DayResult } from '../types'
import { to12 } from '../lib/time'

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

/** Day results: colour + icon + word, never colour alone. */
export const RESULT_META: Record<DayResult, { label: string; short: string; text: string; bg: string; solid: string; soft: string; dot: string; border: string; hex: string }> = {
  productive: { label: 'Productive', short: 'Productive', text: 'text-ceiling-ink', bg: 'bg-ceiling', solid: 'bg-ceiling-solid', soft: 'bg-ceiling/10', dot: 'bg-ceiling', border: 'border-ceiling', hex: '#16A34A' },
  unproductive: { label: 'Not productive', short: 'Not prod.', text: 'text-floor-ink', bg: 'bg-floor', solid: 'bg-floor-solid', soft: 'bg-floor/10', dot: 'bg-floor', border: 'border-floor', hex: '#D97706' },
  missed: { label: 'Missed', short: 'Missed', text: 'text-miss-ink', bg: 'bg-miss', solid: 'bg-miss-solid', soft: 'bg-miss/10', dot: 'bg-miss', border: 'border-miss', hex: '#DC2626' },
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={cx(
        'animate-rise rounded-2xl border border-slate-200 bg-white p-4 dark:border-night-line dark:bg-night-card',
        className,
      )}
    >
      {children}
    </section>
  )
}

/** One header style for every Today / Dashboard / Review section: icon chip, title, short line, optional action. */
export function SectionHead({ icon, title, sub, right, id }: { icon: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode; id?: string }) {
  return (
    <div id={id} className="mb-3 flex items-center gap-2">
      <span className="flex shrink-0 text-slate-500 dark:text-slate-400 [&>svg]:size-4" aria-hidden>
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-semibold leading-tight text-ink dark:text-white">{title}</h2>
        {sub && <p className="truncate text-xs text-slate-600 dark:text-slate-400">{sub}</p>}
      </div>
      {right}
    </div>
  )
}

/** A tinted panel that groups tiles/rows into one clearly separate section. */
export function Panel({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <section aria-label={label} className={cx('animate-rise', className)}>
      {children}
    </section>
  )
}

export function CardTitle({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="mb-3 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-ink dark:text-white">{title}</h2>
        {sub && <p className="truncate text-xs text-slate-600 dark:text-slate-400">{sub}</p>}
      </div>
      {right}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  size = 'md',
  colorFor,
}: {
  value: T | undefined
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  size?: 'sm' | 'md'
  colorFor?: (v: T) => string
}) {
  return (
    <div
      role="radiogroup"
      className="flex gap-1 rounded-xl border border-slate-200 bg-slate-100 p-0.5 dark:border-night-line dark:bg-night"
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.value)}
            className={cx(
              'flex-1 rounded-lg font-semibold transition-all',
              size === 'md' ? 'min-h-11 text-sm' : 'min-h-11 whitespace-nowrap px-2 text-xs',
              active
                ? cx(colorFor ? colorFor(o.value) : 'bg-white text-ink ring-1 ring-slate-200 dark:bg-night-line dark:text-white dark:ring-0')
                : 'text-slate-600 hover:text-brand dark:text-slate-400 dark:hover:text-white',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function BottomSheet({
  open,
  onClose,
  title,
  sub,
  children,
  wide = false,
}: {
  open: boolean
  onClose: () => void
  title: string
  sub?: string
  children: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <button aria-label="Close" className="animate-fade absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className={cx('animate-sheet md:animate-fade relative flex max-h-[88dvh] w-full flex-col', wide ? 'max-w-[760px]' : 'max-w-[560px]', 'rounded-t-2xl border border-slate-200 bg-paper pb-safe shadow-[0_16px_48px_-12px_rgba(28,25,23,0.25)] md:rounded-2xl dark:border-night-line dark:bg-night')}>
        <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-slate-300 md:hidden dark:bg-night-line" />
        <div className="flex items-center justify-between gap-3 px-4 pb-2 pt-3">
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold text-ink dark:text-white">{title}</h3>
            {sub && <p className="truncate text-xs text-slate-600 dark:text-slate-400">{sub}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex size-11 shrink-0 items-center justify-center rounded-full text-slate-600 hover:bg-slate-200 dark:hover:bg-night-card"
          >
            <X size={20} />
          </button>
        </div>
        <div className="overflow-y-auto px-4 pb-6">{children}</div>
      </div>
    </div>
  )
}

export function Toast({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(9.5rem+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4 md:bottom-8 md:left-60" role="status" aria-live="polite">
      <div className="animate-fade rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white shadow-[0_8px_24px_-8px_rgba(28,25,23,0.35)] dark:bg-slate-100 dark:text-slate-900">
        {message}
      </div>
    </div>
  )
}

export function StatusDot({ result, size = 'size-2.5' }: { result?: DayResult; size?: string }) {
  return <span className={cx('inline-block rounded-full', size, result ? RESULT_META[result].dot : 'bg-slate-300 dark:bg-night-line')} />
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      className={cx(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 px-1 font-mono text-[11px] font-semibold text-slate-600 dark:border-night-line dark:bg-night dark:text-slate-400',
        className,
      )}
    >
      {children}
    </kbd>
  )
}

/** Phone: search sits top-right of every page (⌘K on desktop). */
function SearchButton() {
  const { search } = useNav()
  return (
    <button
      onClick={search}
      aria-label="Search"
      className="absolute right-0 top-0 flex size-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 md:hidden dark:border-night-line dark:bg-night-card dark:text-slate-300"
    >
      <Search size={18} />
    </button>
  )
}

export function PageHeader({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <header className="relative mb-4 flex flex-wrap items-end justify-between gap-3 md:mb-5">
      <SearchButton />
      <div className="min-w-0 max-md:pr-12">
        <h1 className="text-2xl font-semibold tracking-tight text-ink dark:text-white">{title}</h1>
        {sub && <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-400">{sub}</p>}
      </div>
      {right && <div className="flex w-full flex-wrap items-center gap-2 md:w-auto">{right}</div>}
    </header>
  )
}

export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cx('mb-2 text-xs font-medium text-slate-600 dark:text-slate-400', className)}>{children}</p>
}

/** 12-hour time with a smaller AM/PM, e.g. 9:30<sub>PM</sub>. Pass `end` for block end times. */
export function Time12({ hhmm, end = false, className }: { hhmm: string; end?: boolean; className?: string }) {
  const t = to12(hhmm, end)
  return (
    <span className={cx('whitespace-nowrap tabular-nums', className)}>
      {t.time}
      <span className="ml-0.5 text-[0.72em] font-semibold opacity-70">{t.period}</span>
    </span>
  )
}

/** Toolkit 4.4: never a dead end — icon, benefit headline, a tip, and a next step. */
export function EmptyState({
  icon,
  title,
  tip,
  action,
  compact = false,
}: {
  icon: ReactNode
  title: string
  tip: string
  action?: { label: string; onClick: () => void }
  compact?: boolean
}) {
  return (
    <div className={cx('flex flex-col items-center text-center', compact ? 'py-3' : 'py-8')}>
      <span className="flex size-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-600 dark:bg-night dark:text-slate-400">{icon}</span>
      <p className="mt-3 text-base font-semibold text-ink dark:text-white">{title}</p>
      <p className="mt-1 max-w-xs text-sm leading-relaxed text-slate-600 dark:text-slate-400">{tip}</p>
      {action && (
        <button
          onClick={action.onClick}
          className="mt-4 inline-flex h-11 items-center gap-1.5 rounded-xl bg-brand px-5 text-sm font-semibold text-white hover:bg-brand-2 dark:bg-accent dark:text-brand"
        >
          {action.label}
        </button>
      )}
    </div>
  )
}

/** A folded section: title + one-line summary; opens in place. */
export function Fold({ title, summary, children, defaultOpen = false }: { title: string; summary?: ReactNode; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  return (
    <section className="rounded-2xl border border-slate-200 bg-white dark:border-night-line dark:bg-night-card">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls={id} className="flex min-h-14 w-full items-center gap-3 rounded-2xl px-4 py-2 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold text-ink dark:text-white">{title}</span>
          {summary && <span className="block truncate text-xs text-slate-600 dark:text-slate-400">{summary}</span>}
        </span>
        <ChevronDown size={18} className={cx('shrink-0 text-slate-500 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div id={id} className="border-t border-slate-200 p-4 dark:border-night-line">
          {children}
        </div>
      )}
    </section>
  )
}
