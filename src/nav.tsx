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
