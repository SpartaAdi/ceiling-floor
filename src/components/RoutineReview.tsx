import { useEffect, useMemo, useState } from 'react'
import { afterAnswer, ANSWERS, applyAnswer, checkRoutine, suggestRoutine, type Suggestion } from '../../supabase/functions/_shared/coach.ts'
import { addDays, areaOf, startMin, type Balance, type Clock } from '../../supabase/functions/_shared/rules.ts'
import type { Answer, Block } from '../types'
import { useAskCoach } from '../hooks/useAskCoach'
import { balanceText, clockLabel, spanLabel } from '../lib/format'
import { useStore } from '../store/AppStore'
import { colorVars, Sheet } from './ui'

type Said = Record<string, { why: Answer['why']; text?: string }>

/** The routine the coach suggests, why, and your say in it. Nothing changes until you take it over. */
export function RoutineReview({ clock, balanceOf, onClose }: { clock: Clock; balanceOf: (blocks: Block[]) => Balance | null; onClose: () => void }) {
  const { data, change, notify } = useStore()
  const { canAsk, ask } = useAskCoach()
  const mine = data.templates.weekday
  const routine = JSON.stringify(mine)
  const own = useMemo(() => suggestRoutine(data, clock), [data, clock])
  const [ai, setAi] = useState<{ of: string; suggestion: Suggestion } | null>(null)
  const [asking, setAsking] = useState(canAsk)
  const [round, setRound] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const [said, setSaid] = useState<Said>({})

  // Gemini reads the notes; its answer counts only when it passes the same rules
  useEffect(() => {
    if (!canAsk) return
    let alive = true
    setAsking(true)
    void ask('routine', clock).then((raw) => {
      if (!alive) return
      const suggestion = checkRoutine(data, clock, raw)
      setAi(suggestion && { of: routine, suggestion })
      setAsking(false)
    })
    return () => {
      alive = false
    }
    // Once when it opens, and once for each new version
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, canAsk])

  const s = ai?.of === routine ? ai.suggestion : own
  const answers = Object.entries(said).filter(([, a]) => a.why !== 'text' || a.text?.trim())
  const unread = s.by === 'rules' && round > 0 && data.settings.coach?.answers?.some((a) => a.why === 'text')
  const gone = s.changes.filter((c) => !c.to)
  const rows = [
    ...s.blocks.map((b) => ({ id: b.id, title: b.title, category: b.category, start: b.start, end: b.end, change: s.changes.find((c) => c.id === b.id), gone: false })),
    ...gone.map((c) => ({ id: c.id, title: c.title, category: mine.find((b) => b.id === c.id)?.category ?? 'other', start: c.from![0], end: c.from![1], change: c, gone: true })),
  ].sort((a, b) => startMin(a) - startMin(b))
  const balance = balanceOf(s.blocks as Block[])

  /** Your answers, kept for this version and the next ones */
  const keep = (c = data.settings.coach) => answers.reduce((all, [id, a]) => applyAnswer(all, s, { id, ...a }, clock.date), c)
  const set = (id: string, a?: Said[string]) =>
    setSaid((v) => {
      const { [id]: _was, ...rest } = v
      return a ? { ...rest, [id]: a } : rest
    })
  const another = () => {
    change((d) => void (d.settings.coach = keep(d.settings.coach)))
    setSaid({})
    setOpen(null)
    setAi(null)
    setRound(round + 1)
  }
  const take = () => {
    change((d) => {
      d.templates.weekday = structuredClone(s.blocks) as Block[]
      d.settings.coach = { ...afterAnswer(d.settings.coach, clock.date), target: { bed: s.bed, wake: s.wake } }
    }, s.changes.length ? 'New weekday routine' : 'Your routine stays')
    onClose()
  }
  const later = () => {
    const wait = addDays(clock.date, 7)
    change((d) => void (d.settings.coach = { ...keep(d.settings.coach), wait }))
    notify('I will ask again in a week')
    onClose()
  }
  const stop = () => {
    change((d) => void (d.settings.coach = { ...afterAnswer(d.settings.coach, clock.date), fixed: clock.date }), 'Your routine is set')
    onClose()
  }

  if (asking)
    return (
      <Sheet label="Routine review" wide onClose={onClose}>
        <div className="top" role="status">
          <h2>Reading your days</h2>
          <p>This can take half a minute</p>
        </div>
        <div className="actions">
          <button type="button" className="btn quiet" onClick={() => setAsking(false)}>Do not wait</button>
        </div>
      </Sheet>
    )
  const n = s.changes.length
  return (
    <Sheet label="Routine review" wide onClose={onClose}>
      <div className="top" aria-live="polite">
        <h2>{n ? `${n} ${n === 1 ? 'change' : 'changes'} to your weekdays` : 'Your routine fits you'}</h2>
        <p>Up at {clockLabel(s.wake)}, in bed by {clockLabel(s.bed)}{balance && `. ${balanceText(balance)}`}</p>
      </div>
      <div className="scroll">
        {unread && <p className="hint strong">Only Gemini can read your own words, and it {canAsk ? 'did not answer this time' : 'is not connected here'}. Pick one of the reasons too.</p>}
        {s.by === 'ai' && <p className="hint">Written by Gemini from your notes, then checked for overlaps, sleep and balance.</p>}
        <p className="hint">Does a block not work for you? Tap it and say why.</p>
        <ul>
          {rows.map((r) => (
            <li key={r.id} className={`plan-row ${r.gone ? 'gone-row' : ''} ${r.change ? 'changed' : ''}`} style={colorVars(data, areaOf(data.settings, r.category, clock.date))}>
              <button type="button" className="row" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
                <i className="bar" aria-hidden />
                <span>
                  <b>{r.title}</b>
                  <small>{r.gone ? 'Dropped' : spanLabel(r.start, r.end)}{r.change?.from && !r.gone && `, was ${spanLabel(...r.change.from)}`}{!r.change?.from && r.change && ', new'}</small>
                  {r.change && <small>{r.change.why}</small>}
                </span>
                {said[r.id] && open !== r.id && <small>{ANSWERS.find(([k]) => k === said[r.id].why)?.[1] ?? 'Your words'}</small>}
              </button>
              {open === r.id && (
                <div className="say">
                  <div className="chips" role="group" aria-label={`What about ${r.title}?`}>
                    {ANSWERS.map(([why, text]) => (
                      <button key={why} type="button" aria-pressed={said[r.id]?.why === why} onClick={() => set(r.id, said[r.id]?.why === why ? undefined : { why, text: said[r.id]?.text })}>{text}</button>
                    ))}
                  </div>
                  <label>
                    In your own words
                    <input type="text" maxLength={200} value={said[r.id]?.text ?? ''} onChange={(e) => set(r.id, { why: said[r.id]?.why ?? 'text', text: e.target.value })} />
                  </label>
                </div>
              )}
            </li>
          ))}
        </ul>
        <button type="button" className="link" onClick={stop}>My routine is set, stop the reviews</button>
      </div>
      <div className="actions three">
        {answers.length ? (
          <button type="button" className="btn" onClick={another}>Another version</button>
        ) : (
          <button type="button" className="btn" onClick={take}>{n ? 'Use this routine' : 'Keep it'}</button>
        )}
        <button type="button" className="btn quiet" onClick={later}>Ask in a week</button>
        <button type="button" className="btn quiet" onClick={onClose}>Close</button>
      </div>
    </Sheet>
  )
}
