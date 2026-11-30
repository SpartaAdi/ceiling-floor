import { useState } from 'react'
import { Pencil } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { BottomSheet, Kbd, cx } from './ui'

/**
 * A writing prompt shown as a tappable card: dashed while empty, a two-line
 * preview once written. Opens a NoteSheet to write in comfort.
 */
export function PromptButton({ title, sub, text, Icon, onClick }: { title: string; sub: string; text?: string; Icon: LucideIcon; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`${title}${text ? ' • written' : ''}`}
      className={cx(
        'flex w-full items-start gap-3 rounded-xl border-2 px-3 py-2.5 text-left transition-colors',
        text
          ? 'border-slate-200 bg-white hover:border-brand dark:border-night-line dark:bg-night dark:hover:border-accent'
          : 'border-dashed border-slate-200 hover:border-brand hover:bg-slate-50 dark:border-night-line dark:hover:border-accent dark:hover:bg-night',
      )}
    >
      <span
        className={cx(
          'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg',
          text ? 'bg-ceiling/10 text-ceiling-ink' : 'bg-slate-100 text-slate-600 dark:bg-night dark:text-slate-400',
        )}
      >
        <Icon size={15} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-brand dark:text-white">{title}</span>
        {text ? (
          <span className="line-clamp-2 whitespace-pre-line text-xs leading-relaxed text-slate-600 dark:text-slate-300">{text.replace(/\n\s*\n+/g, '\n')}</span>
        ) : (
          <span className="block text-xs text-slate-600 dark:text-slate-400">{sub} • Tap to write</span>
        )}
      </span>
      <Pencil size={14} className="mt-1 shrink-0 text-slate-400" />
    </button>
  )
}

/** Full-size notepad sheet. ⌘/Ctrl + Enter saves; Esc or Cancel closes without saving. */
export function NoteSheet({
  title,
  sub,
  placeholder,
  initial,
  max = 5000,
  onSave,
  onClose,
}: {
  title: string
  sub: string
  placeholder: string
  initial: string
  max?: number
  onSave: (text: string) => void
  onClose: () => void
}) {
  const [text, setText] = useState(initial)
  const changed = text.trim() !== initial.trim()
  const save = () => {
    onSave(text.trim())
    onClose()
  }
  return (
    <BottomSheet open onClose={onClose} title={title} sub={sub} wide>
      <textarea
        autoFocus
        value={text}
        maxLength={max}
        placeholder={placeholder}
        aria-label={title}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
            e.preventDefault()
            save()
          }
        }}
        className="min-h-[300px] w-full resize-y rounded-2xl border border-slate-200 bg-white p-4 text-[15px] leading-relaxed text-brand outline-none placeholder:text-slate-500 focus:border-brand dark:border-night-line dark:bg-night-card dark:text-white dark:placeholder:text-slate-500 dark:focus:border-accent"
      />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <span className="text-xs text-slate-600 dark:text-slate-400">
          {text.length.toLocaleString()}/{max.toLocaleString()}
          <span className="hidden md:inline">
            {' '}• <Kbd>⌘</Kbd> <Kbd>Enter</Kbd> to save
          </span>
        </span>
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-11 rounded-xl border-2 border-slate-200 px-4 text-sm font-semibold text-slate-600 hover:border-slate-400 dark:border-night-line dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!changed}
            className="h-11 rounded-xl bg-brand px-5 text-sm font-bold text-white hover:bg-brand-2 disabled:opacity-40 dark:bg-accent dark:text-brand"
          >
            Save
          </button>
        </div>
      </div>
    </BottomSheet>
  )
}
