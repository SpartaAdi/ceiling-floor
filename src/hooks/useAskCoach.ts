import { useCallback } from 'react'
import type { Clock } from '../../supabase/functions/_shared/rules.ts'
import { useStore } from '../store/AppStore'
import { useSync } from '../sync/SyncProvider'

const PATIENCE_MS = 65_000

/** Gemini, through our own server: it reads the synced copy, so that is brought up to date first. Null = no answer. */
export function useAskCoach() {
  const { data } = useStore()
  const { user, cloud, syncNow } = useSync()
  const canAsk = !!user && !!cloud && data.settings.coach?.ai !== false
  const ask = useCallback(
    async (kind: 'routine' | 'tip', clock: Clock, now?: number): Promise<unknown> => {
      if (!cloud) return null
      const answer = syncNow().then(() => cloud.coach({ kind, date: clock.date, minutes: clock.minutes, now }))
      const tooLong = new Promise<null>((r) => window.setTimeout(() => r(null), PATIENCE_MS))
      return Promise.race([answer, tooLong]).catch(() => null)
    },
    [cloud, syncNow],
  )
  return { canAsk, ask }
}
