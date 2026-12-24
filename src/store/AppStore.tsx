import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AppData, Theme } from '../types'
import { withRoutineLog } from '../../supabase/functions/_shared/coach.ts'
import { withRangeLog } from '../../supabase/functions/_shared/rules.ts'
import { createDefaultData } from '../data/defaults'
import { storage } from '../services/storageService'
import { toKey } from '../lib/time'
import { applyUndo, undoPatch, type UndoPatch } from '../lib/undo'
import { mergeData, stampChanges } from '../sync/merge'

interface Toast {
  id: number
  text: string
  undo: boolean
}

interface Store {
  data: AppData
  ready: boolean
  toast: Toast | null
  notify: (text: string) => void
  /** One change to a draft of the data. With a message, it can be undone for a few seconds. */
  change: (fn: (d: AppData) => void, undoMessage?: string) => void
  /** A change you did not make yourself: whatever you can undo stays undoable */
  changeQuietly: (fn: (d: AppData) => void) => void
  undo: () => void
  setTheme: (t: Theme) => void
  replaceAll: (d: AppData) => void
  clearAll: () => void
  /** Merge data that came from another device (sync only) */
  applyRemote: (d: AppData) => void
}

const Ctx = createContext<Store | null>(null)
const TOAST_MS = 6000

export function AppStoreProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(createDefaultData)
  const [ready, setReady] = useState(false)
  const [toast, setToast] = useState<Toast | null>(null)
  // The newest data, also between renders, so quick taps never build on an old copy
  const latest = useRef(data)
  const patch = useRef<UndoPatch | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const put = useCallback((next: AppData) => {
    latest.current = next
    setData(next)
  }, [])

  useEffect(() => {
    void storage.load().then((loaded) => {
      if (loaded) put(loaded)
      setReady(true)
    })
  }, [put])

  useEffect(() => {
    if (ready) void storage.save(data)
  }, [data, ready])

  /** Every local change goes through here so it is stamped for sync. */
  const commit = useCallback((next: AppData) => put(stampChanges(latest.current, next, Date.now())), [put])

  const show = useCallback((text: string, undo: boolean) => {
    if (!undo) patch.current = null
    setToast({ id: Date.now() + Math.random(), text, undo })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setToast(null), TOAST_MS)
  }, [])

  const draft = useCallback((fn: (d: AppData) => void) => {
    const prev = latest.current
    const next = structuredClone(prev)
    fn(next)
    const today = toKey(new Date())
    next.settings = withRoutineLog(withRangeLog(next.settings, today), prev.templates.weekday, next.templates.weekday, today)
    commit(next)
    return prev
  }, [commit])

  const store = useMemo<Omit<Store, 'data' | 'ready' | 'toast'>>(
    () => ({
      notify: (text) => show(text, false),
      change: (fn, undoMessage) => {
        const prev = draft(fn)
        if (undoMessage) {
          patch.current = undoPatch(prev, latest.current)
          show(undoMessage, true)
        } else if (patch.current) {
          patch.current = null // undo only ever takes back the last change
          setToast(null)
        }
      },
      changeQuietly: (fn) => void draft(fn),
      undo: () => {
        if (!patch.current) return
        const next = structuredClone(latest.current)
        applyUndo(next, patch.current)
        patch.current = null
        commit(next)
        window.clearTimeout(timer.current)
        setToast(null)
      },
      setTheme: (theme) => commit({ ...structuredClone(latest.current), settings: { ...latest.current.settings, theme } }),
      replaceAll: (next) => commit({ ...next, mealPlan: next.mealPlan ?? latest.current.mealPlan, meta: latest.current.meta }),
      clearAll: () => commit({ ...createDefaultData(), meta: latest.current.meta }),
      applyRemote: (incoming) => put(mergeData(latest.current, incoming)),
    }),
    [commit, draft, put, show],
  )

  const value = useMemo(() => ({ ...store, data, ready, toast }), [store, data, ready, toast])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const s = useContext(Ctx)
  if (!s) throw new Error('useStore must be used inside AppStoreProvider')
  return s
}
