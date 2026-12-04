import { useState } from 'react'
import { Check, ChevronDown, ChevronUp, Minus, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import type { LifeArea } from '../types'
import { useStore } from '../store/AppStore'
import { AREA_ICONS, autoFacetTargets, defaultLifeAreas, fmtH } from '../lib/facets'
import { CATEGORY_COLORS, categoryMeta, pickerCategories } from '../lib/categories'
import { BottomSheet, Card, cx } from './ui'

const uid = () => `area-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const AREA_COLORS = ['#1D4ED8', '#0F9F8F', '#C2410C', '#65A30D', '#DB2777', '#0891B2', '#A16207', '#475569', '#38BDF8', '#22C55E', '#EAB308', '#EF4444']
const label = 'mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-400'
const chip = 'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-xs font-medium'
const chipOn = 'border-brand bg-brand text-white dark:border-accent dark:bg-accent dark:text-brand'
const chipOff = 'border-slate-200 bg-white text-slate-600 dark:border-night-line dark:bg-night-card dark:text-slate-300'

/**
 * Routine → Life areas: the areas Time Invested, the Dashboard, Review and
 * Goals report on. Rename, recolour, pick which block categories feed each
 * one, set weekly targets, reorder, add your own, delete (restorable).
 */
export function LifeAreasEditor() {
  const { data, saveLifeAreas, notify } = useStore()
  const areas = data.settings.lifeAreas ?? defaultLifeAreas()
  const shown = areas.filter((a) => !a.hidden)
  const removed = areas.filter((a) => a.hidden)
  const [editing, setEditing] = useState<LifeArea | null>(null)
  const [isNew, setIsNew] = useState(false)
  const save = (list: LifeArea[]) => saveLifeAreas(list)

  const move = (id: string, dir: -1 | 1) => {
    const vis = shown.map((a) => a.id)
    const i = vis.indexOf(id)
    const j = i + dir
    if (j < 0 || j >= vis.length) return
    ;[vis[i], vis[j]] = [vis[j], vis[i]]
    save([...vis.map((v) => areas.find((a) => a.id === v)!), ...removed])
  }

  return (
    <div className="flex flex-col gap-3">
      <Card className="p-3">
        <div className="mb-2 flex items-start justify-between gap-3 px-1">
          <div>
            <h2 className="text-[15px] font-semibold text-brand dark:text-white">Life areas</h2>
            <p className="text-xs text-slate-600 dark:text-slate-400">Time Invested • Dashboard • Review • Goals • Blocks count by category</p>
          </div>
          {data.settings.lifeAreas && (
            <button
              onClick={() => {
                saveLifeAreas(undefined)
                notify('Life areas reset')
              }}
              className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-night"
            >
              <RotateCcw size={12} /> Reset
            </button>
          )}
        </div>
        <ul className="flex flex-col gap-2" aria-label="Life areas">
          {shown.map((a, i) => {
            const Icon = AREA_ICONS[a.icon] ?? AREA_ICONS.sparkles
            return (
              <li key={a.id} className="flex min-h-16 items-center gap-2 rounded-2xl border border-slate-200/80 bg-white px-2 py-2 dark:border-night-line dark:bg-night-card">
                <div className="flex">
                  <button aria-label={`Move ${a.label} up`} disabled={i === 0} onClick={() => move(a.id, -1)} className="flex h-11 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-25 dark:hover:bg-night">
                    <ChevronUp size={16} />
                  </button>
                  <button aria-label={`Move ${a.label} down`} disabled={i === shown.length - 1} onClick={() => move(a.id, 1)} className="flex h-11 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-25 dark:hover:bg-night">
                    <ChevronDown size={16} />
                  </button>
                </div>
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl" style={{ background: `${a.color}1F`, color: a.color }}>
                  <Icon size={17} />
                </span>
                <button onClick={() => (setIsNew(false), setEditing(a))} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-[15px] font-semibold text-brand dark:text-white">{a.label}</span>
                  <span className="block truncate text-xs text-slate-600 dark:text-slate-400">
                    {a.metric === 'hours' ? 'Hours' : 'Kept %'}
                    {a.growth ? ' • Growth' : ''} • {a.categories.length ? a.categories.map((c) => categoryMeta(c).label).join(', ') : 'No categories yet'}
                  </span>
                </button>
                <button aria-label={`Edit ${a.label}`} onClick={() => (setIsNew(false), setEditing(a))} className="flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-night">
                  <Pencil size={15} />
                </button>
              </li>
            )
          })}
        </ul>
        <button
          onClick={() => {
            setIsNew(true)
            setEditing({ id: uid(), label: '', sub: '', metric: 'hours', categories: [], color: CATEGORY_COLORS[0], growth: true, icon: 'sparkles' })
          }}
          className="mt-2 flex min-h-12 w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-slate-300 text-sm font-semibold text-brand hover:border-brand dark:border-night-line dark:text-white dark:hover:border-accent"
        >
          <Plus size={16} /> Add life area
        </button>
        {removed.length > 0 && (
          <div className="mt-3 px-1">
            <p className={label}>Deleted • Tap to bring back</p>
            <div className="flex flex-wrap gap-1.5">
              {removed.map((a) => (
                <button
                  key={a.id}
                  onClick={() => {
                    save(areas.map((x) => (x.id === a.id ? { ...x, hidden: false } : x)))
                    notify(`${a.label} restored`)
                  }}
                  className={cx(chip, chipOff, 'border-dashed')}
                >
                  <RotateCcw size={12} /> {a.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </Card>
      <BottomSheet open={!!editing} onClose={() => setEditing(null)} title={isNew ? 'New life area' : 'Edit life area'} sub="Counts the time of the categories you pick">
        {editing && (
          <AreaForm
            key={editing.id}
            initial={editing}
            isNew={isNew}
            areas={areas}
            onSave={(a) => {
              // A category belongs to one area: picking it here moves it from any other
              const rest = areas.filter((x) => x.id !== a.id).map((x) => ({ ...x, categories: x.categories.filter((c) => !a.categories.includes(c)) }))
              save(isNew ? [...rest.filter((x) => !x.hidden), a, ...rest.filter((x) => x.hidden)] : areas.map((x) => (x.id === a.id ? a : rest.find((r) => r.id === x.id)!)))
              notify(isNew ? `${a.label} added` : 'Saved')
              setEditing(null)
            }}
            onDelete={() => {
              save(areas.map((x) => (x.id === editing.id ? { ...x, hidden: true } : x)))
              notify(`${editing.label} deleted • Restore it below`)
              setEditing(null)
            }}
          />
        )}
      </BottomSheet>
    </div>
  )
}

function AreaForm({ initial, isNew, areas, onSave, onDelete }: { initial: LifeArea; isNew: boolean; areas: LifeArea[]; onSave: (a: LifeArea) => void; onDelete: () => void }) {
  const { data, setFacetTarget } = useStore()
  const [a, setA] = useState<LifeArea>(initial)
  const [armed, setArmed] = useState(false)
  const set = <K extends keyof LifeArea>(k: K, v: LifeArea[K]) => setA((p) => ({ ...p, [k]: v }))
  const name = a.label.trim()
  const dup = areas.some((x) => x.id !== a.id && !x.hidden && x.label.trim().toLowerCase() === name.toLowerCase())
  const ok = name.length > 0 && !dup
  const owner = (c: string) => areas.find((x) => x.id !== a.id && !x.hidden && x.categories.includes(c))
  const toggleCat = (c: string) => set('categories', a.categories.includes(c) ? a.categories.filter((x) => x !== c) : [...a.categories, c])
  const auto = autoFacetTargets(data)[a.id] ?? 0
  const target = data.settings.facetTargets[a.id]
  const value = target ?? auto

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault()
        if (ok) onSave({ ...a, label: name, sub: a.sub?.trim() })
      }}
    >
      <label className="block">
        <span className={label}>Name</span>
        <input autoFocus={isNew} value={a.label} maxLength={20} onChange={(e) => set('label', e.target.value)} placeholder="Side project, Music, Social…" aria-label="Area name" className={inputCls} />
        {dup && <span className="mt-1 block text-xs text-miss-ink">You already have “{name}”</span>}
      </label>
      <label className="block">
        <span className={label}>Short description</span>
        <input value={a.sub ?? ''} maxLength={40} onChange={(e) => set('sub', e.target.value)} placeholder="Build • Practise • Share" aria-label="Area description" className={inputCls} />
      </label>

      <div>
        <span className={label}>Icon</span>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Icon">
          {Object.entries(AREA_ICONS).map(([k, I]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={a.icon === k}
              aria-label={`Icon ${k}`}
              onClick={() => set('icon', k)}
              className={cx('flex size-11 items-center justify-center rounded-xl border', a.icon === k ? 'border-brand dark:border-accent' : 'border-transparent')}
              style={a.icon === k ? { background: `${a.color}1F`, color: a.color } : undefined}
            >
              <I size={18} className={a.icon === k ? undefined : 'text-slate-600 dark:text-slate-400'} />
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className={label}>Colour</span>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Colour">
          {AREA_COLORS.map((c) => (
            <button key={c} type="button" role="radio" aria-checked={a.color === c} aria-label={`Colour ${c}`} onClick={() => set('color', c)} className="flex size-11 items-center justify-center rounded-full">
              <span className={cx('flex size-7 items-center justify-center rounded-full ring-offset-2 ring-offset-white dark:ring-offset-night-card', a.color === c && 'ring-2 ring-brand dark:ring-accent')} style={{ background: c }}>
                {a.color === c && <Check size={14} strokeWidth={3} className="text-white" />}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div>
        <span className={label}>Block categories that count here</span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Categories">
          {pickerCategories().map((c) => {
            const on = a.categories.includes(c.id)
            const other = owner(c.id)
            return (
              <button key={c.id} type="button" aria-pressed={on} onClick={() => toggleCat(c.id)} className={cx(chip, on ? chipOn : chipOff)} title={!on && other ? `Now in ${other.label}` : undefined}>
                <span className="size-2 rounded-full" style={{ background: c.color }} />
                {c.label}
                {!on && other && <span className="text-[11px] opacity-75">in {other.label}</span>}
              </button>
            )
          })}
        </div>
        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">Each category counts in one area • picking one here moves it • make new categories from any block</p>
      </div>

      {initial.metric === 'hours' || isNew ? (
        <>
          <button type="button" role="switch" aria-checked={a.growth} onClick={() => set('growth', !a.growth)} className="flex min-h-12 items-center gap-3 rounded-2xl border border-slate-200 px-3 text-left dark:border-night-line">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-brand dark:text-white">Counts toward Growth Hours</span>
              <span className="block text-xs text-slate-600 dark:text-slate-400">The headline number on Today, Dashboard and Review</span>
            </span>
            <span className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors', a.growth ? 'bg-ceiling-solid' : 'bg-slate-300 dark:bg-night-line')} aria-hidden>
              <span className={cx('absolute top-0.5 size-6 rounded-full bg-white shadow transition-all', a.growth ? 'left-[22px]' : 'left-0.5')} />
            </span>
          </button>
          {!isNew && (
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-brand dark:text-white">Weekly target</p>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {target === undefined ? 'Auto from your templates' : (
                    <button type="button" onClick={() => setFacetTarget(a.id, undefined)} className="font-semibold text-brand underline dark:text-accent">
                      Reset to auto • {fmtH(auto)}
                    </button>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-full bg-slate-100 p-1 dark:bg-night">
                <button type="button" aria-label="Decrease weekly target" disabled={value <= 0} onClick={() => setFacetTarget(a.id, value - 1)} className="flex size-11 items-center justify-center rounded-full border border-slate-200 bg-white text-ink dark:border-night-line disabled:opacity-30 dark:bg-night-card dark:text-white">
                  <Minus size={15} />
                </button>
                <span className="w-14 text-center text-sm font-bold tabular-nums text-brand dark:text-white">{fmtH(value)}</span>
                <button type="button" aria-label="Increase weekly target" onClick={() => setFacetTarget(a.id, value + 1)} className="flex size-11 items-center justify-center rounded-full border border-slate-200 bg-white text-ink dark:border-night-line dark:bg-night-card dark:text-white">
                  <Plus size={15} />
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 dark:bg-night dark:text-slate-400">Measured as % kept • its blocks plus linked habits</p>
      )}

      <div className="flex gap-2">
        {!isNew && (
          <button
            type="button"
            onClick={() => (armed ? onDelete() : (setArmed(true), window.setTimeout(() => setArmed(false), 3000)))}
            aria-label={armed ? `Confirm delete ${initial.label}` : `Delete ${initial.label}`}
            className={cx('flex h-12 items-center justify-center gap-1.5 rounded-2xl px-4 text-sm font-semibold', armed ? 'bg-miss-solid text-white' : 'border-2 border-slate-200 text-miss-ink dark:border-night-line')}
          >
            <Trash2 size={15} /> {armed ? 'Tap to delete' : 'Delete'}
          </button>
        )}
        <button disabled={!ok} className="h-12 flex-1 rounded-2xl bg-brand text-sm font-bold text-white disabled:opacity-40 dark:bg-accent dark:text-brand">
          {isNew ? 'Add life area' : 'Save'}
        </button>
      </div>
    </form>
  )
}

const inputCls =
  'min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-brand outline-none placeholder:text-slate-500 focus:border-brand dark:border-night-line dark:bg-night-card dark:text-white dark:placeholder:text-slate-400 dark:focus:border-accent'
