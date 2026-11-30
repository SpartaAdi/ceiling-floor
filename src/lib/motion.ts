import { flushSync } from 'react-dom'

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * Runs a page change as a View Transition (Safari 18+, Chrome): the page
 * cross-fades while the sidebar and tab bar stay put. Falls back to instant.
 * The page only carries its transition name during the change — a permanent
 * name would trap bottom sheets under the tab bar.
 */
export function transition(update: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown }
  const page = document.querySelector<HTMLElement>('[data-vt-page]')
  if (!doc.startViewTransition || reduced() || !page) return update()
  page.style.viewTransitionName = 'page'
  const vt = doc.startViewTransition(() => {
    flushSync(update)
    document.querySelector<HTMLElement>('[data-vt-page]')?.style.setProperty('view-transition-name', 'page')
  }) as { ready?: Promise<void>; finished?: Promise<void>; updateCallbackDone?: Promise<void> }
  const clear = () => document.querySelectorAll<HTMLElement>('[data-vt-page]').forEach((el) => el.style.removeProperty('view-transition-name'))
  vt.finished?.then(clear, clear)
  // A newer transition may skip this one — that's fine, not an error
  for (const p of [vt.ready, vt.updateCallbackDone]) p?.catch(() => {})
}
