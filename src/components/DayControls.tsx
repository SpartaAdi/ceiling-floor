import { ArrowDownToLine, ArrowUpToLine, CalendarClock, Check, CircleSlash, Plane, Repeat2, RotateCcw, Thermometer } from 'lucide-react'
import type { DayLog, DayMode, OffDay } from '../types'
import { blockScore } from '../lib/stats'
import { addDays, templateFor } from '../lib/time'
import { useStore } from '../store/AppStore'
import { Kbd, cx } from './ui'

const TILES: Record<
  DayMode,
  { label: string; sub: string; key: string; Icon: typeof Check; idle: string; active: string; planned: string }
> = {
  ceiling: {
    label: 'Ceiling',
    sub: 'Full plan',
    key: 'C',
    Icon: ArrowUpToLine,
    idle: 'border-ceiling/40 bg-ceiling/5 text-ceiling-ink hover:border-ceiling hover:bg-ceiling/10',
    active: 'border-ceiling-solid bg-ceiling-solid text-white shadow-lg shadow-ceiling/30',
    planned: 'border-dashed border-ceiling bg-ceiling/15 text-ceiling-ink',
  },
  floor: {
    label: 'Floor',
    sub: 'Minimum day',
    key: 'F',
    Icon: ArrowDownToLine,
    idle: 'border-floor/40 bg-floor/5 text-floor-ink hover:border-floor hover:bg-floor/10',
    active: 'border-floor-solid bg-floor-solid text-white shadow-lg shadow-floor/30',
    planned: 'border-dashed border-floor bg-floor/15 text-floor-ink',
  },
  miss: {
    label: 'Miss',
    sub: 'Off-track',
    key: 'M',
    Icon: CircleSlash,
    idle: 'border-miss/40 bg-miss/5 text-miss-ink hover:border-miss hover:bg-miss/10',
    active: 'border-miss-solid bg-miss-solid text-white shadow-lg shadow-miss/30',
    planned: 'border-dashed border-miss bg-miss/15 text-miss-ink',
  },
}


const OFF: Record<OffDay, { label: string; Icon: typeof Plane }> = {
  travel: { label: 'Travel', Icon: Plane },
  sick: { label: 'Sick', Icon: Thermometer },
}

export function ModeTiles({ date, day, future = false, showKeys = true }: { date: string; day?: DayLog; future?: boolean; showKeys?: boolean }) {
  const { data, setDayMode, resetDay, setPlan, setDayOff, notify } = useStore()
  const score = blockScore(day)
  const mode = future ? day?.plan : day?.mode
  const off = day?.off
  const prevMode = data.days[addDays(date, -1)]?.mode
  return (
    <div>
      <div className={cx('grid grid-cols-3 gap-2.5 transition-opacity', off && 'opacity-50')} role="radiogroup" aria-label="Day mode">
        {(Object.keys(TILES) as DayMode[]).map((m) => {
          const t = TILES[m]
          const active = mode === m
          const blocks = m === 'miss' ? null : data.templates[templateFor(date, m)].length
          return (
            <button
              key={m}
              role="radio"
              aria-checked={active}
              aria-label={`${future ? 'Plan ' : ''}${t.label} • ${t.sub}${blocks !== null ? ` • ${blocks} blocks` : ''} • key ${t.key}`}
              onClick={() => (future ? setPlan(date, active ? undefined : m) : !active && setDayMode(date, m))}
              className={cx(
                'relative flex min-h-[96px] flex-col items-start justify-between rounded-2xl border-2 p-3 text-left transition-all active:scale-[0.98]',
                active ? (future ? t.planned : t.active) : t.idle,
              )}
            >
              <div className="flex w-full items-start justify-between">
                <span
                  className={cx(
                    'flex size-8 items-center justify-center rounded-lg',
                    active && !future ? 'bg-white/20' : 'bg-white dark:bg-night',
                  )}
                >
                  {active ? future ? <CalendarClock size={18} strokeWidth={2.4} /> : <Check size={18} strokeWidth={3} /> : <t.Icon size={18} strokeWidth={2.4} />}
                </span>
                {active && future ? (
                  <span className="rounded-full bg-white px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider dark:bg-night">Planned</span>
                ) : (
                  showKeys && (
                    <span className="hidden md:block">
                      <Kbd className={active ? 'border-white/40 bg-white/15 text-white' : ''}>{t.key}</Kbd>
                    </span>
                  )
                )}
              </div>
              <span>
                <span className="block text-base font-bold leading-tight">{t.label}</span>
                <span className={cx('block text-[11px] font-medium', active && !future ? 'text-white/85' : 'opacity-75')}>
                  {t.sub}
                  {blocks !== null && ` • ${blocks} blocks`}
                </span>
              </span>
            </button>
          )
        })}
      </div>
      <div className="mt-3 flex min-h-8 items-center justify-between gap-2 text-sm">
        {future ? (
          mode ? (
            <span className={cx('font-semibold', mode === 'ceiling' ? 'text-ceiling-ink' : mode === 'floor' ? 'text-floor-ink' : 'text-miss-ink')}>
              Planned {TILES[mode].label} • Applies on the day • Click again to clear
            </span>
          ) : (
            <span className="font-medium text-slate-600 dark:text-slate-400">No plan yet • Pick what this day will be</span>
          )
        ) : mode ? (
          <span className={cx('font-semibold', mode === 'ceiling' ? 'text-ceiling-ink' : mode === 'floor' ? 'text-floor-ink' : 'text-miss-ink')}>
            {TILES[mode].label} day • {score.done}/{score.total} blocks done
            {day?.plan === mode && <span className="font-medium opacity-70"> • as planned</span>}
          </span>
        ) : off ? null : prevMode ? (
          <button
            onClick={() => setDayMode(date, prevMode)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-brand hover:border-brand dark:border-night-line dark:bg-night dark:text-white dark:hover:border-accent"
          >
            <Repeat2 size={14} /> Same as yesterday • {TILES[prevMode].label}
          </button>
        ) : (
          <span className="font-medium text-slate-600 dark:text-slate-400">No mode yet • Pick how today went</span>
        )}
        {mode && !future && (
          <button
            onClick={() => resetDay(date)}
            className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 hover:text-brand dark:hover:bg-night dark:hover:text-white"
          >
            <RotateCcw size={12} /> Reset
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5 dark:border-night-line" role="group" aria-label="Day off">
        {off ? (
          <p className="min-w-0 flex-1 text-xs font-semibold text-brand dark:text-white">
            {OFF[off].label} day • Doesn't count against your week, streaks or diet
          </p>
        ) : (
          <span className="mr-1 text-xs text-slate-600 dark:text-slate-400">Not a usual day?</span>
        )}
        {(Object.keys(OFF) as OffDay[]).map((k) => {
          const O = OFF[k]
          const on = off === k
          return (
            <button
              key={k}
              aria-pressed={on}
              onClick={() => {
                setDayOff(date, on ? undefined : k)
                notify(on ? `${O.label} day cleared` : `${O.label} day • Week target adjusted`)
              }}
              className={cx(
                'inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold',
                on ? 'border-brand bg-brand text-white dark:border-accent dark:bg-accent dark:text-brand' : 'border-slate-200 text-slate-600 hover:border-slate-400 dark:border-night-line dark:text-slate-300',
              )}
            >
              <O.Icon size={13} /> {on ? `${O.label} • Undo` : O.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
