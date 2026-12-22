import { useEffect, useMemo, useState } from 'react'
import type { Block, Theme } from './types'
import { addDays, blockLen, blocksOf, evaluate, type Clock } from '../supabase/functions/_shared/rules.ts'
import { CloseDay } from './components/CloseDay'
import { WeekStrip } from './components/WeekStrip'
import { useNow } from './hooks/useNow'
import { closeDay, closeMarks, setMinutes } from './lib/dayLogic'
import { nowMin, toKey } from './lib/time'
import { linkTo, useView } from './lib/view'
import { currentBlock, DayScreen, type DayDialog } from './screens/DayScreen'
import { PlanScreen } from './screens/PlanScreen'
import { WeekScreen } from './screens/WeekScreen'
import { useStore } from './store/AppStore'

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

/** "/?close=2026-12-18" from the evening notification: opens Close the day for that day, once. */
function takeCloseLink(clock: Clock): string | null {
  const v = new URLSearchParams(window.location.search).get('close')
  if (!v) return null
  window.history.replaceState(null, '', `/${window.location.hash}`)
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v <= clock.date ? v : null
  return clock.minutes < 240 ? addDays(clock.date, -1) : clock.date // just after midnight you mean the day before
}

export default function App() {
  const { data, ready, change, toast, undo } = useStore()
  const now = useNow()
  const clock = useMemo<Clock>(() => ({ date: toKey(now), minutes: nowMin(now) }), [now])
  const [dialog, setDialog] = useState<DayDialog>(null)
  // At midnight "today" moves on, but not under an open window: it belongs to the day it was opened on
  const [today, setToday] = useState(clock.date)
  if (!dialog && today !== clock.date) setToday(clock.date)
  const { view, go } = useView(today)
  const [closing, setClosing] = useState<string | null>(null)
  useTheme(data.settings.theme)

  useEffect(() => {
    if (!ready) return
    const date = takeCloseLink(clock)
    if (date) setClosing(date)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready])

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
      else if (e.key === 'n' && view.name === 'day') setDialog({ kind: 'block' })
      else if (e.key === ' ' && view.name === 'day' && !t.closest('button, a')) {
        const b = currentBlock(blocksOf(data, clock.date) as Block[], clock)
        if (view.date === clock.date && b && !evaluate(data, clock.date, clock).off) change((d) => setMinutes(d, clock.date, b.id, d.days[clock.date]?.statuses[b.id] ? undefined : blockLen(b)))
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
        {view.name === 'day' && <DayScreen key={view.date} date={view.date} clock={clock} dialog={dialog} setDialog={setDialog} onCloseDay={setClosing} />}
        {view.name === 'week' && <WeekScreen date={view.date} clock={clock} />}
        {view.name === 'plan' && <PlanScreen clock={clock} />}
      </main>
      {closing && (
        <CloseDay
          data={data}
          date={closing}
          clock={clock}
          onClose={() => setClosing(null)}
          onSave={(v) => {
            change((d) => closeDay(d, closing, closeMarks(d, closing, clock, v)), 'Day closed')
            setClosing(null)
          }}
        />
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
