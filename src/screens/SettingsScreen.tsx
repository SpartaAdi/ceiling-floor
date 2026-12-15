import { isLogged } from '../lib/score'
import { useRef, useState, type ReactNode } from 'react'
import { ChevronDown, CloudUpload, Database, Download, FlaskConical, Minus, Monitor, Moon, Plus, Sun, Trash2, Upload } from 'lucide-react'
import type { AppData, LifeArea, Targets, Theme } from '../types'
import { useStore } from '../store/AppStore'
import { exportJSON, importJSON } from '../services/storageService'
import { Card, CardTitle, PageHeader, Segmented, cx } from '../components/ui'
import { FACETS, FACET_BY_ID, areaGoal, defaultLifeAreas, plannedMinutes } from '../lib/facets'
import { DEFAULT_RULES, fmtMin, rulesOf } from '../lib/score'
import { SyncCard } from '../components/SyncCard'
import { backupAge, useBackup } from '../components/Backup'

function Stepper({
  label,
  sub,
  value,
  onChange,
  tone = 'text-ink dark:text-white',
  min = 0,
  max = 7,
  step = 1,
  format = (n: number) => String(n),
  name,
  compact,
}: {
  /** Tighter row for nested lists */
  compact?: boolean
  /** Accessible name for the +/- buttons when the visible label is short */
  name?: string
  label: string
  sub: ReactNode
  value: number
  onChange: (n: number) => void
  tone?: string
  min?: number
  max?: number
  step?: number
  format?: (n: number) => string
}) {
  return (
    <div className={cx('flex items-center justify-between gap-3', compact ? 'min-h-12 py-0.5' : 'min-h-14 py-1')}>
      <div className="min-w-0">
        <p className={cx('text-sm font-medium', tone)}>{label}</p>
        <p className="text-xs text-slate-600 dark:text-slate-400">{sub}</p>
      </div>
      <div className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 p-0.5 dark:border-night-line">
        <button
          aria-label={`Decrease ${name ?? label}`}
          disabled={value <= min}
          onClick={() => onChange(Math.max(min, value - step))}
          className="flex size-11 items-center justify-center rounded-lg text-ink hover:bg-slate-100 disabled:opacity-30 dark:text-white dark:hover:bg-night"
        >
          <Minus size={16} />
        </button>
        <span className="min-w-12 text-center text-sm font-semibold tabular-nums text-ink dark:text-white">{format(value)}</span>
        <button
          aria-label={`Increase ${name ?? label}`}
          disabled={value >= max}
          onClick={() => onChange(Math.min(max, value + step))}
          className="flex size-11 items-center justify-center rounded-lg text-ink hover:bg-slate-100 disabled:opacity-30 dark:text-white dark:hover:bg-night"
        >
          <Plus size={16} />
        </button>
      </div>
    </div>
  )
}

function ActionButton({
  icon,
  label,
  sub,
  onClick,
  danger,
}: {
  icon: ReactNode
  label: string
  sub: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      onClick={onClick}
      className={cx(
        'flex min-h-14 w-full items-center gap-3 rounded-xl px-3 text-left transition-colors',
        danger ? 'bg-miss/10 text-miss-ink hover:bg-miss/15' : 'bg-slate-50 text-brand hover:bg-slate-100 dark:bg-night dark:text-white dark:hover:bg-night-line',
      )}
    >
      <span className="shrink-0">{icon}</span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold">{label}</span>
        <span className={cx('block truncate text-xs', danger ? 'text-miss-ink' : 'text-slate-600 dark:text-slate-400')}>{sub}</span>
      </span>
    </button>
  )
}

export function SettingsScreen() {
  const { data, setTargets, setTheme, replaceAll, loadDemo, removeDemo, clearAll, notify, markBackedUp } = useStore()
  const backup = useBackup()
  const t = data.settings.targets
  const fileRef = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<AppData | null>(null)
  const [armed, setArmed] = useState<string | null>(null)

  const confirm = (id: string, action: () => void) => {
    if (armed === id) {
      action()
      setArmed(null)
    } else {
      setArmed(id)
      window.setTimeout(() => setArmed((a) => (a === id ? null : a)), 3000)
    }
  }

  const upd = (patch: Partial<Targets>) => setTargets({ ...t, ...patch })
  const hasDemo = Object.values(data.days).some((d) => d.demo)
  const loggedDays = Object.values(data.days).filter(isLogged).length

  return (
    <>
      <PageHeader title="Settings" sub="Weekly target, day score, backup and theme" />

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
        <div className="flex flex-col gap-5">
        <Card>
          <CardTitle title="Weekly target" sub="What makes a green week" />
          <div className="divide-y divide-slate-200 dark:divide-night-line">
            <Stepper label="Productive days" sub="Needed for a green week" value={t.ceiling} onChange={(n) => upd({ ceiling: n })} />
            <Stepper label="Missed days allowed" sub="Before the week turns amber" value={t.miss} onChange={(n) => upd({ miss: n })} />
          </div>
        </Card>

        <DayScoreCard />
        </div>

        <div className="flex flex-col gap-5">
        <SyncCard />
        <Card>
          <CardTitle title="Theme" sub="Light • Dark • System" />
          <Segmented<Theme>
            value={data.settings.theme}
            onChange={setTheme}
            options={[
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
              { value: 'system', label: 'System' },
            ]}
          />
          <div className="mt-2 flex justify-around text-slate-600 dark:text-slate-400" aria-hidden>
            <Sun size={14} />
            <Moon size={14} />
            <Monitor size={14} />
          </div>
        </Card>

        <Card>
          <CardTitle title="Backup" sub={`${loggedDays} logged day${loggedDays === 1 ? "" : "s"} • Last backup ${backupAge(data.settings.lastBackupAt).toLowerCase()}`} right={<Database size={18} className="text-slate-400" />} />
          <div className="flex flex-col gap-2">
            <ActionButton
              icon={<CloudUpload size={18} />}
              label="Back up to iCloud or Drive"
              sub="Share sheet • Save to Files → iCloud Drive, or Google Drive • Weekly reminder on Today"
              onClick={backup.run}
            />
            <ActionButton
              icon={<Download size={18} />}
              label="Export JSON"
              sub="Download full backup"
              onClick={() => {
                exportJSON(data)
                markBackedUp()
                notify('Backup downloaded')
              }}
            />
            <ActionButton icon={<Upload size={18} />} label="Restore a backup" sub="Pick a backup file • from Files, iCloud Drive or Google Drive" onClick={() => fileRef.current?.click()} />
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f) return
                try {
                  setPending(await importJSON(f))
                } catch {
                  notify('Invalid backup file')
                }
              }}
            />
            {pending && (
              <div className="animate-fade rounded-xl border border-floor/40 bg-floor/10 p-3">
                <p className="text-sm font-semibold text-brand dark:text-white">Replace all data?</p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {Object.values(pending.days).filter((d) => isLogged(d)).length} logged days in file • Current data overwritten
                </p>
                <div className="mt-2 flex gap-2">
                  <button onClick={() => setPending(null)} className="min-h-11 flex-1 rounded-xl bg-white text-sm font-semibold text-slate-600 dark:bg-night-card dark:text-slate-300">
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      replaceAll(pending)
                      setPending(null)
                      notify('Backup restored')
                    }}
                    className="min-h-11 flex-1 rounded-xl bg-brand text-sm font-semibold text-white dark:bg-accent dark:text-brand"
                  >
                    Replace
                  </button>
                </div>
              </div>
            )}
          </div>
        </Card>

        <Card>
          <CardTitle title="Demo & Data" sub="Test the dashboard instantly" />
          <div className="flex flex-col gap-2">
            {hasDemo ? (
              <ActionButton
                icon={<FlaskConical size={18} />}
                label="Remove Demo Data"
                sub="Deletes demo days only"
                onClick={() => {
                  removeDemo()
                  notify('Demo data removed')
                }}
              />
            ) : (
              <ActionButton
                icon={<FlaskConical size={18} />}
                label="Load 6-Week Demo Data"
                sub="Fills the past 42 days • Overwrites them"
                onClick={() => {
                  loadDemo()
                  notify('6 weeks of demo data loaded')
                }}
              />
            )}
            <ActionButton
              danger
              icon={<Trash2 size={18} />}
              label={armed === 'clear' ? 'Tap again to confirm' : 'Clear All Data'}
              sub="Logs, templates & settings • Synced devices too • Can't undo"
              onClick={() =>
                confirm('clear', () => {
                  clearAll()
                  notify('All data cleared')
                })
              }
            />
          </div>
        </Card>

        </div>
        <p className="pb-2 text-center text-xs text-slate-600 dark:text-slate-400">
          Routine tracker • v2.0 • Local-first
        </p>
      </div>
    </>
  )
}

/** Day score rules, and each area's weight and daily goal (weekday / weekend). */
function DayScoreCard() {
  const { data, setScoring, saveLifeAreas } = useStore()
  const rules = rulesOf(data)
  const areas: LifeArea[] = data.settings.lifeAreas ?? defaultLifeAreas()
  const shown = FACETS.filter((f) => f.metric === 'hours')
  const totalW = shown.reduce((a, f) => a + f.weight, 0)
  const patch = (id: string, p: Partial<LifeArea>) => saveLifeAreas(areas.map((a) => (a.id === id ? { ...a, ...p } : a)))
  const setGoal = (id: string, type: 'weekday' | 'weekend', mins: number) => {
    const a = areas.find((x) => x.id === id)
    patch(id, { goal: { ...a?.goal, [type]: Math.max(0, mins) } })
  }
  const SHARES = [0, 0.25, 1 / 3, 0.5]
  const [open, setOpen] = useState<string | null>(null)
  return (
    <Card>
      <CardTitle title="Day score" sub="How each day is judged" />
      <div className="divide-y divide-slate-200 dark:divide-night-line">
        <Stepper label="Productive at" sub="Day score needed (0–100)" value={rules.threshold} min={40} max={100} step={5} onChange={(n) => setScoring({ ...rules, threshold: n })} />
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 py-2">
          <div className="min-w-0">
            <p className="text-sm font-medium text-ink dark:text-white">Every area needs at least</p>
            <p className="text-xs text-slate-600 dark:text-slate-400">Share of its goal, so one area can't carry the day</p>
          </div>
          <div className="w-full sm:w-64">
            <Segmented
              size="sm"
              value={String(SHARES.reduce((best, x) => (Math.abs(x - rules.minShare) < Math.abs(best - rules.minShare) ? x : best), SHARES[0]))}
              onChange={(v) => setScoring({ ...rules, minShare: Number(v) })}
              options={SHARES.map((x) => ({ value: String(x), label: x === 0 ? 'Off' : x === 1 / 3 ? 'A third' : `${Math.round(x * 100)}%` }))}
            />
          </div>
        </div>
      </div>

      <p className="mb-1.5 mt-4 text-xs font-medium text-slate-600 dark:text-slate-400">Areas • tap one to change its weight and goals</p>
      <ul className="flex flex-col divide-y divide-slate-200 rounded-xl border border-slate-200 dark:divide-night-line dark:border-night-line">
        {shown.map((f) => {
          const def = FACET_BY_ID[f.id]
          const scored = def.weight > 0
          const isOpen = open === f.id
          const share = `${Math.round((def.weight / (totalW || 1)) * 100)}%`
          const goalSub = (type: 'weekday' | 'weekend') =>
            def.goal?.[type] === undefined ? (
              plannedMinutes(data, f.id, type) ? `Auto • 70% of ${fmtMin(plannedMinutes(data, f.id, type))}` : `Auto • 70% of each day's plan`
            ) : (
              <button onClick={() => patch(f.id, { goal: { ...def.goal, [type]: undefined } })} className="font-medium text-brand underline underline-offset-2 dark:text-accent">
                Reset to auto
              </button>
            )
          return (
            <li key={f.id}>
              <button
                onClick={() => setOpen(isOpen ? null : f.id)}
                aria-expanded={isOpen}
                aria-label={`${f.label} • ${scored ? `${share} of score` : 'Not scored'}`}
                className="flex min-h-12 w-full items-center gap-2.5 px-3 py-2 text-left"
              >
                <f.Icon size={16} style={{ color: f.color }} className="shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-ink dark:text-white">{f.label}</span>
                  <span className="block truncate text-xs tabular-nums text-slate-600 dark:text-slate-400">
                    {scored ? `${fmtMin(areaGoal(data, f.id, 'weekday'))} weekday • ${fmtMin(areaGoal(data, f.id, 'weekend'))} weekend` : 'Tracked only • not scored'}
                  </span>
                </span>
                <span className={cx('shrink-0 text-sm font-semibold tabular-nums', scored ? 'text-ink dark:text-white' : 'text-slate-600 dark:text-slate-400')}>{scored ? share : 'Off'}</span>
                <ChevronDown size={16} className={cx('shrink-0 text-slate-500 transition-transform', isOpen && 'rotate-180')} />
              </button>
              {isOpen && (
                <div className="divide-y divide-slate-200 px-3 pb-1 dark:divide-night-line">
                  <Stepper compact label="Weight" name={`${f.label} weight`} sub="0 = tracked only" value={def.weight} min={0} max={100} step={5} onChange={(n) => patch(f.id, { weight: n })} />
                  {scored &&
                    (['weekday', 'weekend'] as const).map((type) => (
                      <Stepper
                        compact
                        key={type}
                        label={type === 'weekday' ? 'Weekday goal' : 'Weekend goal'}
                        name={`${f.label} ${type} goal`}
                        sub={goalSub(type)}
                        value={areaGoal(data, f.id, type)}
                        min={0}
                        max={12 * 60}
                        step={15}
                        onChange={(n) => setGoal(f.id, type, n)}
                        format={fmtMin}
                      />
                    ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>
      {(rules.threshold !== DEFAULT_RULES.threshold || Math.abs(rules.minShare - DEFAULT_RULES.minShare) > 0.01) && (
        <button onClick={() => setScoring(undefined)} className="mt-3 text-sm font-medium text-brand underline underline-offset-2 dark:text-accent">
          Reset rules to 70 and a third
        </button>
      )}
    </Card>
  )
}
