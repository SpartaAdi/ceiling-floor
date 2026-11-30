import type { DashboardLayout, WidgetId } from '../types'

export type WidgetSize = 'full' | 'half' | 'third'

export const WIDGETS: { id: WidgetId; title: string; sub: string; size: WidgetSize }[] = [
  { id: 'kpis', title: 'Headline numbers', sub: 'Life Score • Growth hours • Ceiling rate • Streaks', size: 'full' },
  { id: 'facets', title: 'Life Facets', sub: 'Hours vs target per area', size: 'full' },
  { id: 'goals', title: 'Goals', sub: 'Progress this period', size: 'full' },
  { id: 'calendar', title: 'Calendar', sub: 'Ceiling • Floor • Miss per day', size: 'half' },
  { id: 'habits', title: 'Habit grid', sub: 'Daily essentials per day', size: 'half' },
  { id: 'insights', title: 'Insights', sub: "What's working • What needs attention", size: 'half' },
  { id: 'patterns', title: 'What lifts your energy', sub: 'Habits and blocks that go with better days', size: 'half' },
  { id: 'trend', title: 'Growth Hours trend', sub: 'Last 8 weeks', size: 'half' },
  { id: 'weekday', title: 'By weekday', sub: 'Completion per day of week', size: 'third' },
  { id: 'mix', title: 'Day mix', sub: 'Ceiling vs Floor vs Miss', size: 'third' },
  { id: 'wins', title: 'Recent wins', sub: 'From your check-ins', size: 'third' },
  { id: 'blocks', title: 'Block Report', sub: 'Strongest and most-missed blocks', size: 'full' },
]

export const WIDGET_BY_ID = Object.fromEntries(WIDGETS.map((w) => [w.id, w])) as Record<WidgetId, (typeof WIDGETS)[number]>
const IDS = WIDGETS.map((w) => w.id)

export const defaultLayout = (): DashboardLayout => ({ order: [...IDS], pinned: ['kpis'], hidden: [], smart: true })

/** Saved layout made safe: unknown ids dropped, widgets added in later versions appended. */
export function resolveLayout(saved?: DashboardLayout): DashboardLayout {
  if (!saved) return defaultLayout()
  const known = (l: WidgetId[] | undefined) => (l ?? []).filter((id, i, a) => IDS.includes(id) && a.indexOf(id) === i)
  const order = known(saved.order)
  for (const id of IDS) if (!order.includes(id)) order.push(id)
  return { order, pinned: known(saved.pinned), hidden: known(saved.hidden), smart: saved.smart !== false }
}

/** How urgent a widget is right now: > 0 floats it up (with a reason), < 0 sinks it (no data yet). */
export type Signals = Partial<Record<WidgetId, { score: number; reason?: string }>>

export interface Placed {
  id: WidgetId
  pinned: boolean
  /** Why smart order moved it up, e.g. "2 goals need attention" */
  reason?: string
}

/** Pinned first (in your order), then the rest — by urgency when smart order is on. */
export function arrange(layout: DashboardLayout, signals: Signals): Placed[] {
  const visible = layout.order.filter((id) => !layout.hidden.includes(id))
  const pinned = visible.filter((id) => layout.pinned.includes(id))
  const rest = visible.filter((id) => !layout.pinned.includes(id))
  const score = (id: WidgetId) => signals[id]?.score ?? 0
  const ranked = layout.smart ? rest.map((id, i) => ({ id, i })).sort((a, b) => score(b.id) - score(a.id) || a.i - b.i).map((x) => x.id) : rest
  return [
    ...pinned.map((id) => ({ id, pinned: true })),
    ...ranked.map((id) => ({
      id,
      pinned: false,
      reason: layout.smart && score(id) > 0 && ranked.indexOf(id) < rest.indexOf(id) ? signals[id]?.reason : undefined,
    })),
  ]
}

/** Move a widget one step up or down among its own group (pinned or not), skipping hidden ones. */
export function move(layout: DashboardLayout, id: WidgetId, dir: -1 | 1): DashboardLayout {
  const order = [...layout.order]
  const from = order.indexOf(id)
  const pinned = layout.pinned.includes(id)
  const peer = (x: WidgetId) => layout.pinned.includes(x) === pinned && !layout.hidden.includes(x)
  let to = from + dir
  while (to >= 0 && to < order.length && !peer(order[to])) to += dir
  if (from < 0 || to < 0 || to >= order.length) return layout
  ;[order[from], order[to]] = [order[to], order[from]]
  return { ...layout, order }
}

export function togglePin(layout: DashboardLayout, id: WidgetId): DashboardLayout {
  const on = layout.pinned.includes(id)
  return {
    ...layout,
    pinned: on ? layout.pinned.filter((x) => x !== id) : [...layout.pinned, id],
    hidden: layout.hidden.filter((x) => x !== id),
    // A newly pinned widget joins the end of the pinned group
    order: on ? layout.order : [...layout.order.filter((x) => x !== id && layout.pinned.includes(x)), id, ...layout.order.filter((x) => x !== id && !layout.pinned.includes(x))],
  }
}

export function toggleHidden(layout: DashboardLayout, id: WidgetId): DashboardLayout {
  const hidden = layout.hidden.includes(id)
  return {
    ...layout,
    hidden: hidden ? layout.hidden.filter((x) => x !== id) : [...layout.hidden, id],
    pinned: hidden ? layout.pinned : layout.pinned.filter((x) => x !== id),
  }
}
