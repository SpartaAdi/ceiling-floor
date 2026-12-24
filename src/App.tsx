import { useEffect, useMemo, useRef, useState } from 'react'
import type { Block, Theme } from './types'
import { checkTip, learn } from '../supabase/functions/_shared/coach.ts'
import { addDays, blockLen, blocksOf, evaluate, type Clock } from '../supabase/functions/_shared/rules.ts'
import { CloseDay } from './components/CloseDay'
import { WeekStrip } from './components/WeekStrip'
import { Sheet } from './components/ui'
import { useAskCoach } from './hooks/useAskCoach'
import { useAutoUpdate } from './hooks/useAutoUpdate'
import { useNow } from './hooks/useNow'
import { closeDay, closeMarks, setKnows, setMinutes, setNextTip, toggleHabit } from './lib/dayLogic'
import { dayTitle } from './lib/format'
import { tabTitle } from './lib/now'
import { nowMin, toKey } from './lib/time'
import { linkTo, useView } from './lib/view'
import { currentBlock, DayScreen, type DayDialog } from './screens/DayScreen'
import { PlanScreen } from './screens/PlanScreen'
import { WeekScreen } from './screens/WeekScreen'
import { useStore } from './store/AppStore'
import { useSync } from './sync/SyncProvider'

function useTheme(theme: Theme) {
  useEffect(() => {
    const dark = matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      const t = theme === 'system' ? (dark.matches ? 'dark' : 'light') : theme
      document.documentElement.dataset.theme = t
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', t === 'dark' ? '#0b1311' : '#ffffff')
    }
    apply()
    dark.addEventListener('change', apply)
    return () => dark.removeEventListener('change', apply)
  }, [theme])
}

const KEYS = [['←  →', 'Day before, day after'], ['Space', 'Tick the current block'], ['N', 'Add a block'], ['T', 'Today'], ['W', 'Week'], ['P', 'Plan']]

/**
 * What a tapped notification asks for, once. "/?close=2026-12-18" opens Close the day
 * for that day; "/?did=meds&on=2026-12-18" ticks a habit on that day;
 * "/?habits=2026-12-18" shows that day's habits.
 */
function takeLink(clock: Clock): { close?: string; did?: { id: string; on: string }; habits?: string } {
  const q = new URLSearchParams(window.location.search)
  const [close, id, on, habits] = ['close', 'did', 'on', 'habits'].map((k) => q.get(k))
  if (!close && !id && !habits) return {}
  window.history.replaceState(null, '', `/${window.location.hash}`)
  const past = (v: string | null): v is string => /^\d{4}-\d{2}-\d{2}$/.test(v ?? '') && v! <= clock.date
  if (id) return past(on) ? { did: { id, on } } : {}
  if (past(habits)) return { habits }
  if (past(close)) return { close }
  if (close !== 'today') return {}
  return { close: clock.minutes < 240 ? addDays(clock.date, -1) : clock.date } // just after midnight you mean the day before
}

export default function App() {
  const { data, ready, change, changeQuietly, notify, toast, undo } = useStore()
  const { settled } = useSync()
  const now = useNow()
  const clock = useMemo<Clock>(() => ({ date: toKey(now), minutes: nowMin(now) }), [now])
  const [dialog, setDialog] = useState<DayDialog>(null)
  // At midnight "today" moves on, but not under an open window or while you write: that belongs to the day it was opened on
  const [today, setToday] = useState(clock.date)
  if (!dialog && today !== clock.date && !document.querySelector('textarea:focus')) setToday(clock.date)
  const { view, go } = useView(today)
  const [closing, setClosing] = useState<string | null>(null)
  const [did, setDid] = useState<{ id: string; on: string } | null>(null)
  const [toHabits, setToHabits] = useState<string | null>(null)
  const [keys, setKeys] = useState(false)
  const { canAsk, ask } = useAskCoach()
  const asked = useRef<string | null>(null)
  const [tipAfter, setTipAfter] = useState<{ date: string; told?: boolean } | null>(null)
  const [reading, setReading] = useState(false)
  const lastAsk = useRef(0)
  useTheme(data.settings.theme)
  useAutoUpdate()

  useEffect(() => {
    if (!ready) return
    const link = takeLink(clock)
    if (link.close) setClosing(link.close)
    if (link.did) setDid(link.did)
    if (link.habits) {
      setToHabits(link.habits)
      if (link.habits !== clock.date) go('day', link.habits)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

  useEffect(() => {
    if (!toHabits || view.name !== 'day' || view.date !== toHabits) return
    document.querySelector('.habits')?.scrollIntoView({ block: 'center' })
    setToHabits(null)
  }, [toHabits, view])

  // Once a day is closed, Gemini reads it and writes the tip for the next one
  useEffect(() => {
    if (!tipAfter) return
    setTipAfter(null)
    const { date, told } = tipAfter
    const yesterday = addDays(clock.date, -1)
    if (!canAsk || data.settings.coach?.tips === false || date < yesterday || !(told || data.days[date]?.confirmed)) return
    const id = ++lastAsk.current // only the newest answer counts
    setReading(!!told)
    void ask('tip', { date, minutes: 1439 }, date === yesterday ? clock.minutes : undefined).then((raw) => {
      if (id !== lastAsk.current) return
      setReading(false)
      const text = checkTip(raw)
      changeQuietly((d) => {
        const knows = learn(d, clock.date, raw)
        if (knows) setKnows(d, clock.date, knows)
        if (text && (told || d.days[date]?.confirmed)) setNextTip(d, date, text)
      })
      if (!text && told) notify('Feedback saved. Gemini is busy and reads it later')
    })
  }, [tipAfter, canAsk, ask, data, clock, changeQuietly, notify])

  // No answer yet, because the phone was locked or Gemini was busy: once more, if there is something only Gemini can read
  useEffect(() => {
    const yesterday = addDays(clock.date, -1)
    const [y, t] = [data.days[yesterday], data.days[clock.date]]
    if (!ready || !settled || !canAsk || asked.current === yesterday || !y?.confirmed || !(y.note || t?.sleep || t?.note) || y.next) return
    asked.current = yesterday
    setTipAfter({ date: yesterday })
  }, [ready, settled, canAsk, data, clock])

  // Waits for the latest from your other device, so an older copy never answers for it
  useEffect(() => {
    if (!ready || !settled || !did) return
    setDid(null)
    const habit = data.habits.find((h) => h.id === did.id)
    if (!habit) return
    const when = did.on === clock.date ? '' : `, ${dayTitle(did.on, clock.date)}`
    if (data.days[did.on]?.habits[did.id]) notify(`${habit.label} is already ticked${when}`)
    else change((d) => toggleHabit(d, did.on, did.id), `${habit.label} done${when}`)
  }, [ready, settled, did, data, clock, notify, change])

  useEffect(() => {
    if (ready) document.title = tabTitle(data, clock)
  }, [ready, data, clock])

  useEffect(() => setDialog(null), [view])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName)) return
      const step = view.name === 'week' ? 7 : 1
      if (e.key === 'ArrowLeft' && view.name !== 'plan') go(view.name, addDays(view.date, -step))
      else if (e.key === 'ArrowRight' && view.name !== 'plan') go(view.name, addDays(view.date, step))
      else if (e.key === 't') go('day')
      else if (e.key === 'w') go('week')
      else if (e.key === 'p') go('plan')
      else if (e.key === '?') setKeys(true)
      else if (e.key === 'n' && view.name === 'day') setDialog({ kind: 'block' })
      else if (e.key === ' ' && view.name === 'day' && !t.closest('button, a')) {
        const b = currentBlock(blocksOf(data, clock.date) as Block[], clock)
        if (view.date === clock.date && b && !data.days[clock.date]?.statuses[b.id] && !evaluate(data, clock.date, clock).off) change((d) => setMinutes(d, clock.date, b.id, blockLen(b)), `${b.title} done`)
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, go, data, clock, change])

  if (!ready) return null
  const tab = (name: 'day' | 'week' | 'plan', text: string, className = '') => (
    <a className={className} href={linkTo(name, clock.date, clock.date)} aria-current={view.name === name && (name !== 'day' || view.date === clock.date) ? 'page' : undefined}>{text}</a>
  )
  return (
    <>
      <header>
        <div className="wrap">
          <a className="brand" href="#/" aria-label="Ceiling and floor, today"><i />Ceiling<br />Floor<i /></a>
          <WeekStrip data={data} clock={clock} view={view} go={go} />
          <nav className="tabs" aria-label="Views">
            {tab('day', 'Today', 'only-phone')}
            {tab('week', 'Week')}
            {tab('plan', 'Plan')}
          </nav>
        </div>
      </header>
      <main className="wrap" tabIndex={-1}>
        {view.name === 'day' && <DayScreen key={view.date} date={view.date} clock={clock} dialog={dialog} setDialog={setDialog} onCloseDay={setClosing} coach={{ canAsk, reading, onNews: (date, told) => {
          // While today is open its own tip is rewritten; the feedback of a closed day is for the day after
          const after = date === clock.date && !(told && data.days[date]?.confirmed) ? addDays(date, -1) : date
          asked.current = after
          setTipAfter({ date: after, told })
        } }} />}
        {view.name === 'week' && <WeekScreen date={view.date} clock={clock} />}
        {view.name === 'plan' && <PlanScreen date={view.date} clock={clock} />}
      </main>
      {closing && (
        <CloseDay
          data={data}
          date={closing}
          clock={clock}
          onClose={() => setClosing(null)}
          onSave={(v) => {
            change((d) => closeDay(d, closing, closeMarks(d, closing, clock, v)), 'Day closed')
            asked.current = closing
            setTipAfter({ date: closing })
            setClosing(null)
          }}
        />
      )}
      {keys && (
        <Sheet label="Keyboard shortcuts" onClose={() => setKeys(false)}>
          <h2>Keyboard shortcuts</h2>
          <dl className="keys">
            {KEYS.map(([key, what]) => (
              <div key={key}>
                <dt>{key}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        </Sheet>
      )}
      <div role="status" className="toast-area">
        {toast && (
          <div className="toast" key={toast.id}>
            <span>{toast.text}</span>
            {toast.undo && <button type="button" onClick={undo}>Undo</button>}
          </div>
        )}
      </div>
    </>
  )
}
