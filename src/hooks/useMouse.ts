import { useSyncExternalStore } from 'react'

const query = matchMedia('(hover: hover) and (min-width: 600px)')
const on = (f: () => void) => {
  query.addEventListener('change', f)
  return () => query.removeEventListener('change', f)
}

/** A mouse and some room: the day is a timeline you can drag in. A finger scrolls and swipes, so a phone gets the list. */
export const useMouse = () => useSyncExternalStore(on, () => query.matches)
