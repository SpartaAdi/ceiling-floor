import { isLogged } from '../lib/score'
import { useState } from 'react'
import { CloudUpload, X } from 'lucide-react'
import { useStore } from '../store/AppStore'
import { shareBackup } from '../services/storageService'

const DAY = 86_400_000
export const BACKUP_EVERY_DAYS = 7

/** "Today", "3 days ago", "Never" */
export function backupAge(at: number | undefined, now = Date.now()) {
  if (!at) return 'Never'
  const d = Math.floor((now - at) / DAY)
  return d <= 0 ? 'Today' : d === 1 ? 'Yesterday' : `${d} days ago`
}

/** Opens the share sheet (Save to Files → iCloud Drive / Google Drive) and records the time. */
export function useBackup() {
  const { data, markBackedUp, notify } = useStore()
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      const r = await shareBackup(data)
      if (r === 'cancelled') return notify('Backup cancelled')
      markBackedUp()
      notify(r === 'shared' ? 'Backup saved' : 'Backup downloaded • Move it to iCloud Drive or Google Drive')
    } finally {
      setBusy(false)
    }
  }
  return { run, busy }
}

/** Weekly nudge on Today once a week has passed since your last backup. */
export function BackupNudge({ now }: { now: Date }) {
  const { data } = useStore()
  const { run, busy } = useBackup()
  const [hidden, setHidden] = useState(() => {
    try {
      return sessionStorage.getItem('cfm:backupLater') === '1'
    } catch {
      return false
    }
  })
  const logged = Object.values(data.days).filter((d) => isLogged(d) && !d.demo).length
  const last = data.settings.lastBackupAt
  const due = logged >= 3 && (!last || now.getTime() - last >= BACKUP_EVERY_DAYS * DAY)
  if (!due || hidden) return null
  return (
    <section aria-label="Backup reminder" className="animate-rise mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 dark:border-night-line dark:bg-night-card">
      <CloudUpload size={20} className="shrink-0 text-brand dark:text-accent" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-brand dark:text-white">Back up your data</p>
        <p className="text-xs text-slate-600 dark:text-slate-400">Last backup • {backupAge(last, now.getTime())} • Save to iCloud Drive or Google Drive</p>
      </div>
      <div className="flex gap-1.5">
        <button
          onClick={() => {
            setHidden(true)
            try {
              sessionStorage.setItem('cfm:backupLater', '1')
            } catch {
              /* ignore */
            }
          }}
          aria-label="Remind me later"
          className="flex size-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-night"
        >
          <X size={16} />
        </button>
        <button onClick={run} disabled={busy} className="h-11 rounded-xl bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-2 disabled:opacity-50 dark:bg-accent dark:text-brand">
          Back up
        </button>
      </div>
    </section>
  )
}
