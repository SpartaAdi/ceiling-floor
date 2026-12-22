import { useCallback, useEffect, useState } from 'react'
import { currentPushSubscription, deviceName, pushBlocker, subscribePush, unsubscribePush } from '../services/push'
import { DEFAULT_TIMES } from '../../supabase/functions/_shared/reminders.ts'
import { useStore } from '../store/AppStore'
import { pushConfigured, SYNC_CONFIG } from '../sync/config'
import { useSync } from '../sync/SyncProvider'

const ago = (t: number | null) => {
  if (!t) return ''
  const m = Math.round((Date.now() - t) / 60_000)
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : `${Math.round(m / 60)}h ago`
}
const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong')

/** Sign-in, sync state and the devices that get notifications. */
export function Account() {
  const sync = useSync()
  if (!sync.configured) return <p className="hint">Everything stays on this device. Sync is not set up in this copy of the app.</p>
  return sync.user ? <SignedIn /> : <SignIn />
}

function SignIn() {
  const { signIn, signUp } = useSync()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const valid = /\S+@\S+\.\S+/.test(email) && password.length >= 8
  const run = async (job: () => Promise<string>) => {
    setBusy(true)
    setNote('')
    try {
      setNote(await job())
    } catch (e) {
      setNote(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (valid) void run(async () => (await signIn(email.trim(), password), ''))
      }}
    >
      <p className="hint">Use the same account on your Mac and your phone.</p>
      <label>Email<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      <label>Password<input type="password" autoComplete="current-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} /></label>
      {note && <p role="alert" className="hint strong">{note}</p>}
      <div className="actions">
        <button className="btn" disabled={!valid || busy}>Sign in</button>
        <button type="button" className="btn quiet" disabled={!valid || busy} onClick={() => void run(async () => ((await signUp(email.trim(), password)).needsConfirmation ? 'Check your email to confirm, then sign in here.' : 'Account created.'))}>Create account</button>
      </div>
    </form>
  )
}

type Device = { id: string; endpoint: string; user_agent: string | null; created_at: string }

function SignedIn() {
  const { user, state, lastSyncedAt, error, syncNow, signOut } = useSync()
  const status = { syncing: 'Syncing', synced: `Synced ${ago(lastSyncedAt)}`, offline: 'Offline, will sync later', error: 'Sync problem', 'signed-out': '', off: '' }[state]
  return (
    <>
      <div className="row">
        <span>{user?.email}<small role="status">{status}</small></span>
        <button type="button" className="btn quiet" disabled={state === 'syncing'} onClick={() => void syncNow()}>Sync now</button>
        <button type="button" className="btn quiet" onClick={() => void signOut()}>Sign out</button>
      </div>
      {error && <p role="alert" className="hint strong">{error}</p>}
      {pushConfigured() && <Devices />}
    </>
  )
}

const BLOCKED = {
  'needs-home-screen': 'On iPhone, tap Share, then Add to Home Screen, and open the app from there to turn notifications on.',
  unsupported: 'This browser cannot show notifications.',
  denied: 'Notifications are blocked for this app. Allow them in your system settings.',
}

function Devices() {
  const { data, notify } = useStore()
  const { user, cloud } = useSync()
  const [devices, setDevices] = useState<Device[]>([])
  const [here, setHere] = useState<string | null | undefined>()
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')
  const blocker = pushBlocker()

  const load = useCallback(async () => {
    const sub = await currentPushSubscription()
    setHere(sub?.endpoint ?? null)
    if (!user || !cloud) return
    if (sub) await cloud.pruneSameDevice(user, sub.endpoint)
    setDevices(await cloud.listDevices(user))
  }, [user, cloud])
  useEffect(() => void load().catch(() => {}), [load])

  const run = async (job: () => Promise<unknown>) => {
    setBusy(true)
    setNote('')
    try {
      await job()
      await load()
    } catch (e) {
      setNote(message(e))
    } finally {
      setBusy(false)
    }
  }
  const remove = (d: Device) =>
    run(async () => {
      if (d.endpoint === here) await unsubscribePush()
      await cloud!.removeDevice(d.id)
      notify(`${deviceName(d.user_agent)} removed`)
    })
  const turnOn = () => run(async () => cloud!.savePushSubscription(user!, await subscribePush(SYNC_CONFIG.vapidPublicKey), { ...DEFAULT_TIMES, ...data.settings.reminders }))
  const known = devices.some((d) => d.endpoint === here)

  return (
    <>
      <h3>Devices that get notifications</h3>
      {devices.map((d) => (
        <div className="row" key={d.id}>
          <span>
            {deviceName(d.user_agent)}
            <small>{d.endpoint === here ? 'This device' : `Added ${new Date(d.created_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`}</small>
          </span>
          <button type="button" className="btn quiet" disabled={busy} aria-label={`Remove ${deviceName(d.user_agent)}`} onClick={() => void remove(d)}>Remove</button>
        </div>
      ))}
      {blocker ? <p className="hint">{BLOCKED[blocker]}</p> : !known && here !== undefined && (
        <button type="button" className="btn big" disabled={busy} onClick={() => void turnOn()}>Turn on for this device</button>
      )}
      {devices.length > 0 && (
        <button type="button" className="link" disabled={busy} onClick={() => void run(async () => {
          const n = (await cloud!.sendTest()).sent
          setNote(n ? `Test sent to ${n} ${n === 1 ? 'device' : 'devices'}.` : 'No device could be reached.')
        })}>Send a test</button>
      )}
      {note && <p role="alert" className="hint strong">{note}</p>}
    </>
  )
}
