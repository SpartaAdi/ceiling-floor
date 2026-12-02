import { createContext, useContext } from 'react'
import type { Tab } from './components/Sidebar'

/** App-level navigation, so any screen (e.g. an empty state) can offer a next step. */
export interface Nav {
  go: (t: Tab) => void
  openDay: (date: string) => void
  /** Opens the app-wide search (⌘K) */
  search: () => void
}

export const NavContext = createContext<Nav>({ go: () => {}, openDay: () => {}, search: () => {} })
export const useNav = () => useContext(NavContext)

/** Other screens can open a Routine tab directly (e.g. "Edit areas" on Time Invested). */
export const ROUTINE_TAB_KEY = 'cfm:routineTab'
export function openRoutineTab(go: Nav['go'], tab: string) {
  try {
    sessionStorage.setItem(ROUTINE_TAB_KEY, tab)
  } catch {
    /* ignore */
  }
  go('routine')
}

/** Small "Edit areas" link used on the Time Invested and Life Facets headers. */
export function EditAreasLink({ className }: { className?: string }) {
  const { go } = useNav()
  return (
    <button onClick={() => openRoutineTab(go, 'areas')} className={className ?? 'inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-brand hover:bg-slate-100 dark:text-accent dark:hover:bg-night'}>
      Edit areas
    </button>
  )
}
