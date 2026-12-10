import { useMemo, useState } from 'react'
import { Check, ChevronDown, Coffee, Flame, Palmtree, ShieldCheck, Sparkles, TrendingDown, Trophy } from 'lucide-react'
import type { DayResult } from '../types'
import { BONUS_XP, STREAK_FOR_PASS, STREAK_XP, computeProgress, streakXp, todayXp, type Progress, type ProgressEvent } from '../lib/progress'
import { RESULT_LABEL, rulesOf, scoreDay } from '../lib/score'
import { addDays, fmtLong } from '../lib/time'
import { useStore } from '../store/AppStore'
import { BottomSheet, RESULT_META, cx } from './ui'

export function useProgress(today: string) {
  const { data } = useStore()
  return useMemo(() => computeProgress(data, today), [data, today])
}

/** Small level pill with an XP bar and your streak. Opens the Progress sheet. */
export function LevelPill({ today, className }: { today: string; className?: string }) {
  const p = useProgress(today)
  const [open, setOpen] = useState(false)
  const pct = Math.round(((p.xp - p.levelFrom) / (p.levelTo - p.levelFrom)) * 100)
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label={`Level ${p.level} • ${p.xp} XP • ${p.streak} day streak • Open progress`}
        className={cx('inline-flex h-11 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 hover:border-slate-400 dark:border-night-line dark:bg-night-card', className)}
      >
        <span className="flex size-6 items-center justify-center rounded-md bg-xp text-xs font-semibold tabular-nums text-slate-900">{p.level}</span>
        <span className="flex flex-col items-start gap-1">
          <span className="text-xs font-medium leading-none tabular-nums text-ink dark:text-white">{p.xp} XP</span>
          <span className="block h-1 w-14 overflow-hidden rounded-full bg-slate-200 dark:bg-night-line">
            <span className="block h-full rounded-full bg-xp" style={{ width: `${pct}%` }} />
          </span>
        </span>
        {p.streak >= 2 && (
          <span className="inline-flex items-center gap-0.5 text-xs font-medium tabular-nums text-floor-ink">
            <Flame size={13} aria-hidden /> {p.streak}
          </span>
        )}
      </button>
      {open && <ProgressSheet today={today} p={p} onClose={() => setOpen(false)} />}
    </>
  )
}

const EVENT_ICON: Partial<Record<ProgressEvent['kind'], typeof Trophy>> = {
  'level-up': Trophy,
  'level-down': TrendingDown,
  light: Coffee,
  break: Palmtree,
  cheat: Sparkles,
  grace: ShieldCheck,
}

function ProgressSheet({ today, p, onClose }: { today: string; p: Progress; onClose: () => void }) {
  const { data } = useStore()
  const [how, setHow] = useState(false)
  const toNext = p.levelTo - p.xp
  const xpToday = todayXp(data, today, p.streak)
  const nextDay = streakXp(p.streak + 1)
  const events = p.events.filter((e) => e.kind !== 'xp').slice(0, 8)
  return (
    <BottomSheet open onClose={onClose} title="Your progress" sub={`Level ${p.level} • ${p.streak ? `${p.streak} productive day${p.streak > 1 ? 's' : ''} in a row` : 'Start a streak today'}`}>
      <div className="flex flex-col gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-night-line dark:bg-night-card">
          <div className="flex items-end justify-between">
            <p className="text-3xl font-semibold tabular-nums text-ink dark:text-white">
              {p.xp}
              <span className="ml-1 text-sm font-medium text-slate-600 dark:text-slate-400">XP</span>
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">{toNext} XP to level {p.level + 1}</p>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-night">
            <div className="h-full rounded-full bg-xp" style={{ width: `${((p.xp - p.levelFrom) / (p.levelTo - p.levelFrom)) * 100}%` }} />
          </div>
          {xpToday > 0 && <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">Today adds +{xpToday} XP if it ends this way.</p>}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Stat Icon={Flame} label="Productive streak" value={`${p.streak}`} sub={`Next one +${nextDay} XP • Best ${p.best}`} />
          <Stat Icon={ShieldCheck} label="Grace miss" value={`${p.graceLeft}`} sub="1 a month • Saves your streak" />
          <Stat Icon={Coffee} label="Light day passes" value={`${p.light}`} sub={`Every ${STREAK_FOR_PASS} productive days in a row`} />
          <Stat Icon={Palmtree} label="Break days" value={`${p.breakDays}`} sub={p.breakUntil ? `Use by ${fmtLong(p.breakUntil)}` : '3 green weeks in a row'} />
        </div>
        {p.cheatUntil && (
          <p className="flex items-center gap-2 rounded-xl bg-xp/15 px-3 py-2 text-sm text-ink dark:text-slate-100">
            <Sparkles size={15} className="shrink-0 text-xp-ink" /> Cheat meal ready • Use it by {fmtLong(p.cheatUntil)} from Day options
          </p>
        )}

        {events.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-400">Recent</p>
            <ul className="flex flex-col gap-1.5">
              {events.map((e, i) => {
                const I = EVENT_ICON[e.kind] ?? Check
                return (
                  <li key={`${e.date}-${i}`} className="flex items-center gap-2 text-sm">
                    <I size={14} className={cx('shrink-0', e.kind === 'level-down' ? 'text-miss-ink' : 'text-xp-ink')} />
                    <span className="min-w-0 flex-1 truncate text-ink dark:text-slate-100">{e.text}</span>
                    <span className="shrink-0 text-xs text-slate-600 dark:text-slate-400">{fmtLong(e.date)}</span>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        <div>
          <p className="mb-2 text-xs font-medium text-slate-600 dark:text-slate-400">Last 7 days</p>
          <ul className="grid grid-cols-7 gap-1.5" aria-label="XP by day">
            {Array.from({ length: 7 }, (_, i) => addDays(today, i - 7)).map((k) => {
              const d = p.daily.find((x) => x.date === k)
              const r = d?.result
              return (
                <li key={k} className="flex flex-col items-center gap-1" aria-label={`${fmtLong(k)} • ${r ? (r === 'neutral' ? "Didn't count" : RESULT_LABEL[r as DayResult]) : 'Not tracked'} • ${d ? `${d.xp >= 0 ? '+' : ''}${d.xp} XP` : ''}`}>
                  <span className={cx('size-3 rounded-full', r && r !== 'neutral' ? RESULT_META[r].dot : 'bg-slate-200 dark:bg-night-line')} />
                  <span className={cx('text-xs tabular-nums', d && d.xp < 0 ? 'text-miss-ink' : 'text-slate-600 dark:text-slate-400')}>{d ? `${d.xp > 0 ? '+' : ''}${d.xp}` : '–'}</span>
                </li>
              )
            })}
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-night-line">
          <button onClick={() => setHow((v) => !v)} aria-expanded={how} className="flex min-h-11 w-full items-center justify-between px-3 text-sm font-medium text-ink dark:text-white">
            How XP and rewards work
            <ChevronDown size={16} className={cx('transition-transform', how && 'rotate-180')} />
          </button>
          {how && (
            <ul className="flex flex-col gap-1.5 border-t border-slate-200 px-3 py-3 text-xs leading-relaxed text-slate-600 dark:border-night-line dark:text-slate-400">
              <li>Productive days pay more the longer your streak: {STREAK_XP.join(', ')} XP, then {STREAK_XP[STREAK_XP.length - 1]} a day.</li>
              <li>Not productive: +2 XP, because an honest log still counts. The streak starts again.</li>
              <li>Missed: −10 XP and the streak starts again. Levels can go down.</li>
              <li>Bonus on any day that isn't Missed: every essential done +{BONUS_XP.essentials}, the whole diet on plan +{BONUS_XP.diet}, your water target +{BONUS_XP.water}.</li>
              <li>One grace miss a month covers a missed day, so your streak survives.</li>
              <li>Days that don't count and pass days: no change, streak kept.</li>
              <li>{STREAK_FOR_PASS} productive days in a row earn a light day pass (hold up to 2). Use it on a tired day: it doesn't count, and your streak is kept.</li>
              <li>3 green weeks in a row earn 2 break days (use within 30 days).</li>
              <li>Eat right on 6 of 7 days earns a cheat meal for the next 3 days.</li>
            </ul>
          )}
        </div>
      </div>
    </BottomSheet>
  )
}

function Stat({ Icon, label, value, sub }: { Icon: typeof Flame; label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-night-line dark:bg-night-card">
      <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
        <Icon size={13} aria-hidden /> {label}
      </p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-ink dark:text-white">{value}</p>
      <p className="text-xs leading-snug text-slate-600 dark:text-slate-400">{sub}</p>
    </div>
  )
}

/**
 * Next morning: "Yesterday was Productive • 78". Agree, or change it. Any
 * reward earned yesterday is announced here once.
 */
export function MorningCard({ today }: { today: string }) {
  const { data, setDayResult, notify } = useStore()
  const p = useProgress(today)
  const y = addDays(today, -1)
  const day = data.days[y]
  const s = useMemo(() => scoreDay(data, y, today), [data, y, today])
  const [changing, setChanging] = useState(false)
  const started = p.daily.length > 0
  if (!started || day?.confirmed || s.neutral) return null
  const rewards = p.events.filter((e) => e.date === y && ['light', 'break', 'cheat', 'level-up', 'level-down', 'grace'].includes(e.kind))
  const meta = RESULT_META[s.result]
  const rules = rulesOf(data)
  return (
    <section aria-label="Yesterday" className="animate-rise rounded-2xl border border-slate-200 bg-white p-4 dark:border-night-line dark:bg-night-card">
      <div className="flex items-center gap-3">
        <span className={cx('size-2.5 shrink-0 rounded-full', meta.dot)} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-base font-semibold text-ink dark:text-white">
            Yesterday was <span className={meta.text}>{meta.label.toLowerCase()}</span>
          </p>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {s.logged ? `Score ${s.score} • Productive at ${rules.threshold}` : 'Nothing was ticked • You can still fill it in'}
          </p>
        </div>
      </div>
      {rewards.length > 0 && (
        <ul className="mt-3 flex flex-col gap-1.5">
          {rewards.map((e, i) => (
            <li key={i} className={cx('rounded-xl px-3 py-2 text-sm', e.kind === 'level-down' ? 'bg-miss/10 text-miss-ink' : 'bg-xp/15 text-ink dark:text-slate-100')}>
              {i === 0 && e.kind !== 'level-down' ? '🎉 ' : ''}
              {e.text}
            </li>
          ))}
        </ul>
      )}
      {changing ? (
        <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Yesterday's result">
          {(Object.keys(RESULT_META) as DayResult[]).map((r) => (
            <button
              key={r}
              role="radio"
              aria-checked={s.result === r}
              onClick={() => {
                setDayResult(y, r === s.auto ? undefined : r)
                notify(`Yesterday • ${RESULT_LABEL[r]}`)
              }}
              className="h-11 rounded-xl border border-slate-200 bg-white text-sm font-medium text-ink hover:border-slate-400 dark:border-night-line dark:bg-night-card dark:text-slate-100"
            >
              {RESULT_META[r].label}
            </button>
          ))}
        </div>
      ) : (
        <div className="mt-3 flex gap-2">
          <button onClick={() => setDayResult(y, undefined)} className="h-11 flex-1 rounded-xl bg-brand text-sm font-semibold text-white hover:bg-brand-2 dark:bg-accent dark:text-brand">
            Agree
          </button>
          <button onClick={() => setChanging(true)} className="h-11 flex-1 rounded-xl border border-slate-200 text-sm font-medium text-ink hover:border-slate-400 dark:border-night-line dark:text-slate-100">
            Change
          </button>
        </div>
      )}
    </section>
  )
}
