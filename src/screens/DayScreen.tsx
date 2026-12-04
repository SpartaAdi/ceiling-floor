import { useEffect, useMemo, useRef, useState } from 'react'
import { CalendarClock, ChevronDown, ChevronLeft, ChevronRight, Flag, Plane, Thermometer } from 'lucide-react'
import { FACET_BY_ID } from '../lib/facets'
import { useDayView, useStore } from '../store/AppStore'
import { addDays, dayTypeOf, fromKey, toKey, weekStartOf } from '../lib/time'
import { summarizeWeek } from '../lib/stats'
import { TEMPLATE_LABELS } from '../data/defaults'
import { WeekBar } from '../components/WeekBar'
import { CareStrip, EssentialsStrip } from '../components/HabitStrips'
import { CatchUpCard } from '../components/CatchUpCard'
import { Timeline } from '../components/Timeline'
import { DayFacets, NowNext, PROMPTS, ReflectionCard } from '../components/DayPanels'
import { Card, PageHeader, cx } from '../components/ui'
import { Welcome } from '../components/Welcome'
import { DietCard } from '../components/DietCard'
import { BackupNudge } from '../components/Backup'
import { ScoreCard } from '../components/ScoreCard'
import { LevelPill, MorningCard } from '../components/Progress'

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
  const { data, setDayLight } = useStore()
  const today = toKey(now)
  const isToday = date === today
  const future = date > today
  const maxDate = addDays(today, 30) // plan up to a month ahead
  const week = useMemo(() => summarizeWeek(data, weekStartOf(date), today), [data, date, today])
  const { day, blocks, template } = useDayView(date)
  // Slide the new day in from the side you moved towards
  const prevDate = useRef(date)
  const slide = date === prevDate.current ? '' : date > prevDate.current ? 'animate-from-right' : 'animate-from-left'
  useEffect(() => {
    prevDate.current = date
  }, [date])
  const yesterday = addDays(today, -1)
  const lastNightView = useDayView(yesterday)
  const yesterdayFocus = data.days[yesterday]?.reflection?.focus
  const priorities = data.weeks[weekStartOf(date)]?.plan?.priorities ?? []
  const [more, setMore] = useState(false)

  // Desktop keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.toLowerCase()
      if (k === 'l') setDayLight(date, !data.days[date]?.light)
      else if (e.key === 'ArrowLeft') setDate(addDays(date, -1))
      else if (e.key === 'ArrowRight' && date < maxDate) setDate(addDays(date, 1))
      else if (k === 't') setDate(today)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [date, today, maxDate, data.days, setDayLight, setDate])

  const title = isToday ? 'Today' : fromKey(date).toLocaleDateString(undefined, { weekday: 'long' })
  const fullDate = fromKey(date).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'long' })
  const away = Math.round((fromKey(date).getTime() - fromKey(today).getTime()) / 86_400_000)
  const relative = away === 1 ? 'Tomorrow' : away === -1 ? 'Yesterday' : away > 1 ? `In ${away} days` : away < -1 ? `${-away} days ago` : null
  const reflections = PROMPTS.filter((p) => day?.reflection?.[p.key]).length

  return (
    <>
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            {title}
            {future && (
              <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-night-card dark:text-slate-300">
                <CalendarClock size={12} /> Planning
              </span>
            )}
          </span>
        }
        sub={`${fullDate}${relative ? ` • ${relative}` : ''}`}
        right={
          <>
            <div className="flex items-center rounded-xl border border-slate-200 bg-white dark:border-night-line dark:bg-night-card">
              <button
                onClick={() => setDate(addDays(date, -1))}
                aria-label="Previous day"
                title="Previous day (←)"
                className="flex size-11 items-center justify-center rounded-l-xl text-slate-600 hover:bg-slate-100 hover:text-ink dark:hover:bg-night dark:hover:text-white"
              >
                <ChevronLeft size={18} />
              </button>
              <button
                onClick={() => setDate(today)}
                disabled={isToday}
                title="Jump to today (T)"
                className="flex h-11 items-center border-x border-slate-200 px-3 text-sm font-medium text-ink disabled:text-slate-500 dark:border-night-line dark:text-white dark:disabled:text-slate-400"
              >
                Today
              </button>
              <button
                onClick={() => setDate(addDays(date, 1))}
                disabled={date >= maxDate}
                aria-label="Next day"
                title="Next day (→)"
                className="flex size-11 items-center justify-center rounded-r-xl text-slate-600 hover:bg-slate-100 hover:text-ink disabled:opacity-30 dark:hover:bg-night dark:hover:text-white"
              >
                <ChevronRight size={18} />
              </button>
            </div>
            <LevelPill today={today} className="ml-auto md:ml-0" />
          </>
        }
      />

      <div className="flex flex-col gap-4">
        {isToday && <Welcome today={today} />}
        {isToday && <MorningCard today={today} />}
        {isToday && <BackupNudge now={now} />}
        {reviewDue && isToday && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-night-line dark:bg-night-card">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink dark:text-white">Weekly review due</p>
              <p className="text-xs text-slate-600 dark:text-slate-400">Week of {fromKey(reviewDue).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} • About 10 minutes</p>
            </div>
            <button onClick={() => onOpenReview(reviewDue)} className="h-11 rounded-xl border border-slate-200 px-4 text-sm font-medium text-ink hover:border-slate-400 dark:border-night-line dark:text-white">
              Start review
            </button>
          </div>
        )}
        <WeekBar week={week} selected={date} onSelect={setDate} />
      </div>

      <div key={`day-${date}`} className={cx(slide, 'mt-4 flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(360px,420px)_minmax(0,1fr)] lg:gap-6')}>
        {/* Left: score, essentials, diet, more (phone: interleaved via order-*) */}
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          <div className="order-2 lg:order-none">
            <ScoreCard date={date} today={today} />
          </div>

          {!future && (
            <div id="habits-card" className="order-5 scroll-mt-6 lg:order-none">
              <Card className="flex flex-col gap-4">
                <EssentialsStrip date={date} now={now} live={isToday} />
                <CareStrip date={date} />
              </Card>
            </div>
          )}
          {!future && (
            <div id="diet-card" role="region" aria-label="Diet" className="order-6 scroll-mt-6 lg:order-none">
              <DietCard date={date} now={now} live={isToday} />
            </div>
          )}

          <div className="order-7 lg:order-none">
            <button
              onClick={() => setMore((v) => !v)}
              aria-expanded={more}
              className="flex min-h-12 w-full items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 text-left dark:border-night-line dark:bg-night-card"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink dark:text-white">{future ? 'Planned time' : 'Check-in and time invested'}</span>
                <span className="block truncate text-xs text-slate-600 dark:text-slate-400">
                  {future ? 'What this plan gives each area' : `Reflection ${reflections}/${PROMPTS.length}${day?.energy ? ` • Energy ${day.energy}/5` : ''}${priorities.length ? ' • Week priorities' : ''}`}
                </span>
              </span>
              <ChevronDown size={18} className={cx('shrink-0 text-slate-500 transition-transform', more && 'rotate-180')} />
            </button>
            {more && (
              <div className="mt-3 flex flex-col gap-4">
                {priorities.length > 0 && (
                  <Card>
                    <div className="mb-2.5 flex items-center gap-2">
                      <Flag size={15} className="text-slate-500" />
                      <h2 className="text-base font-semibold text-ink dark:text-white">Week priorities</h2>
                    </div>
                    <ul className="flex flex-col gap-2">
                      {priorities.map((p) => {
                        const f = FACET_BY_ID[p.facet]
                        if (!f) return null
                        return (
                          <li key={p.facet} className="flex items-center gap-2.5 text-sm">
                            <f.Icon size={15} style={{ color: f.color }} className="shrink-0" />
                            <span className="font-medium text-ink dark:text-white">{f.label}</span>
                            {p.note && <span className="truncate text-slate-600 dark:text-slate-400">• {p.note}</span>}
                          </li>
                        )
                      })}
                    </ul>
                  </Card>
                )}
                {!future && (
                  <div id="checkin-card">
                    <ReflectionCard key={date} date={date} day={day} />
                  </div>
                )}
                <DayFacets day={day} blocks={blocks} future={future} />
              </div>
            )}
          </div>
        </div>

        {/* Right: live focus + timeline */}
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-4">
          {isToday && (
            <div className="order-1 lg:order-none">
              {day?.off ? (
                <section aria-label="Now and next" className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-night-line dark:bg-night-card">
                  {day.off === 'travel' ? <Plane size={20} className="shrink-0 text-slate-500" /> : <Thermometer size={20} className="shrink-0 text-slate-500" />}
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-ink dark:text-white">{day.off === 'travel' ? 'Travel day' : 'Sick day'} • Routine paused</h2>
                    <p className="text-sm text-slate-600 dark:text-slate-400">No nudges • Tick anything you still did</p>
                  </div>
                </section>
              ) : (
                <NowNext blocks={blocks} now={now} focus={yesterdayFocus} lastNight={lastNightView.blocks} lastNightDate={yesterday} lastNightDay={lastNightView.day} />
              )}
            </div>
          )}
          {isToday && !day?.off && (
            <div className="order-3 empty:hidden lg:order-none">
              <CatchUpCard key={date} date={date} day={day} blocks={blocks} now={now} />
            </div>
          )}
          <div className="order-4 lg:order-none">
            <section id="timeline-card" aria-label="Timeline section" className="scroll-mt-6">
              <div className="mb-2 flex items-baseline justify-between gap-2 px-1">
                <h2 className="text-base font-semibold text-ink dark:text-white">Timeline</h2>
                <span className="truncate text-xs text-slate-600 dark:text-slate-400">
                  {day?.custom ? `Your own plan • ${blocks.length} blocks` : `${template ? TEMPLATE_LABELS[template] : dayTypeOf(date) === 'weekend' ? 'Weekend' : 'Weekday'} • ${blocks.length} blocks`}
                </span>
              </div>
              <Timeline key={date} date={date} day={day} blocks={blocks} now={now} live={isToday} readOnly={future} />
            </section>
          </div>
        </div>
      </div>
    </>
  )
}
