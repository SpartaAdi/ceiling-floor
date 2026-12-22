import { useCallback, useEffect, useMemo, useState } from 'react'

/** Where you are, kept in the address bar so back, reload and links work. */
export type View = { name: 'day' | 'week' | 'plan'; date: string }

const parse = (hash: string, today: string): View => {
  const [, name, date] = hash.split('/')
  const ok = /^\d{4}-\d{2}-\d{2}$/.test(date ?? '') ? date : today
  return { name: name === 'week' || name === 'plan' ? name : 'day', date: ok }
}

export const linkTo = (name: View['name'], date: string, today: string) => (date === today ? (name === 'day' ? '#/' : `#/${name}`) : `#/${name}/${date}`)

export function useView(today: string) {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const on = () => {
      setHash(window.location.hash)
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  const view = useMemo(() => parse(hash, today), [hash, today])
  const go = useCallback(
    (name: View['name'], date = today) => {
      window.location.hash = linkTo(name, date, today)
    },
    [today],
  )
  return { view, go }
}
