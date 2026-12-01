import { useState } from 'react'
import { Check, Lock, Pencil, Plus, RotateCcw, X } from 'lucide-react'
import type { Category, FacetId } from '../types'
import { useStore } from '../store/AppStore'
import { CATEGORY_COLORS, LOCKED_CATEGORIES, pickerCategories } from '../lib/categories'
import { FACETS } from '../lib/facets'
const uid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
import { cx } from './ui'

const chip = 'inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-xs font-medium'

/**
 * Category chips for a routine block, plus "New" to add your own (name,
 * colour, which life area it counts toward) and "Edit" to remove any you
 * don't use. Removing never changes existing blocks.
 */
export function CategoryPicker({ value, onChange }: { value: Category; onChange: (c: Category) => void }) {
  const { data, addCategory, removeCategory, restoreCategories, notify } = useStore()
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState(false)
  const [armed, setArmed] = useState<string | null>(null)
  const cats = pickerCategories()
  const hiddenCount = data.settings.hiddenCategories?.length ?? 0
  const uses = (id: string) => Object.values(data.templates).reduce((n, list) => n + list.filter((b) => b.category === id).length, 0)

  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">Category</span>
        <button
          type="button"
          onClick={() => {
            setEditing((v) => !v)
            setAdding(false)
            setArmed(null)
          }}
          aria-pressed={editing}
          className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-night"
        >
          {editing ? (
            <>
              <Check size={13} /> Done
            </>
          ) : (
            <>
              <Pencil size={12} /> Edit categories
            </>
          )}
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5" role={editing ? 'group' : 'radiogroup'} aria-label="Category">
        {cats.map((c) => {
          const on = value === c.id
          const locked = LOCKED_CATEGORIES.includes(c.id)
          if (editing)
            return (
              <span key={c.id} className={cx(chip, 'border-slate-200 pr-1 text-slate-600 dark:border-night-line dark:text-slate-300', armed === c.id && 'border-miss-solid')}>
                <span className="size-2 rounded-full" style={{ background: c.color }} />
                {c.label}
                {locked ? (
                  <span title="Sleep powers the morning sleep check" className="flex size-8 items-center justify-center text-slate-400">
                    <Lock size={12} />
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-label={armed === c.id ? `Confirm remove ${c.label}` : `Remove ${c.label}`}
                    onClick={() => {
                      if (armed !== c.id) return setArmed(c.id)
                      removeCategory(c.id)
                      setArmed(null)
                      notify(`${c.label} removed`)
                    }}
                    className={cx('flex h-8 min-h-8 min-w-8 items-center justify-center rounded-full', armed === c.id ? 'bg-miss-solid px-2 text-[11px] font-bold text-white' : 'text-slate-500 hover:bg-miss/10 hover:text-miss-ink')}
                  >
                    {armed === c.id ? 'Remove' : <X size={14} />}
                  </button>
                )}
              </span>
            )
          return (
            <button
              type="button"
              key={c.id}
              role="radio"
              aria-checked={on}
              onClick={() => onChange(c.id)}
              className={cx(chip, on ? 'border-brand bg-brand text-white dark:border-accent dark:bg-accent dark:text-brand' : 'border-slate-200 text-slate-600 dark:border-night-line dark:text-slate-300')}
            >
              <span className="size-2 rounded-full" style={{ background: c.color }} />
              {c.label}
            </button>
          )
        })}
        {!editing && !adding && (
          <button type="button" onClick={() => setAdding(true)} className={cx(chip, 'border-dashed border-slate-300 text-brand dark:border-night-line dark:text-white')}>
            <Plus size={14} /> New
          </button>
        )}
      </div>

      {editing && armed && (
        <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
          {uses(armed) ? `${uses(armed)} block${uses(armed) > 1 ? 's' : ''} use it • they keep it until you change them • ` : ''}Tap Remove to confirm
        </p>
      )}
      {editing && hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => {
            restoreCategories()
            notify('Categories restored')
          }}
          className="mt-2 inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-brand hover:bg-slate-100 dark:text-accent dark:hover:bg-night"
        >
          <RotateCcw size={12} /> Restore {hiddenCount} removed
        </button>
      )}

      {adding && (
        <NewCategory
          taken={cats.map((c) => c.label.toLowerCase())}
          onCancel={() => setAdding(false)}
          onAdd={(c) => {
            addCategory(c)
            onChange(c.id)
            setAdding(false)
            notify(`${c.label} added`)
          }}
        />
      )}
    </div>
  )
}

function NewCategory({ taken, onAdd, onCancel }: { taken: string[]; onAdd: (c: { id: string; label: string; color: string; facet?: FacetId }) => void; onCancel: () => void }) {
  const [label, setLabel] = useState('')
  const [color, setColor] = useState(CATEGORY_COLORS[0])
  const [facet, setFacet] = useState<FacetId | undefined>()
  const name = label.trim()
  const dup = taken.includes(name.toLowerCase())
  const ok = name.length > 0 && !dup
  const add = () => ok && onAdd({ id: uid('cat'), label: name, color, ...(facet ? { facet } : {}) })
  return (
    <div role="group" aria-label="New category" className="mt-2 flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-night-line dark:bg-night">
      <label className="block">
        <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">Name</span>
        <input
          autoFocus
          value={label}
          maxLength={18}
          onChange={(e) => setLabel(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
          placeholder="Relax, Chores, Social…"
          aria-label="Category name"
          className="min-h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-brand outline-none placeholder:text-slate-500 focus:border-brand dark:border-night-line dark:bg-night-card dark:text-white dark:placeholder:text-slate-400 dark:focus:border-accent"
        />
        {dup && <span className="mt-1 block text-xs text-miss-ink">You already have “{name}”</span>}
      </label>
      <div>
        <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">Colour</span>
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Colour">
          {CATEGORY_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={color === c}
              aria-label={`Colour ${c}`}
              onClick={() => setColor(c)}
              className="flex size-11 items-center justify-center rounded-full"
            >
              <span className={cx('flex size-7 items-center justify-center rounded-full ring-offset-2 ring-offset-slate-50 dark:ring-offset-night', color === c && 'ring-2 ring-brand dark:ring-accent')} style={{ background: c }}>
                {color === c && <Check size={14} strokeWidth={3} className="text-white" />}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-400">Counts toward • Dashboard hours</span>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Counts toward">
          {[{ id: undefined, label: 'Nothing' }, ...FACETS.filter((f) => f.metric === 'hours')].map((f) => (
            <button
              key={f.id ?? 'none'}
              type="button"
              role="radio"
              aria-checked={facet === f.id}
              onClick={() => setFacet(f.id as FacetId | undefined)}
              className={cx(chip, facet === f.id ? 'border-brand bg-brand text-white dark:border-accent dark:bg-accent dark:text-brand' : 'border-slate-200 bg-white text-slate-600 dark:border-night-line dark:bg-night-card dark:text-slate-300')}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="h-11 flex-1 rounded-xl border-2 border-slate-200 text-sm font-semibold text-slate-600 dark:border-night-line dark:text-slate-300">
          Cancel
        </button>
        <button type="button" onClick={add} disabled={!ok} className="h-11 flex-1 rounded-xl bg-brand text-sm font-bold text-white disabled:opacity-40 dark:bg-accent dark:text-brand">
          Add category
        </button>
      </div>
    </div>
  )
}
