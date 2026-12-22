import { describe, expect, it } from 'vitest'
import { defaultHabits, defaultTemplates } from '../../data/defaults'
import {
  addDays, areaOf, balanceOf, blockLen, DEFAULT_AREAS, dueHabits, evaluate, keepRate, rangesOn, suggestMove, upgradeSettings, weekStartOf, withRangeLog,
  type RBlock, type RDay, type RSettings, type RState,
} from '../../../supabase/functions/_shared/rules.ts'

// December 2026: 14 = Monday … 18 = Friday, 19 = Saturday
const MON = '2026-12-14'
const TUE = '2026-12-15'
const FRI = '2026-12-18'
const SAT = '2026-12-19'
const at = (date: string, hhmm = '12:00') => ({ date, minutes: Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) })

const block = (id: string, start: string, end: string, category: string, title = id): RBlock => ({ id, start, end, title, category, details: '' })
const base = (): RState & { settings: RSettings; days: Record<string, RDay> } => ({
  templates: defaultTemplates(),
  habits: defaultHabits().slice(0, 6),
  days: {},
  settings: upgradeSettings<RSettings>({}),
})
/** Every routine block ticked, except titles given as missed. */
const lived = (s: RState, date: string, missed: string[] = [], only?: string[]): RDay => {
  const blocks = structuredClone(s.templates!.weekday)
  const statuses: Record<string, string> = {}
  for (const b of blocks) if (missed.includes(b.title)) statuses[b.id] = 'missed'
  else if (!only || only.includes(b.title)) statuses[b.id] = 'completed'
  return (s.days![date] = { date, blocks, statuses, habits: {} })
}
const id = (s: RState, date: string, title: string) => s.days![date].blocks!.find((b) => b.title === title)!.id

describe('balance: worked examples', () => {
  it('a full built-in weekday is balanced at 20% off', () => {
    const s = base()
    lived(s, MON)
    const e = evaluate(s, MON, at(TUE))
    expect(e.done).toMatchObject({ deep: 180, fitness: 255, family: 90 })
    expect(e.balance).toEqual({ pct: 20, ok: true, off: [{ id: 'fitness', min: 75 }, { id: 'family', min: -30 }] })
  })
  it('the same day without family is unbalanced by 45%', () => {
    const s = base()
    lived(s, MON, ['Bunny Time'])
    expect(evaluate(s, MON, at(TUE)).balance).toMatchObject({ pct: 45, ok: false })
  })
  it('only an hour of gym is unbalanced by 80%', () => {
    const s = base()
    lived(s, MON, [], ['Gym'])
    s.days[MON].minutes = { [id(s, MON, 'Gym')]: 60 }
    expect(evaluate(s, MON, at(TUE)).balance).toMatchObject({ pct: 80, ok: false })
  })
  it('25% is still balanced, 26% is not, and it never passes 100%', () => {
    const r = { a: { floor: 0, ceiling: 75 } }
    expect(balanceOf({ a: 100 }, r)).toMatchObject({ pct: 25, ok: true })
    expect(balanceOf({ a: 102 }, r)).toMatchObject({ pct: 26, ok: false })
    expect(balanceOf({ a: 0 }, { a: { floor: 60, ceiling: 90 } }).pct).toBe(100)
  })
})

describe('productive score', () => {
  it('is three parts planned time, one part due habits', () => {
    const s = base()
    lived(s, MON)
    expect(evaluate(s, MON, at(TUE))).toMatchObject({ score: 75, result: 'productive' })
    s.days[MON].habits = Object.fromEntries(s.habits!.slice(0, 3).map((h) => [h.id, true]))
    expect(evaluate(s, MON, at(TUE)).score).toBe(88)
  })
  it('time beyond the plan shows in balance but earns no extra credit', () => {
    const s = base()
    s.habits = []
    s.days[MON] = { date: MON, blocks: [block('g', '06:00', '08:00', 'fitness')], statuses: { g: 'completed' }, minutes: { g: 150 }, habits: {} }
    const e = evaluate(s, MON, at(TUE))
    expect(e.done.fitness).toBe(150)
    expect(e.score).toBe(100)
  })
  it('one part alone counts for everything; nothing planned at all is 0', () => {
    const s = base()
    s.days[MON] = { date: MON, custom: true, blocks: [], statuses: {}, habits: { meds: true, triphala: true, steam: true } }
    expect(evaluate(s, MON, at(TUE)).score).toBe(50)
    s.habits = []
    expect(evaluate(s, MON, at(TUE)).score).toBe(0)
  })
  it('office and care blocks are never judged', () => {
    const s = base()
    lived(s, MON, [], ['Office', 'Night Care'])
    expect(evaluate(s, MON, at(TUE))).toMatchObject({ score: 0, result: 'unproductive' })
  })
})

describe('verdicts', () => {
  it('nothing done is Missed, also when every block was marked missed', () => {
    const s = base()
    lived(s, MON)
    s.days[TUE] = { date: TUE, blocks: [], statuses: {}, habits: {} }
    expect(evaluate(s, TUE, at(FRI))).toMatchObject({ result: 'missed', balance: null })
    lived(s, TUE, s.templates!.weekday.map((b) => b.title))
    expect(evaluate(s, TUE, at(FRI)).result).toBe('missed')
  })
  it('days before the first logged one have no verdict', () => {
    const s = base()
    lived(s, TUE)
    expect(evaluate(s, MON, at(FRI)).result).toBe('none')
    expect(evaluate(base(), MON, at(FRI)).result).toBe('none')
  })
  it('an old day with only meals or water logged is Not productive, not Missed', () => {
    const s = base()
    s.days[MON] = { date: MON, blocks: [], statuses: {}, habits: {}, water: 4 }
    expect(evaluate(s, MON, at(TUE))).toMatchObject({ result: 'unproductive', balance: null })
    s.days[MON] = { date: MON, blocks: [], statuses: {}, habits: {}, meals: { lunch: { status: 'done' } } }
    expect(evaluate(s, MON, at(TUE)).result).toBe('unproductive')
  })
  it('days off and old light or break passes do not count', () => {
    const s = base()
    lived(s, MON).off = 'off'
    lived(s, TUE).pass = 'light'
    expect(evaluate(s, MON, at(FRI))).toMatchObject({ result: 'off', off: true, balance: null })
    expect(evaluate(s, TUE, at(FRI)).result).toBe('off')
  })
  it('your own verdict wins', () => {
    const s = base()
    lived(s, MON, [], ['Office']).result = 'productive'
    expect(evaluate(s, MON, at(TUE))).toMatchObject({ result: 'productive', changed: true })
  })
  it('today is open until it reaches 70, never Not productive before it is closed', () => {
    const s = base()
    lived(s, FRI, [], ['Gym'])
    expect(evaluate(s, FRI, at(FRI)).result).toBe('open')
    s.days[FRI].confirmed = true
    expect(evaluate(s, FRI, at(FRI))).toMatchObject({ result: 'unproductive', closed: true })
    lived(s, FRI)
    expect(evaluate(s, FRI, at(FRI)).result).toBe('productive')
  })
})

describe('closing', () => {
  it('a past day you touched but never closed is not final; days from before this version are', () => {
    const s = base()
    lived(s, MON, [], ['Gym']).draft = true
    lived(s, TUE, [], ['Gym'])
    expect(evaluate(s, MON, at(FRI)).closed).toBe(false)
    expect(evaluate(s, TUE, at(FRI)).closed).toBe(true)
    expect(evaluate(s, '2026-12-16', at(FRI))).toMatchObject({ closed: false, logged: false, result: 'missed' })
    expect(keepRate(s, 'Reading', FRI)).toEqual({ kept: 0, of: 1 })
  })
})

describe('today and plans', () => {
  it('unticked blocks count as expected and are listed once they have ended; missed ones do not', () => {
    const s = base()
    const e = evaluate(s, FRI, at(FRI, '09:00'))
    expect(e.use).toMatchObject({ deep: 180, fitness: 255, family: 90 })
    expect(e.done.fitness).toBe(0)
    expect(e.open).toHaveLength(4) // Reset, Yoga, Prep, Gym
    lived(s, FRI, ['Gym'], [])
    expect(evaluate(s, FRI, at(FRI, '09:00')).use.fitness).toBe(135)
  })
  it('a closed day only counts what was done', () => {
    const s = base()
    lived(s, FRI, [], ['Gym']).confirmed = true
    expect(evaluate(s, FRI, at(FRI)).use).toMatchObject({ deep: 0, fitness: 120, family: 0 })
  })
  it('an empty weekend routine has no balance to judge', () => {
    const s = base()
    s.templates!.weekend = []
    expect(evaluate(s, SAT, at(FRI))).toMatchObject({ phase: 'future', planned: 0, balance: null, result: 'open' })
    expect(evaluate(s, SAT, at(SAT))).toMatchObject({ phase: 'today', balance: null, result: 'open' })
  })
  it('a future day is judged by its plan', () => {
    expect(evaluate(base(), SAT, at(FRI)).balance).toMatchObject({ pct: 18, ok: true })
  })
  it('a day you cleared yourself stays empty', () => {
    const s = base()
    s.days[FRI] = { date: FRI, custom: true, blocks: [], statuses: {}, habits: {} }
    expect(evaluate(s, FRI, at(FRI)).planned).toBe(0)
  })
})

describe('minutes and areas', () => {
  it('blocks past midnight and to 23:59 keep their real length', () => {
    expect(blockLen(block('s', '22:00', '06:00', 'rest'))).toBe(480)
    expect(blockLen(block('s', '22:00', '23:59', 'deep'))).toBe(120)
  })
  it('your own categories follow the area you linked; deleted ones count nowhere', () => {
    const set = upgradeSettings<RSettings>({ categories: [{ id: 'cat-1', label: 'Course', color: '#000', facet: 'deep' }, { id: 'cat-2', label: 'Job', color: '#000', facet: 'office' }] })
    expect(areaOf(set, 'cat-1')).toBe('deep')
    expect(areaOf(set, 'cat-2')).toBeNull()
    expect(areaOf(set, 'cat-gone')).toBeNull()
  })
  it('care and health moved out of fitness; office and meals are not judged', () => {
    const set = upgradeSettings<RSettings>({})
    for (const c of ['care', 'health', 'work', 'meal', 'rest', 'other']) expect(areaOf(set, c)).toBeNull()
    expect(areaOf(set, 'mind')).toBe('fitness')
  })
})

describe('upgrading life areas', () => {
  const old = (): RSettings => ({
    areasVersion: 2,
    lifeAreas: [
      { id: 'deep', label: 'Work & Growth', color: '#2563EB', categories: ['deep', 'learning'], weight: 45, goal: { weekday: 60, weekend: 240 } },
      { id: 'fitness', label: 'Fitness & Care', color: '#0D9488', categories: ['fitness', 'mind', 'health', 'care'], weight: 35 },
      { id: 'family', label: 'My people', color: '#DB2777', categories: ['family', 'relax'], weight: 20 },
      { id: 'office', label: 'Office', color: '#64748B', categories: ['work'], weight: 0 },
      { id: 'chores', label: 'Routine & Chores', color: '#A16207', categories: ['meal', 'rest'], weight: 0 },
      { id: 'music', label: 'Music', color: '#22C55E', categories: ['cat-m'], weight: 0 },
    ],
  } as unknown as RSettings)
  it('adds ranges, keeps names you chose, renames untouched defaults, folds Office and Chores away', () => {
    const s = upgradeSettings(old())
    expect(s.areasVersion).toBe(3)
    expect(s.lifeAreas!.filter((a) => !a.hidden).map((a) => a.label)).toEqual(['Work & Growth', 'Body & Mind', 'My people', 'Music'])
    expect(s.lifeAreas!.find((a) => a.id === 'fitness')).toMatchObject({ categories: ['fitness', 'mind'], range: { weekday: { floor: 90, ceiling: 180 }, weekend: { floor: 90, ceiling: 210 } } })
    expect(s.lifeAreas!.find((a) => a.id === 'music')!.range).toBeUndefined()
    expect(areaOf(s, 'work')).toBeNull()
    expect(areaOf(s, 'cat-m')).toBe('music')
  })
  it('gives the same result on every device and every load', () => {
    const once = upgradeSettings(old())
    expect(upgradeSettings(structuredClone(once))).toEqual(once)
    expect(upgradeSettings(old())).toEqual(once)
    expect(upgradeSettings<RSettings>({}).lifeAreas).toEqual(DEFAULT_AREAS)
  })
  it('a new range counts from that day on; earlier days keep theirs', () => {
    let set = upgradeSettings<RSettings>({})
    set.lifeAreas!.find((a) => a.id === 'fitness')!.range!.weekday = { floor: 60, ceiling: 300 }
    set = withRangeLog(set, FRI)
    expect(rangesOn(set, TUE).fitness).toEqual({ floor: 90, ceiling: 180 })
    expect(rangesOn(set, FRI).fitness).toEqual({ floor: 60, ceiling: 300 })
    const again = withRangeLog(set, FRI)
    expect(again.rangeLog).toEqual(set.rangeLog)
    // Removed later: old days still judge it
    again.lifeAreas!.find((a) => a.id === 'fitness')!.hidden = true
    const gone = withRangeLog(again, SAT)
    expect(rangesOn(gone, SAT).fitness).toBeUndefined()
    expect(rangesOn(gone, TUE).fitness).toBeDefined()
    expect(areaOf(gone, 'fitness', SAT)).toBeNull()
    expect(areaOf(gone, 'fitness', TUE)).toBe('fitness')
  })
})

describe('rebalance', () => {
  it('moves 30m from Evening Sitting to family at 5:40 pm', () => {
    const s = base()
    lived(s, FRI, [], ['Yoga & Mind', 'Gym Prep', 'Gym', 'Morning Sitting'])
    const m = suggestMove(s, FRI, at(FRI, '17:40'))!
    expect(m).toMatchObject({ to: 'family', minutes: 30 })
    expect(m.from.title).toBe('Evening Sitting')
    expect(m.into?.title).toBe('Bunny Time')
  })
  it('never takes the giving area under its floor or leaves less than 30m', () => {
    const s = base()
    s.days[FRI] = { date: FRI, custom: true, blocks: [block('a', '18:00', '19:45', 'deep'), block('b', '20:00', '20:30', 'family')], statuses: {}, habits: {} }
    expect(suggestMove(s, FRI, at(FRI, '17:00'))).toMatchObject({ minutes: 15 }) // 1h45 of growth, floor 1h30
    s.days[FRI].blocks = [block('a', '18:00', '18:40', 'deep'), block('c', '08:00', '11:00', 'deep')]
    expect(suggestMove(s, FRI, at(FRI, '17:00'))).toBeNull()
  })
  it('nothing left ahead or a closed day: no suggestion', () => {
    const s = base()
    expect(suggestMove(s, FRI, at(FRI, '22:30'))).toBeNull()
    lived(s, FRI).confirmed = true
    expect(suggestMove(s, FRI, at(FRI, '12:00'))).toBeNull()
  })
})

describe('habits and history', () => {
  it('due habits follow chosen days and times a week', () => {
    const s = base()
    s.habits = [{ id: 'a', label: 'A', kind: 'daily', days: [5] }, { id: 'b', label: 'B', kind: 'daily', perWeek: 1 }]
    expect(dueHabits(s, MON).map((h) => h.id)).toEqual([])
    expect(dueHabits(s, SAT).map((h) => h.id)).toEqual(['a'])
    expect(dueHabits(s, addDays(SAT, 1)).map((h) => h.id)).toEqual(['b'])
    expect(weekStartOf(SAT)).toBe(MON)
  })
  it('keep rate looks at logged days that had the block', () => {
    const s = base()
    lived(s, MON, ['Reading'])
    lived(s, TUE)
    lived(s, '2026-12-16', ['Reading'])
    s.days['2026-12-17'] = { date: '2026-12-17', blocks: structuredClone(s.templates!.weekday), statuses: {}, habits: {} } // never logged: not held against you
    expect(keepRate(s, 'Reading', FRI)).toEqual({ kept: 1, of: 3 })
    expect(keepRate(s, ' reading ', FRI).of).toBe(3)
  })
})
