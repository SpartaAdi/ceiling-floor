import { useMemo, useState } from 'react'
import { CalendarOff, Check, ChevronRight, Coffee, Palmtree, Sparkles, Undo2 } from 'lucide-react'
import type { DayResult, OffDay, PassKind } from '../types'
import { RESULT_LABEL, fmtMin, rulesOf, scoreDay, type AreaScore, type DayScore } from '../lib/score'
import { BONUS_XP, STREAK_FOR_PASS, canUsePass, computeProgress, dayBonus } from '../lib/progress'
import { addDays, fmtLong } from '../lib/time'
import { useStore } from '../store/AppStore'
import { useNav } from '../nav'
import { BottomSheet, RESULT_META, cx } from './ui'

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

const OFF_META: Record<OffDay, { label: string; Icon: typeof Coffee }> = {
  off: { label: "Doesn't count", Icon: CalendarOff },
}
const PASS_META: Record<PassKind, { label: string; sub: string; Icon: typeof Coffee }> = {
  light: { label: 'Light day pass', sub: 'A tired day • Doesn’t count • Streak kept', Icon: Coffee },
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
 * goals, and Day options. Tap for the full breakdown.
 */
export function ScoreCard({ date, today }: { date: string; today: string }) {
  const { data } = useStore()
  const [sheet, setSheet] = useState<'score' | 'options' | null>(null)
  const s = useMemo(() => scoreDay(data, date, today), [data, date, today])
  const future = date > today
  const isToday = date === today
  const rules = rulesOf(data)
  const neutral = s.neutral
  const h = headline(s, isToday, rules.threshold)
  const p = useMemo(() => computeProgress(data, today), [data, today])
  const earned = [p.light && `${p.light} light pass${p.light > 1 ? 'es' : ''}`, p.breakDays && `${p.breakDays} break day${p.breakDays > 1 ? 's' : ''}`, p.cheatUntil && 'a cheat meal'].filter(Boolean)

  const options = (
    <button
      onClick={() => setSheet('options')}
      aria-label="Day options"
      className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left hover:border-slate-400 dark:border-night-line dark:bg-night-card"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-ink dark:text-white">Day options</span>
        <span className="block truncate text-xs text-slate-600 dark:text-slate-400">{earned.length ? `You have ${earned.join(', ')}` : 'Passes you earn • Days that don’t count'}</span>
      </span>
      <ChevronRight size={16} className="shrink-0 text-slate-500" aria-hidden />
    </button>
  )

  return (
    <section aria-label="Day score" className="animate-rise rounded-2xl border border-slate-200 bg-white p-4 dark:border-night-line dark:bg-night-card">
      {future ? (
        <div className="mb-3">
          <h2 className="text-base font-semibold text-ink dark:text-white">Plan this day</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">Your usual routine • Spend a pass if you've earned one</p>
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
                    {a.goal ? `${fmtMin(a.done)}/${fmtMin(a.goal)}` : `${a.points}/${a.max} pts`}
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
      {!neutral && options}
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

const pct = (x: number) => `${Math.round(x * 100)}%`

/** Where the day's points came from, area by area, and what wasn't earned. */
function PointsBreakdown({ s, minShare }: { s: DayScore; minShare: number }) {
  const lost = s.areas.filter((a) => a.points < a.max)
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 dark:bg-night">
        <span className="text-sm font-semibold text-ink dark:text-white">{s.score} of 100 points</span>
        <span className="text-xs tabular-nums text-slate-600 dark:text-slate-400">
          {lost.length ? `${100 - s.score} not earned` : 'Every point earned'}
        </span>
      </div>
      <ul className="flex flex-col divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-night-line dark:border-night-line dark:bg-night-card" aria-label="Points by area">
        {s.areas.map((a) => (
          <AreaRow key={a.id} a={a} minShare={minShare} today={s.provisional} />
        ))}
      </ul>
    </div>
  )
}

function AreaRow({ a, minShare, today }: { a: AreaScore; minShare: number; today: boolean }) {
  const short = a.score + 1e-9 < minShare
  const missing = a.max - a.points
  return (
    <li className="flex flex-col gap-1.5 px-3 py-2.5">
      <div className="flex items-center gap-2">
        <a.def.Icon size={16} style={{ color: a.def.color }} className="shrink-0" aria-hidden />
        <p className="min-w-0 flex-1 truncate text-sm font-medium text-ink dark:text-white">{a.def.label}</p>
        <span className="text-sm font-semibold tabular-nums text-ink dark:text-white">
          +{a.points}
          <span className="font-normal text-slate-600 dark:text-slate-400"> of {a.max}</span>
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-night">
        <span className="block h-full rounded-full" style={{ width: pct(a.score), background: a.def.color }} />
      </div>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-0.5 text-xs text-slate-600 dark:text-slate-400">
        {a.goal > 0 && (
          <>
            <dt>Time • {fmtMin(a.done)} of {fmtMin(a.goal)}{a.done > a.goal ? ' • extra time adds nothing' : ''}</dt>
            <dd className="text-right tabular-nums">+{a.timePoints}</dd>
          </>
        )}
        {a.essTotal > 0 && (
          <>
            <dt>Essentials • {a.items.filter((x) => x.credit >= 1).length} of {a.essTotal} done</dt>
            <dd className="text-right tabular-nums">+{a.essPoints}</dd>
          </>
        )}
        {missing > 0 && (
          <>
            <dt className={cx(short && 'font-medium text-miss-ink')}>{short ? (a.points === 0 ? `${today ? 'Not started yet' : 'Skipped'} • holds back Productive` : `Under ${pct(minShare)} of its goal • holds back Productive`) : 'Not earned'}</dt>
            <dd className={cx('text-right tabular-nums', short && 'font-medium text-miss-ink')}>−{missing}</dd>
          </>
        )}
      </dl>
      {a.essTotal > 0 && (
        <ul className="flex flex-wrap gap-1" aria-label={`${a.def.label} essentials`}>
          {a.items.map((x) => (
            <li
              key={x.id}
              className={cx(
                'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]',
                x.credit >= 1 ? 'border-transparent bg-ceiling-solid/15 text-ceiling-ink' : 'border-slate-200 text-slate-600 dark:border-night-line dark:text-slate-400',
              )}
            >
              {x.credit >= 1 && <Check size={11} strokeWidth={3} aria-hidden />}
              {x.label}
              {x.credit < 1 && (x.note || x.credit > 0) && <span className="tabular-nums">{x.note ?? pct(x.credit)}</span>}
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

/** Completion bonuses (paid as XP, not day-score points). */
function BonusLine({ date, neutral }: { date: string; neutral: boolean }) {
  const { data } = useStore()
  if (neutral) return null
  const b = dayBonus(data, date)
  return (
    <div className="rounded-xl border border-dashed border-slate-300 px-3 py-2 text-xs text-slate-600 dark:border-night-line dark:text-slate-400">
      <p className="font-medium text-ink dark:text-white">{b.xp ? `Bonus +${b.xp} XP` : 'Bonus XP'}</p>
      <p>
        {b.xp
          ? b.parts.map((x) => `${x.label} +${x.xp}`).join(' • ')
          : `Every essential +${BONUS_XP.essentials} • Whole diet on plan +${BONUS_XP.diet} • Water target +${BONUS_XP.water}`}
      </p>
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
        <PointsBreakdown s={s} minShare={rules.minShare} />
        <BonusLine date={date} neutral={!!s.neutral} />
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          Productive at {rules.threshold} points, with every area at {Math.round(rules.minShare * 100)}% of its goal or more. Time counts up to the goal, so extra hours in one area can't make up for a skipped one. Essentials are a quarter of their area: meals on plan and glasses of water count bit by bit.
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

/** Passes, and marking a day that doesn't count (travel, sick, a planned day out). */
export function DayOptionsSheet({ date, today, onClose }: { date: string; today: string; onClose: () => void }) {
  const { data, setDayPass, setDayOff, notify } = useStore()
  const p = useMemo(() => computeProgress(data, today), [data, today])
  const day = data.days[date]
  const choose = (fn: () => void, msg: string) => {
    fn()
    notify(msg)
    onClose()
  }
  const rows: { key: string; label: string; sub: string; Icon: typeof Coffee; on: boolean; disabled?: boolean; onClick: () => void }[] = [
    ...(['light', 'break', 'cheat'] as PassKind[]).map((k) => {
      const on = day?.pass === k
      const ok = on || canUsePass(p, k, date, today)
      const left = k === 'light' ? `${p.light} left` : k === 'break' ? `${p.breakDays} left${p.breakUntil ? ` • by ${fmtLong(p.breakUntil)}` : ''}` : p.cheatUntil ? `Until ${fmtLong(p.cheatUntil)}` : 'Earn it: Eat right 6 of 7 days'
      return {
        key: k,
        label: PASS_META[k].label,
        sub: on ? `${PASS_META[k].sub} • Tap to give it back` : ok ? `${PASS_META[k].sub} • ${left}` : k === 'cheat' ? left : k === 'light' ? `Earn one with ${STREAK_FOR_PASS} productive days in a row` : 'Earn it: 3 green weeks in a row',
        Icon: PASS_META[k].Icon,
        on,
        disabled: !ok || !!day?.off,
        onClick: () => choose(() => setDayPass(date, on ? undefined : k), on ? `${PASS_META[k].label} given back` : `${PASS_META[k].label} used`),
      }
    }),
    (() => {
      const on = !!day?.off
      return {
        key: 'off',
        label: "Doesn't count",
        sub: on ? 'Tap to undo' : 'Travel, sick or a day out • Not for or against you',
        Icon: CalendarOff,
        on,
        onClick: () => choose(() => setDayOff(date, on ? undefined : 'off'), on ? 'Day counts again' : "Day doesn't count • Week target adjusted"),
      }
    })(),
  ]
  return (
    <BottomSheet open onClose={onClose} title="Day options" sub={`${fmtLong(date)} • Passes • Days that don't count`}>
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
