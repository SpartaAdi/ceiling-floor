import { useMemo, useState } from 'react'
import { Coffee, MoreHorizontal, Palmtree, Plane, Sparkles, Thermometer, Undo2 } from 'lucide-react'
import type { DayResult, OffDay, PassKind } from '../types'
import { RESULT_LABEL, fmtMin, rulesOf, scoreDay, type DayScore } from '../lib/score'
import { canUsePass, computeProgress } from '../lib/progress'
import { addDays, dayTypeOf, fmtLong } from '../lib/time'
import { useStore } from '../store/AppStore'
import { useNav } from '../nav'
import { BottomSheet, RESULT_META, Segmented, cx } from './ui'

/** Circular score, 0–100. */
export function ScoreRing({ value, tone, size = 76, label }: { value: number; tone: string; size?: number; label: string }) {
  const r = size / 2 - 5
  const c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} className="shrink-0 -rotate-90">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={6} className="stroke-slate-200 dark:stroke-night-line" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        strokeWidth={6}
        strokeLinecap="round"
        strokeDasharray={`${(Math.max(0, Math.min(100, value)) / 100) * c} ${c}`}
        className={cx('transition-[stroke-dasharray] duration-300', tone)}
      />
      <text x="50%" y="50%" dy="0.36em" textAnchor="middle" className="rotate-90 fill-ink text-lg font-semibold tabular-nums dark:fill-white" style={{ transformOrigin: 'center' }}>
        {value}
      </text>
    </svg>
  )
}

const RING_TONE: Record<DayResult, string> = { productive: 'stroke-ceiling', unproductive: 'stroke-floor', missed: 'stroke-miss' }

const OFF_META: Record<OffDay, { label: string; Icon: typeof Plane }> = {
  travel: { label: 'Travel day', Icon: Plane },
  sick: { label: 'Sick day', Icon: Thermometer },
}
const PASS_META: Record<PassKind, { label: string; sub: string; Icon: typeof Plane }> = {
  light: { label: 'Light day pass', sub: 'Light routine • Doesn’t count against score or streak', Icon: Coffee },
  break: { label: 'Break day', sub: 'Fully off • Streak frozen', Icon: Palmtree },
  cheat: { label: 'Cheat meal', sub: 'Going over your calories doesn’t count today', Icon: Sparkles },
}

/** One-line status under the ring. */
function headline(s: DayScore, isToday: boolean, threshold: number) {
  if (!s.logged && isToday) return { title: 'Day not started', sub: 'Tick blocks as you go • Your score builds up here' }
  if (isToday) {
    if (s.result === 'productive') return { title: 'On track for Productive', sub: 'Keep it up until the day ends' }
    const need = threshold - s.score
    const short = s.short[0]
    return {
      title: need > 0 ? `${need} points to Productive` : `${short.def.label} needs a little more`,
      sub: need > 0 ? `Productive at ${threshold}` : `Each area needs a third of its goal`,
    }
  }
  return { title: RESULT_LABEL[s.result], sub: s.overridden ? 'Changed by you' : s.result === 'missed' && !s.logged ? 'Nothing was ticked' : `Score ${s.score} • Productive at ${threshold}` }
}

/**
 * The day at a glance: score ring, the three scored areas against today's
 * goals, and the day's routine (usual or light). Tap for the full breakdown.
 */
export function ScoreCard({ date, today }: { date: string; today: string }) {
  const { data, setDayLight } = useStore()
  const [sheet, setSheet] = useState<'score' | 'options' | null>(null)
  const s = useMemo(() => scoreDay(data, date, today), [data, date, today])
  const day = data.days[date]
  const future = date > today
  const isToday = date === today
  const rules = rulesOf(data)
  const neutral = s.neutral
  const h = headline(s, isToday, rules.threshold)
  const type = dayTypeOf(date) === 'weekend' ? 'Weekend' : 'Weekday'

  const routine = (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <Segmented
          size="sm"
          value={day?.light ? 'light' : 'usual'}
          onChange={(v) => setDayLight(date, v === 'light')}
          options={[
            { value: 'usual', label: `${type} routine` },
            { value: 'light', label: 'Light day' },
          ]}
        />
      </div>
      <button
        onClick={() => setSheet('options')}
        aria-label="Day options"
        title="Passes • Travel • Sick"
        className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:border-slate-400 hover:text-ink dark:border-night-line dark:bg-night-card dark:text-slate-300"
      >
        <MoreHorizontal size={18} />
      </button>
    </div>
  )

  return (
    <section aria-label="Day score" className="animate-rise rounded-2xl border border-slate-200 bg-white p-4 dark:border-night-line dark:bg-night-card">
      {future ? (
        <div className="mb-3">
          <h2 className="text-base font-semibold text-ink dark:text-white">Plan this day</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">Pick the routine • Spend a pass if you've earned one</p>
        </div>
      ) : neutral ? (
        <NeutralHead date={date} onUndo={() => setSheet('options')} />
      ) : (
        <button onClick={() => setSheet('score')} aria-label={`Score ${s.score} • ${h.title} • Open breakdown`} className="-m-1 mb-2 flex w-[calc(100%+0.5rem)] items-center gap-4 rounded-xl p-1 text-left hover:bg-slate-50 dark:hover:bg-night">
          <ScoreRing value={s.score} tone={isToday && s.result !== 'productive' ? 'stroke-brand dark:stroke-accent' : RING_TONE[s.result]} label={`Day score ${s.score} of 100`} />
          <div className="min-w-0 flex-1">
            <p className={cx('text-base font-semibold', isToday ? 'text-ink dark:text-white' : RESULT_META[s.result].text)}>{h.title}</p>
            <p className="text-xs text-slate-600 dark:text-slate-400">{h.sub}</p>
            <ul className="mt-2.5 flex flex-col gap-1.5" aria-label="Scored areas">
              {s.areas.map((a) => (
                <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1 text-xs">
                  <span className="truncate font-medium text-ink dark:text-slate-100">{a.def.label}</span>
                  <span className="whitespace-nowrap text-right tabular-nums text-slate-600 dark:text-slate-400">
                    {a.goal ? `${fmtMin(a.done)}/${fmtMin(a.goal)}` : `${a.essDone}/${a.essTotal}`}
                  </span>
                  <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-night">
                    <span className="block h-full rounded-full" style={{ width: `${Math.round(a.score * 100)}%`, background: a.def.color }} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </button>
      )}
      {!neutral && routine}
      {sheet === 'score' && <ScoreSheet date={date} today={today} onClose={() => setSheet(null)} />}
      {sheet === 'options' && <DayOptionsSheet date={date} today={today} onClose={() => setSheet(null)} />}
    </section>
  )
}

function NeutralHead({ date, onUndo }: { date: string; onUndo: () => void }) {
  const { data } = useStore()
  const day = data.days[date]!
  const meta = day.off ? OFF_META[day.off] : PASS_META[day.pass!]
  return (
    <div className="flex items-center gap-3">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-night dark:text-slate-300">
        <meta.Icon size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-base font-semibold text-ink dark:text-white">{meta.label}</p>
        <p className="text-xs text-slate-600 dark:text-slate-400">Doesn't count for or against you • Streak kept</p>
      </div>
      <button onClick={onUndo} className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm font-medium text-ink hover:border-slate-400 dark:border-night-line dark:text-slate-100">
        <Undo2 size={15} /> Change
      </button>
    </div>
  )
}

/** Full breakdown of one day's score, the rule, and (for past days) changing the result. */
export function ScoreSheet({ date, today, onClose }: { date: string; today: string; onClose: () => void }) {
  const { data, setDayResult, notify } = useStore()
  const { go } = useNav()
  const s = scoreDay(data, date, today)
  const rules = rulesOf(data)
  const past = date < today
  return (
    <BottomSheet open onClose={onClose} title={`Day score • ${s.score}`} sub={`${fmtLong(date)} • ${past ? RESULT_LABEL[s.result] : 'So far today'}`}>
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-night-line dark:border-night-line dark:bg-night-card">
          {s.areas.map((a) => (
            <li key={a.id} className="flex items-center gap-3 px-3 py-2.5">
              <a.def.Icon size={16} style={{ color: a.def.color }} className="shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-ink dark:text-white">{a.def.label}</p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {a.goal ? `${fmtMin(a.done)} of ${fmtMin(a.goal)} goal` : 'No time goal'}
                  {a.essTotal ? ` • Essentials ${a.essDone}/${a.essTotal}` : ''} • Weight {a.weight}%
                </p>
              </div>
              <span className={cx('text-sm font-semibold tabular-nums', a.score + 1e-9 < rules.minShare ? 'text-miss-ink' : 'text-ink dark:text-white')}>{Math.round(a.score * 100)}%</span>
            </li>
          ))}
        </ul>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          Productive when the weighted score reaches {rules.threshold} and every area gets at least {Math.round(rules.minShare * 100)}% of its goal. Essentials make up a quarter of their area.
        </p>
        {(past || date === today) && (
          <div>
            <p className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-400">{past ? 'Not how it went? Change it' : 'Ending the day early? Set it now'}</p>
            <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Day result">
              {(Object.keys(RESULT_META) as DayResult[]).map((r) => {
                const active = s.result === r
                return (
                  <button
                    key={r}
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setDayResult(date, r === s.auto ? undefined : r)
                      notify(`${RESULT_LABEL[r]}${r === s.auto ? ' • automatic' : ' • changed'}`)
                    }}
                    className={cx(
                      'h-11 rounded-xl border text-sm font-medium',
                      active ? cx(RESULT_META[r].solid, 'border-transparent text-white') : 'border-slate-200 bg-white text-ink hover:border-slate-400 dark:border-night-line dark:bg-night-card dark:text-slate-100',
                    )}
                  >
                    {RESULT_META[r].label}
                  </button>
                )
              })}
            </div>
            {s.overridden && (
              <button onClick={() => setDayResult(date, undefined)} className="mt-2 text-sm font-medium text-brand underline-offset-2 hover:underline dark:text-accent">
                Back to automatic ({RESULT_LABEL[s.auto]})
              </button>
            )}
          </div>
        )}
        <button
          onClick={() => {
            onClose()
            go('settings')
          }}
          className="h-11 rounded-xl border border-slate-200 text-sm font-medium text-ink hover:border-slate-400 dark:border-night-line dark:text-slate-100"
        >
          Edit goals and weights
        </button>
      </div>
    </BottomSheet>
  )
}

/** Passes, travel and sick for a day. */
export function DayOptionsSheet({ date, today, onClose }: { date: string; today: string; onClose: () => void }) {
  const { data, setDayPass, setDayOff, notify } = useStore()
  const p = useMemo(() => computeProgress(data, today), [data, today])
  const day = data.days[date]
  const choose = (fn: () => void, msg: string) => {
    fn()
    notify(msg)
    onClose()
  }
  const rows: { key: string; label: string; sub: string; Icon: typeof Plane; on: boolean; disabled?: boolean; onClick: () => void }[] = [
    ...(['light', 'break', 'cheat'] as PassKind[]).map((k) => {
      const on = day?.pass === k
      const ok = on || canUsePass(p, k, date, today)
      const left = k === 'light' ? `${p.light} left` : k === 'break' ? `${p.breakDays} left${p.breakUntil ? ` • by ${fmtLong(p.breakUntil)}` : ''}` : p.cheatUntil ? `Until ${fmtLong(p.cheatUntil)}` : 'Earn it: Eat right 6 of 7 days'
      return {
        key: k,
        label: PASS_META[k].label,
        sub: on ? `${PASS_META[k].sub} • Tap to give it back` : ok ? `${PASS_META[k].sub} • ${left}` : k === 'cheat' ? left : k === 'light' ? 'Earn one with 5 productive days in a row' : 'Earn it: 3 weeks in a row with 5+ productive days',
        Icon: PASS_META[k].Icon,
        on,
        disabled: !ok || !!day?.off,
        onClick: () => choose(() => setDayPass(date, on ? undefined : k), on ? `${PASS_META[k].label} given back` : `${PASS_META[k].label} used`),
      }
    }),
    ...(['travel', 'sick'] as OffDay[]).map((k) => {
      const on = day?.off === k
      return {
        key: k,
        label: OFF_META[k].label,
        sub: on ? 'Tap to undo' : "Doesn't count for or against you",
        Icon: OFF_META[k].Icon,
        on,
        onClick: () => choose(() => setDayOff(date, on ? undefined : k), on ? `${OFF_META[k].label} cleared` : `${OFF_META[k].label} • Week target adjusted`),
      }
    }),
  ]
  return (
    <BottomSheet open onClose={onClose} title="Day options" sub={`${fmtLong(date)} • Passes you've earned • Days that don't count`}>
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <li key={r.key}>
            <button
              onClick={r.onClick}
              disabled={r.disabled}
              aria-pressed={r.on}
              className={cx(
                'flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left disabled:opacity-50',
                r.on ? 'border-brand bg-brand/5 dark:border-accent dark:bg-accent/10' : 'border-slate-200 bg-white hover:border-slate-400 dark:border-night-line dark:bg-night-card',
              )}
            >
              <r.Icon size={18} className={cx('shrink-0', ['light', 'break', 'cheat'].includes(r.key) && !r.disabled ? 'text-xp-ink' : 'text-slate-600 dark:text-slate-300')} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium text-ink dark:text-white">{r.label}</span>
                <span className="block text-xs text-slate-600 dark:text-slate-400">{r.sub}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {date < addDays(today, -1) && <p className="mt-3 text-xs text-slate-600 dark:text-slate-400">Passes work on yesterday, today and days ahead.</p>}
    </BottomSheet>
  )
}
