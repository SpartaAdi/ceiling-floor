import { useState } from 'react'
import type { AppData } from '../types'
import { isLogged } from '../../supabase/functions/_shared/rules.ts'
import { importJSON, shareBackup } from '../services/storageService'
import { useStore } from '../store/AppStore'
import { Account } from './Account'
import { useSync } from '../sync/SyncProvider'
import { Choice, Sheet, Switch } from './ui'

const loggedDays = (d: AppData) => Object.values(d.days).filter((x) => isLogged(x)).length
const backupAge = (at?: number) => {
  if (!at) return 'No backup saved yet'
  const n = Math.floor((Date.now() - at) / 86_400_000)
  return `Last saved ${n < 1 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`}`
}

const COACH = [
  { id: 'tips', label: 'A tip every day', hint: 'From what went wrong yesterday' },
  { id: 'routine', label: 'Routine reviews', hint: 'After 15 days, or when 5 of 7 go wrong' },
  { id: 'ai', label: 'Use Gemini', hint: 'Reads your notes and times, and learns from them. See Week for what it knows. Google may use them to improve its products.' },
] as const

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { data, change, notify, setTheme, replaceAll, clearAll } = useStore()
  const { user } = useSync()
  const [file, setFile] = useState<AppData | null>(null)
  const [error, setError] = useState('')
  const [clearing, setClearing] = useState(false)

  const backup = async () => {
    const r = await shareBackup(data)
    if (r === 'cancelled') return
    change((d) => void (d.settings.lastBackupAt = Date.now()))
    notify(r === 'shared' ? 'Backup saved' : 'Backup downloaded')
  }
  return (
    <Sheet label="Settings" wide onClose={onClose}>
      <div className="scroll settings">
        <h2>Settings</h2>
        <section>
          <h3>Sync</h3>
          <Account />
        </section>
        <section>
          <h3>Look</h3>
          <Choice name="Theme" value={data.settings.theme} onChange={setTheme} options={[['light', 'Light'], ['dark', 'Dark'], ['system', 'System']]} />
          <p className="hint with-keys">Press ? on any screen to see the keyboard shortcuts.</p>
        </section>
        <section>
          <h3>Coach</h3>
          {COACH.filter((c) => c.id !== 'ai' || user).map(({ id, label, hint }) => (
            <div className="row" key={id}>
              <span>{label}<small>{hint}</small></span>
              <Switch label={label} on={data.settings.coach?.[id] !== false} onChange={(on) => change((d) => void (d.settings.coach = { ...d.settings.coach, [id]: on }))} />
            </div>
          ))}
        </section>
        <section>
          <h3>Your data</h3>
          <div className="row">
            <span>Backup<small>{backupAge(data.settings.lastBackupAt)}</small></span>
            <button type="button" className="btn quiet" onClick={() => void backup()}>Save a backup</button>
          </div>
          {file ? (
            <div className="row">
              <span>{loggedDays(file)} logged days in this file<small>It replaces the {loggedDays(data)} you have now{data.meta ? ', on every signed-in device' : ''}</small></span>
              <button type="button" className="btn" onClick={() => { replaceAll(file); notify('Backup restored'); onClose() }}>Restore it</button>
              <button type="button" className="btn quiet" onClick={() => setFile(null)}>Cancel</button>
            </div>
          ) : (
            <label className="btn quiet pick-file">
              Restore a backup
              <input
                type="file"
                accept="application/json,.json"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (!f) return
                  setError('')
                  importJSON(f).then(setFile, () => setError('That file is not a backup from this app. Nothing was changed.'))
                }}
              />
            </label>
          )}
          {error && <p role="alert" className="hint strong">{error}</p>}
          <div className="row last">
            {clearing ? (
              <>
                <span>Clear every day, habit and routine?<small>Save a backup first if you may want them back</small></span>
                <button type="button" className="btn" onClick={() => { clearAll(); notify('Everything cleared'); onClose() }}>Clear everything</button>
                <button type="button" className="btn quiet" onClick={() => setClearing(false)}>Keep it</button>
              </>
            ) : (
              <button type="button" className="link" onClick={() => setClearing(true)}>Clear data</button>
            )}
          </div>
        </section>
      </div>
      <div className="actions">
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </div>
    </Sheet>
  )
}
