import { ChevronDown, ChevronUp, Eye, EyeOff, Pin, RotateCcw, Sparkles } from 'lucide-react'
import type { DashboardLayout, WidgetId } from '../types'
import { WIDGET_BY_ID, defaultLayout, move, toggleHidden, togglePin, type Placed } from '../lib/dashboardLayout'
import { BottomSheet, cx } from './ui'

/** Pin, reorder, hide and smart-order the dashboard widgets. Saves as you go. */
export function CustomizeSheet({
  layout,
  placed,
  onChange,
  onClose,
}: {
  layout: DashboardLayout
  placed: Placed[]
  onChange: (l: DashboardLayout | undefined) => void
  onClose: () => void
}) {
  const pinned = layout.order.filter((id) => layout.pinned.includes(id))
  const rest = layout.order.filter((id) => !layout.pinned.includes(id))
  const reason = (id: WidgetId) => placed.find((p) => p.id === id)?.reason

  const row = (id: WidgetId, group: WidgetId[]) => {
    const w = WIDGET_BY_ID[id]
    const isPinned = layout.pinned.includes(id)
    const hidden = layout.hidden.includes(id)
    const i = group.indexOf(id)
    const canUp = i > 0
    const canDown = i < group.length - 1
    return (
      <li key={id} className={cx('flex items-center gap-2 rounded-xl border px-2.5 py-2', hidden ? 'border-dashed border-slate-200 dark:border-night-line' : 'border-slate-200 bg-white dark:border-night-line dark:bg-night')}>
        <div className="flex flex-col">
          <button type="button" aria-label={`Move ${w.title} up`} disabled={!canUp || hidden} onClick={() => onChange(move(layout, id, -1))} className="flex h-6 min-h-6 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-25 dark:hover:bg-night-card">
            <ChevronUp size={16} />
          </button>
          <button type="button" aria-label={`Move ${w.title} down`} disabled={!canDown || hidden} onClick={() => onChange(move(layout, id, 1))} className="flex h-6 min-h-6 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 disabled:opacity-25 dark:hover:bg-night-card">
            <ChevronDown size={16} />
          </button>
        </div>
        <div className={cx('min-w-0 flex-1', hidden && 'opacity-50')}>
          <p className="truncate text-sm font-semibold text-brand dark:text-white">{w.title}</p>
          <p className="truncate text-xs text-slate-600 dark:text-slate-400">{reason(id) && layout.smart ? `Moved up • ${reason(id)}` : w.sub}</p>
        </div>
        <button
          type="button"
          aria-pressed={isPinned}
          aria-label={isPinned ? `Unpin ${w.title}` : `Pin ${w.title}`}
          onClick={() => onChange(togglePin(layout, id))}
          className={cx(
            'flex size-11 items-center justify-center rounded-xl transition-colors',
            isPinned ? 'bg-brand text-accent dark:bg-accent dark:text-brand' : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-night-card',
          )}
        >
          <Pin size={17} className={isPinned ? "fill-current" : undefined} />
        </button>
        <button
          type="button"
          aria-pressed={!hidden}
          aria-label={hidden ? `Show ${w.title}` : `Hide ${w.title}`}
          onClick={() => onChange(toggleHidden(layout, id))}
          className="flex size-11 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-night-card"
        >
          {hidden ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </li>
    )
  }

  return (
    <BottomSheet open onClose={onClose} title="Customize dashboard" sub="Pin what you check most • Hide what you don't" wide>
      <button
        type="button"
        role="switch"
        aria-checked={layout.smart}
        onClick={() => onChange({ ...layout, smart: !layout.smart })}
        className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-left dark:border-night-line dark:bg-night"
      >
        <Sparkles size={18} className="shrink-0 text-amber-600 dark:text-accent" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-brand dark:text-white">Smart order</span>
          <span className="block text-xs text-slate-600 dark:text-slate-400">Below your pins, goals behind and things to fix move up • Empty reports move down</span>
        </span>
        <span className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors', layout.smart ? 'bg-ceiling-solid' : 'bg-slate-300 dark:bg-night-line')} aria-hidden>
          <span className={cx('absolute top-0.5 size-6 rounded-full bg-white shadow transition-all', layout.smart ? 'left-[22px]' : 'left-0.5')} />
        </span>
      </button>

      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
        <Pin size={12} /> Pinned • Always on top
      </p>
      {pinned.length ? (
        <ul className="mb-4 flex flex-col gap-2" aria-label="Pinned widgets">
          {pinned.map((id) => row(id, pinned))}
        </ul>
      ) : (
        <p className="mb-4 rounded-xl border border-dashed border-slate-200 px-3 py-3 text-xs text-slate-600 dark:border-night-line dark:text-slate-400">Nothing pinned • Tap the pin on any widget below</p>
      )}

      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">{layout.smart ? 'Everything else • Smart order' : 'Everything else • Your order'}</p>
      <ul className="flex flex-col gap-2" aria-label="Other widgets">
        {rest.map((id) => row(id, rest))}
      </ul>

      <div className="mt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(undefined)}
          disabled={JSON.stringify(layout) === JSON.stringify(defaultLayout())}
          className="inline-flex h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:opacity-40 dark:text-slate-300 dark:hover:bg-night"
        >
          <RotateCcw size={15} /> Reset
        </button>
        <button type="button" onClick={onClose} className="ml-auto h-11 rounded-xl bg-brand px-6 text-sm font-bold text-white hover:bg-brand-2 dark:bg-accent dark:text-brand">
          Done
        </button>
      </div>
    </BottomSheet>
  )
}
