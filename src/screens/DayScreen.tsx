import { useEffect, useMemo, useRef } from 'react'
import { CalendarClock, CalendarDays, ChevronLeft, ChevronRight, ClipboardCheck, Clock, Flag, Gauge, ListChecks, Plane, Thermometer } from 'lucide-react'
import { FACET_BY_ID } from '../lib/facets'
import { useDayView, useStore } from '../store/AppStore'
import { addDays, dayTypeOf, fmtTime, fromKey, toKey, weekStartOf } from '../lib/time'
import { summarizeWeek } from '../lib/stats'
import { TEMPLATE_LABELS } from '../data/defaults'
import { WeekBar } from '../components/WeekBar'
import { ModeTiles } from '../components/DayControls'
import { CareStrip, EssentialsStrip } from '../components/HabitStrips'
import { CatchUpCard } from '../components/CatchUpCard'
import { Timeline } from '../components/Timeline'
import { DayFacets, NowNext, ReflectionCard } from '../components/DayPanels'
import { Card, Kbd, PageHeader, Panel, SectionHead, cx } from '../components/ui'
import { Welcome } from '../components/Welcome'
import { DietCard } from '../components/DietCard'
import { SectionNav } from '../components/SectionNav'
import { BackupNudge } from '../components/Backup'
import type { DayMode } from '../types'

const isTyping = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null
  return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
}

export function DayScreen({
  now,
  date,
  setDate,
  reviewDue,
  onOpenReview,
}: {
  now: Date
  date: string
  setDate: (d: string) => void
  reviewDue: string | null
  onOpenReview: (ws: string) => void
}) {
  const { data, setDayMode, setPlan } = useStore()
  const today = toKey(now)
  const isToday = date === today
  const future = date > today
  const maxDate = addDays(today, 30) // plan up to a month ahead
  const week = useMemo(() => summarizeWeek(data, weekStartOf(date), today), [data, date, today])
  const { day, blocks, isPreview, template } = useDayView(date)
  // Slide the new day in from the side you moved towards
  const prevDate = useRef(date)
  const slide = date === prevDate.current ? '' : date > prevDate.current ? 'animate-from-right' : 'animate-from-left'
  useEffect(() => {
    prevDate.current = date
  }, [date])
  const yesterday = addDays(today, -1)
  const lastNightView = useDayView(yesterday)
  const lastNight = lastNightView.blocks
  const yesterdayFocus = data.days[addDays(today, -1)]?.reflection?.focus
  const priorities = data.weeks[weekStartOf(date)]?.plan?.priorities ?? []

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return
      const modes: Record<string, DayMode> = { c: 'ceiling', f: 'floor', m: 'miss' }
      const k = e.key.toLowerCase()
      if (modes[k]) {
        if (future) setPlan(date, data.days[date]?.plan === modes[k] ? undefined : modes[k])
        else if (data.days[date]?.mode !== modes[k]) setDayMode(date, modes[k])
      } else if (e.key === 'ArrowLeft') setDate(addDays(date, -1))
      else if (e.key === 'ArrowRight' && date < maxDate) setDate(addDays(date, 1))
      else if (k === 't') setDate(today)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [date, today, future, maxDate, data.days, setDayMode, setPlan, setDate])

  const title = isToday
    ? 'Today'
    : fromKey(date).toLocaleDateString(undefined, { weekday: 'long' })
  const fullDate = fromKey(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' })
  const away = Math.round((fromKey(date).getTime() - fromKey(today).getTime()) / 86_400_000)
  const relative = away === 1 ? 'Tomorrow' : away === -1 ? 'Yesterday' : away > 1 ? `In ${away} days` : away < -1 ? `${-away} days ago` : null

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            {title}
            {date < today && <span className="rounded-full bg-floor/15 px-2 py-0.5 text-xs font-semibold text-floor-ink">Editing past day</span>}
            {future && (
              <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand dark:bg-accent/15 dark:text-accent">
                <CalendarClock size={12} /> Planning ahead
              </span>
            )}
          </span>
        }
        sub={`${fullDate}${relative ? ` · ${relative}` : ''} • ${dayTypeOf(date) === 'weekend' ? 'Weekend' : 'Weekday'}`}
        right={
          <>
            <div className="flex items-center rounded-xl border border-slate-200 bg-white dark:border-night-line dark:bg-night-card">
              <button
                onClick={() => setDate(addDays(date, -1))}
                aria-label="Previous day"
                title="Previous day (←)"
                className="flex size-10 items-center justify-center rounded-l-xl text-slate-600 hover:bg-slate-100 hover:text-brand dark:hover:bg-night dark:hover:text-white"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                onClick={() => setDate(today)}
                disabled={isToday}
                title="Jump to today (T)"
                className="flex h-10 items-center gap-1.5 border-x border-slate-200 px-3 text-sm font-semibold text-brand disabled:text-slate-500 dark:border-night-line dark:text-white dark:disabled:text-slate-400"
              >
                <CalendarDays size={15} /> Today
              </button>
              <button
                onClick={() => setDate(addDays(date, 1))}
                disabled={date >= maxDate}
                aria-label="Next day"
                title="Next day (→)"
                className="flex size-10 items-center justify-center rounded-r-xl text-slate-600 hover:bg-slate-100 hover:text-brand disabled:opacity-30 dark:hover:bg-night dark:hover:text-white"
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <span className="ml-auto inline-flex h-11 items-center gap-1.5 rounded-xl bg-brand px-3 font-mono text-sm font-semibold tabular-nums text-white md:ml-0 dark:bg-night-card">
              <Clock size={14} className="text-accent" />
              {fmtTime(now)}
            </span>
          </>
        }
      />

      {isToday && <Welcome today={today} />}
      {isToday && <BackupNudge now={now} />}

      {reviewDue && isToday && (
        <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border-2 border-accent bg-accent/15 px-4 py-3">
          <ClipboardCheck size={20} className="text-brand dark:text-accent" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-brand dark:text-white">Weekly review due</p>
            <p className="text-xs text-slate-600 dark:text-slate-300">Week of {fromKey(reviewDue).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} • 10 minutes • Plan next week</p>
          </div>
          <button
            onClick={() => onOpenReview(reviewDue)}
            className="h-10 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-2 dark:bg-accent dark:text-brand"
          >
            Start review
          </button>
        </div>
      )}

      <WeekBar week={week} targets={data.settings.targets} selected={date} onSelect={setDate} />
      <SectionNav key={`nav-${date}`} future={future} />

      <div key={`day-${date}`} className={cx(slide, 'mt-4 flex flex-col gap-5 md:mt-5 lg:grid lg:grid-cols-[minmax(360px,420px)_minmax(0,1fr)] lg:gap-6')}>
        {/* Left: decide + habits + reflect (phone: interleaved via order-*) */}
        <div className="contents lg:flex lg:flex-col lg:gap-5">
          <div className="order-3 empty:hidden lg:order-none">
          {priorities.length > 0 && (
            <Card>
              <div className="mb-2.5 flex items-center gap-2">
                <Flag size={15} className="text-amber-600 dark:text-accent" />
                <h2 className="text-[15px] font-semibold text-brand dark:text-white">Week Priorities</h2>
                <span className="text-xs text-slate-600 dark:text-slate-400">From your review</span>
              </div>
              <ul className="flex flex-col gap-2">
                {priorities.map((p) => {
                  const f = FACET_BY_ID[p.facet]
                  return (
                    <li key={p.facet} className="flex items-center gap-2.5 text-sm">
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-lg" style={{ background: `${f.color}1A`, color: f.color }}>
                        <f.Icon size={14} />
                      </span>
                      <span className="font-semibold text-brand dark:text-white">{f.label}</span>
                      {p.note && <span className="truncate text-slate-600 dark:text-slate-400">• {p.note}</span>}
                    </li>
                  )
                })}
              </ul>
            </Card>
          )}
          </div>
          <div className="order-2 empty:hidden lg:order-none">
          <Card className="scroll-mt-6">
            <SectionHead
              id="mode-card"
              icon={<Gauge size={17} />}
              title={future ? 'Plan this day' : `How did ${isToday ? 'today' : 'this day'} go?`}
              sub={future ? 'Pick the mode this day will be' : 'Ceiling • Floor • Miss'}
              right={
                <span className="hidden items-center gap-1 text-[11px] text-slate-600 dark:text-slate-400 lg:flex">
                  <Kbd>C</Kbd> <Kbd>F</Kbd> <Kbd>M</Kbd>
                </span>
              }
            />
            <ModeTiles date={date} day={day} future={future} />
          </Card>
          </div>

          <div id={future ? undefined : 'habits-card'} className="order-6 empty:hidden lg:order-none">
          {future ? (
            <Card className="flex items-start gap-3">
              <CalendarClock size={18} className="mt-0.5 shrink-0 text-brand dark:text-accent" />
              <div className="text-sm">
                <p className="font-semibold text-brand dark:text-white">Planned days</p>
                <p className="text-slate-600 dark:text-slate-400">Count in the week forecast • Apply on the day • Tick blocks then</p>
              </div>
            </Card>
          ) : (
            <Card className="flex scroll-mt-6 flex-col gap-4">
              <EssentialsStrip date={date} now={now} live={isToday} />
              <CareStrip date={date} />
            </Card>
          )}
          </div>
          {!future && (
            <div id="diet-card" role="region" aria-label="Diet" className="order-6 scroll-mt-6 lg:order-none">
              <DietCard date={date} now={now} live={isToday} />
            </div>
          )}

          <div className="order-7 empty:hidden lg:order-none">
          <DayFacets day={day} blocks={blocks} future={future} />
          </div>
          <div className="order-8 empty:hidden lg:order-none">
          {!future && (
            <div id="checkin-card">
              <ReflectionCard key={date} date={date} day={day} />
            </div>
          )}
          </div>
        </div>

        {/* Right: live focus + timeline */}
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
          <div className="order-1 empty:hidden lg:order-none">
          {isToday && day?.off ? (
            <section aria-label="Now and next" className="flex items-center gap-3 rounded-2xl bg-brand p-4 text-white shadow-lg shadow-brand/20 dark:bg-brand-2">
              {day.off === 'travel' ? <Plane size={20} className="shrink-0 text-accent" /> : <Thermometer size={20} className="shrink-0 text-accent" />}
              <div className="min-w-0">
                <h2 className="text-lg font-bold">{day.off === 'travel' ? 'Travel day' : 'Sick day'} • Routine paused</h2>
                <p className="text-sm text-white/70">No nudges • Doesn't count against your week • Tick anything you still did</p>
              </div>
            </section>
          ) : isToday && <NowNext blocks={blocks} now={now} focus={yesterdayFocus} lastNight={lastNight} lastNightDate={yesterday} lastNightDay={lastNightView.day} />}
          </div>
          <div className="order-4 empty:hidden lg:order-none">
          {isToday && !day?.off && <CatchUpCard key={date} date={date} day={day} blocks={blocks} now={now} />}
          </div>
          <div className="order-5 empty:hidden lg:order-none">
          <Panel className="scroll-mt-6" label="Timeline section">
          <div id="timeline-card">
            <SectionHead
              icon={<ListChecks size={17} />}
              title="Timeline"
              sub={
                <span className={cx(isPreview && !day?.custom ? 'font-semibold text-floor-ink' : '')}>
                  {day?.custom
                    ? `Your own plan • ${blocks.length} blocks`
                    : future
                      ? day?.plan && template
                        ? `${TEMPLATE_LABELS[template]} • Planned • ${blocks.length} blocks`
                        : 'Ceiling preview • Pick a plan'
                      : isPreview || !template
                        ? 'Ceiling preview • Pick a mode to lock it'
                        : `${TEMPLATE_LABELS[template]} • ${blocks.length} blocks`}
                </span>
              }
            />
            <Timeline key={date} date={date} day={day} blocks={blocks} now={now} live={isToday} readOnly={future} />
            <p className="mt-3 px-1 text-center text-[11px] text-slate-600 dark:text-slate-400">
              {future ? 'Ticks unlock on the day' : 'Tick ✓ for done and ✕ for missed • Swipe on a phone • Unticked counts as not done'}
            </p>
          </div>
          </Panel>
          </div>
        </div>
      </div>
    </>
  )
}
