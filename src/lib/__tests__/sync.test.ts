import { describe, expect, it, vi } from 'vitest'
import type { AppData, Block, DayLog } from '../../types'
import { mergeData, sameSynced, stampChanges } from '../../sync/merge'
import { syncOnce, type RemoteStore } from '../../sync/engine'
import { addDays, blocksOf } from '../../../supabase/functions/_shared/rules.ts'
import { addDayBlock, closeDay, copyBlocks, editDayBlock, removeDayBlock, resetDayToRoutine, setDayOff, setDayResult, setKnows, setMinutes, setNextTip, setNote, setSleep, toggleHabit, touchDay } from '../dayLogic'
import { applyUndo, undoPatch } from '../undo'
import { normalize } from '../../services/storageService'
import { MON, TUE, WED, fresh, idOf, logDay } from './helpers'

/** A day edit each device can make: a usual day, a day off, or marked missed. */
const applyDayMode = (d: AppData, date: string, m: 'ceiling' | 'floor' | 'miss') =>
  m === 'miss' ? setDayResult(d, date, 'missed') : setDayOff(d, date, m === 'floor')
const modeOf = (day: DayLog) => (day.result === 'missed' ? 'miss' : day.off ? 'floor' : 'ceiling')
const label = (d: AppData, i: number) => d.settings.lifeAreas![i].label

/** A device = local data + a commit() that stamps changes like the app store does. */
function device(start: AppData = fresh()) {
  let data = start
  let clock = 1_000
  return {
    get data() {
      return data
    },
    edit(fn: (d: AppData) => void, at = (clock += 10)) {
      const next = structuredClone(data)
      fn(next)
      data = stampChanges(data, next, at)
    },
    apply(incoming: AppData) {
      data = mergeData(data, incoming)
    },
  }
}

/** In-memory cloud copy (stands in for Supabase). */
function cloud() {
  let stored: unknown = null
  let pushes = 0
  const remote: RemoteStore = {
    pull: async () => (stored ? structuredClone(stored) : null),
    push: async (d) => {
      stored = structuredClone(d)
      pushes++
    },
  }
  return { remote, get pushes() { return pushes }, get stored() { return stored as AppData | null } }
}

async function sync(dev: ReturnType<typeof device>, c: ReturnType<typeof cloud>) {
  const r = await syncOnce(dev.data, c.remote)
  if (r.changedLocal) dev.apply(r.merged)
  return r
}

describe('stampChanges', () => {
  it('stamps changed days, sections and tombstones deletions', () => {
    const a = fresh()
    const b = structuredClone(a)
    applyDayMode(b, MON, 'ceiling')
    b.settings.lifeAreas![0].label = 'Growth'
    b.settings.theme = 'dark' // per-device: not a synced change
    const s = stampChanges(a, b, 500)
    expect(s.days[MON].updatedAt).toBe(500)
    expect(s.meta?.sections.settings).toBe(500)
    expect(s.meta?.sections.templates).toBeUndefined()

    const c = structuredClone(s)
    delete c.days[MON]
    expect(stampChanges(s, c, 600).meta?.tombstones[`day:${MON}`]).toBe(600)
  })
  it('a theme-only change is not a synced change', () => {
    const a = fresh()
    const b = structuredClone(a)
    b.settings.theme = 'dark'
    expect(stampChanges(a, b, 1).meta?.sections.settings).toBeUndefined()
  })
})

describe('mergeData', () => {
  it('keeps edits to different days from both devices', () => {
    const mac = device()
    const phone = device()
    mac.edit((d) => applyDayMode(d, MON, 'ceiling'))
    phone.edit((d) => applyDayMode(d, TUE, 'floor'))
    const m = mergeData(mac.data, phone.data)
    expect(modeOf(m.days[MON])).toBe('ceiling')
    expect(modeOf(m.days[TUE])).toBe('floor')
  })
  it('newest edit of the same day wins', () => {
    const mac = device()
    const phone = device()
    mac.edit((d) => applyDayMode(d, MON, 'ceiling'), 100)
    phone.edit((d) => applyDayMode(d, MON, 'miss'), 200)
    expect(modeOf(mergeData(mac.data, phone.data).days[MON])).toBe('miss')
    expect(modeOf(mergeData(phone.data, mac.data).days[MON])).toBe('miss')
  })
  it('deletions stick unless the day was edited again later', () => {
    const mac = device()
    mac.edit((d) => applyDayMode(d, MON, 'ceiling'), 100)
    const phone = device(structuredClone(mac.data))
    mac.edit((d) => delete d.days[MON], 200)
    expect(mergeData(phone.data, mac.data).days[MON]).toBeUndefined()
    phone.edit((d) => applyDayMode(d, MON, 'floor'), 300) // edited after the delete
    expect(modeOf(mergeData(phone.data, mac.data).days[MON])).toBe('floor')
  })
  it('whole sections follow the newest change; theme stays per device', () => {
    const mac = device()
    const phone = device()
    mac.edit((d) => (d.settings.theme = 'dark'), 50)
    phone.edit((d) => (d.settings.lifeAreas![0].label = 'Growth'), 100)
    mac.edit((d) => (d.templates.weekday[0].title = 'Wake & Water'), 150)
    const onMac = mergeData(mac.data, phone.data)
    expect(label(onMac, 0)).toBe('Growth')
    expect(onMac.settings.theme).toBe('dark')
    expect(onMac.templates.weekday[0].title).toBe('Wake & Water')
    expect(mergeData(phone.data, mac.data).settings.theme).toBe('system')
  })
  it('is idempotent and order-independent for synced content', () => {
    const mac = device()
    const phone = device()
    mac.edit((d) => applyDayMode(d, MON, 'ceiling'), 100)
    phone.edit((d) => setDayOff(d, WED, true), 110)
    const ab = mergeData(mac.data, phone.data)
    expect(sameSynced(mergeData(ab, phone.data), ab)).toBe(true)
    expect(sameSynced(ab, mergeData(phone.data, mac.data))).toBe(true)
  })
})

describe('the same day on two devices, before they caught up with each other', () => {
  const pair = (setup: (d: AppData) => void = () => {}) => {
    const mac = device()
    mac.edit(setup, 100)
    const phone = device(structuredClone(mac.data))
    /** Both ways round, and they agree */
    const both = () => {
      const m = mergeData(mac.data, phone.data)
      expect(sameSynced(m, mergeData(phone.data, mac.data))).toBe(true)
      expect(sameSynced(mergeData(phone.data, m), m)).toBe(true)
      return m.days[MON]
    }
    return { mac, phone, both }
  }
  const id = (title: string) => fresh().templates.weekday.find((b) => b.title === title)!.id

  it('ticks from both are kept', () => {
    const { mac, phone, both } = pair()
    mac.edit((d) => setMinutes(d, MON, id('Gym'), 60), 200)
    phone.edit((d) => toggleHabit(d, MON, 'meds'), 300) // has not seen the Mac's tick
    phone.edit((d) => setMinutes(d, MON, id('Reading'), null), 310)
    expect(both()).toMatchObject({ statuses: { [id('Gym')]: 'completed', [id('Reading')]: 'missed' }, minutes: { [id('Gym')]: 60 }, habits: { meds: true } })
  })
  it('a habit ticked on the phone never reopens a day closed on the Mac', () => {
    for (const setup of [() => {}, (d: AppData) => toggleHabit(d, MON, 'brush')]) {
      const { mac, phone, both } = pair(setup)
      mac.edit((d) => closeDay(d, MON, { minutes: { [id('Gym')]: 0 }, habits: ['brush'] }), 200)
      phone.edit((d) => toggleHabit(d, MON, 'meds'), 300)
      phone.edit((d) => setMinutes(d, MON, id('Reading'), 15), 310)
      const day = both()
      expect(day).toMatchObject({ confirmed: true, habits: { brush: true, meds: true }, minutes: { [id('Reading')]: 15 } })
      expect(day.draft).toBeUndefined()
      expect(day.statuses[id('Gym')]).toBe('missed')
      expect(Object.keys(day.statuses)).toHaveLength(13)
    }
  })
  it('a plan changed on one and a tick on the other both count', () => {
    const { mac, phone, both } = pair((d) => setMinutes(d, MON, id('Gym'), 60))
    mac.edit((d) => removeDayBlock(d, MON, id('Reading')), 200)
    phone.edit((d) => setMinutes(d, MON, id('Reading'), 30), 300)
    phone.edit((d) => setMinutes(d, MON, id('Gym'), undefined), 310) // taken back
    const day = both()
    expect(day.blocks.map((b) => b.title)).not.toContain('Reading')
    expect(day.statuses).toEqual({})
    expect(day.minutes).toBeUndefined()
  })
  it('last night on the phone and closing on the Mac do not undo each other, whichever came last', () => {
    for (const [a, b] of [[200, 300], [300, 200]]) {
      const { mac, phone, both } = pair()
      phone.edit((d) => setSleep(d, MON, { bed: '23:00', wake: '06:30' }), a)
      mac.edit((d) => closeDay(d, MON, { minutes: { [id('Gym')]: 0 }, habits: [], why: { [id('Gym')]: 'tired' }, note: 'Long call' }), b)
      expect(both()).toMatchObject({ sleep: { bed: '23:00', wake: '06:30' }, confirmed: true, why: { [id('Gym')]: 'tired' }, note: 'Long call' })
    }
  })
  it('feedback written on the phone survives closing the day on the Mac, whichever came last', () => {
    for (const [a, b] of [[200, 300], [300, 200]]) {
      const { mac, phone, both } = pair()
      phone.edit((d) => setNote(d, MON, 'Office ran late'), a)
      mac.edit((d) => closeDay(d, MON, { minutes: { [id('Gym')]: 0 }, habits: [] }), b)
      expect(both()).toMatchObject({ confirmed: true, note: 'Office ran late', statuses: { [id('Gym')]: 'missed' } })
    }
  })
  it('a tip that arrives later never reopens the day or takes back a verdict', () => {
    const { mac, phone, both } = pair((d) => closeDay(d, MON, { minutes: {}, habits: [] }))
    phone.edit((d) => setDayResult(d, MON, 'unproductive'), 200)
    mac.edit((d) => setNextTip(d, MON, 'Start with ten minutes.'), 300)
    expect(both()).toMatchObject({ result: 'unproductive', next: { text: 'Start with ten minutes.' }, confirmed: true })
  })
  it('what the coach learned never takes back a setting or a day, and can be undone alone', () => {
    const knows = { patterns: [{ id: 'p1', kind: 'trap' as const, text: 'A film after 11 pm costs you the next Workout', days: [MON] }], notTrue: [] }
    const { mac, phone, both } = pair((d) => closeDay(d, MON, { minutes: {}, habits: [] }))
    phone.edit((d) => void (d.settings.lifeAreas![0].label = 'Renamed'), 200)
    phone.edit((d) => setDayResult(d, MON, 'unproductive'), 210)
    mac.edit((d) => setKnows(d, MON, knows), 300)
    expect(both()).toMatchObject({ knows, result: 'unproductive', confirmed: true })
    expect(label(mergeData(mac.data, phone.data), 0)).toBe('Renamed')
    // Moved on to the next day, then one line taken out and put back
    mac.edit((d) => setKnows(d, TUE, knows), 400)
    expect(both()).not.toHaveProperty('knows')
    const before = structuredClone(mac.data)
    mac.edit((d) => setKnows(d, TUE, { patterns: [], notTrue: ['A film after 11 pm costs you the next Workout'] }), 500)
    const patch = undoPatch(before, mac.data)!
    mac.edit((d) => setNote(d, TUE, 'Office ran late'), 600)
    mac.edit((d) => applyUndo(d, patch), 700)
    expect(mac.data.days[TUE]).toMatchObject({ knows, note: 'Office ran late' })
  })
  it('the same block marked on both: the newest wins', () => {
    const { mac, phone, both } = pair()
    phone.edit((d) => setMinutes(d, MON, id('Gym'), null), 200)
    mac.edit((d) => setMinutes(d, MON, id('Gym'), 60), 300)
    expect(both().statuses[id('Gym')]).toBe('completed')
  })
  it('remembers this only for the last two weeks of days, so the data stays small', () => {
    const mac = device()
    for (let i = 0; i < 20; i++) mac.edit((d) => toggleHabit(d, addDays(MON, i), 'meds'))
    expect(Object.values(mac.data.days).filter((d) => d.edits)).toHaveLength(14)
    expect(mac.data.days[MON].edits).toBeUndefined()
    expect(mac.data.days[MON].habits.meds).toBe(true)
  })
})

describe('blocks of the same day changed on two devices, before they caught up', () => {
  const extra = { id: 'x', start: '22:00', end: '23:00', title: 'Dentist', details: '', category: 'other' }
  const block = (d: AppData, title: string) => (blocksOf(d, MON) as Block[]).find((b) => b.title === title)!
  const slide = (title: string, start: string, end: string) => (d: AppData) => editDayBlock(d, MON, { ...block(d, title), start, end })
  /** Starts both the same, lets each change something, then syncs both ways */
  const run = (mac: [(d: AppData) => void, number][], phone: [(d: AppData) => void, number][], setup: (d: AppData) => void = () => {}) => {
    const m = device()
    m.edit(setup, 100)
    const p = device(structuredClone(m.data))
    for (const [fn, at] of mac) m.edit(fn, at)
    for (const [fn, at] of phone) p.edit(fn, at)
    const [a, b] = [m.data, p.data]
    m.apply(b)
    p.apply(a)
    expect(sameSynced(m.data, p.data)).toBe(true)
    const settled = structuredClone(m.data)
    m.apply(b)
    m.apply(a)
    expect(sameSynced(m.data, settled)).toBe(true)
    return m.data
  }
  const times = (d: AppData, title: string) => block(d, title) && `${block(d, title).start} ${block(d, title).end}`
  const [gym, reading] = [slide('Gym', '06:30', '08:00'), slide('Reading', '22:30', '23:00')]

  it('different blocks: both changes stay, whichever came first', () => {
    for (const setup of [() => {}, (d: AppData) => setMinutes(d, MON, blocksOf(d, MON)[0].id, 15), (d: AppData) => toggleHabit(d, MON, 'meds')])
      for (const [a, b] of [[2_000, 3_000], [3_000, 2_000]]) {
        const d = run([[gym, a]], [[reading, b]], setup)
        expect([times(d, 'Gym'), times(d, 'Reading')]).toEqual(['06:30 08:00', '22:30 23:00'])
        expect(d.days[MON].blocks).toHaveLength(13)
      }
  })
  it('the same block: the newest wins', () => {
    const d = run([[slide('Reading', '20:00', '20:30'), 3_000]], [[reading, 2_000]])
    expect(times(d, 'Reading')).toBe('20:00 20:30')
  })
  it('one adds and one deletes: both count, and a tick on what was deleted goes', () => {
    const d = run([[(d) => addDayBlock(d, MON, extra), 2_000]], [[(d) => setMinutes(d, MON, block(d, 'Reading').id, 30), 2_500], [(d) => removeDayBlock(d, MON, block(d, 'Reading').id), 3_000]])
    expect(times(d, 'Dentist')).toBe('22:00 23:00')
    expect(times(d, 'Reading')).toBeUndefined()
    expect(d.days[MON].statuses).toEqual({})
  })
  it('copying a day replaces the plan, except a block added after it', () => {
    const copy = (d: AppData) => void copyBlocks(d, TUE, MON, (blocksOf(d, TUE) as Block[]).slice(0, 3).map((b) => b.id))
    expect(run([[copy, 3_000]], [[reading, 2_000]]).days[MON].blocks).toHaveLength(3)
    expect(run([[copy, 3_000]], [[reading, 4_000]]).days[MON].blocks).toHaveLength(3)
    const d = run([[copy, 3_000]], [[(d) => addDayBlock(d, MON, extra), 4_000]])
    expect(d.days[MON].blocks).toHaveLength(4)
    expect(times(d, 'Dentist')).toBe('22:00 23:00')
  })
  it('undo stays undone after the change already reached the other device', () => {
    for (const setup of [() => {}, (d: AppData) => toggleHabit(d, MON, 'meds')]) {
      const mac = device()
      mac.edit(setup, 100)
      const prev = mac.data
      mac.edit(gym, 2_000)
      const patch = undoPatch(prev, mac.data)
      const phone = device(structuredClone(mac.data))
      mac.edit((d) => applyUndo(d, patch), 3_000)
      mac.apply(phone.data)
      phone.apply(mac.data)
      for (const { data } of [mac, phone]) expect(times(data, 'Gym')).toBe(times(fresh(), 'Gym'))
    }
  })
  it('undo takes back your own change and leaves the other device’s', () => {
    for (const setup of [() => {}, (d: AppData) => setMinutes(d, MON, blocksOf(d, MON)[0].id, 15)]) {
      const mac = device()
      mac.edit(setup, 100)
      const phone = device(structuredClone(mac.data))
      phone.edit(reading, 1_000)
      const prev = mac.data
      mac.edit(gym, 2_000)
      const patch = undoPatch(prev, mac.data)
      mac.apply(phone.data)
      mac.edit((d) => applyUndo(d, patch), 3_000)
      phone.apply(mac.data)
      for (const { data } of [mac, phone]) expect([times(data, 'Gym'), times(data, 'Reading')]).toEqual([times(fresh(), 'Gym'), '22:30 23:00'])
    }
  })
  it('any mix of changes and syncs settles on the same day everywhere', () => {
    let seed = 7
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n
    for (let round = 0; round < 60; round++) {
      const all = [device(), device(), device()]
      let t = 1_000
      for (let i = 0; i < 14; i++) {
        const dev = all[rnd(3)]
        const at = (t += 10) + rnd(25) // clocks that differ a little
        const pick = (d: AppData) => (blocksOf(d, MON) as Block[])[rnd(blocksOf(d, MON).length || 1)]
        const what = rnd(8)
        if (what < 3) dev.apply(all[rnd(3)].data)
        else
          dev.edit((d) => {
            const b = pick(d)
            if (what === 3 || !b) addDayBlock(d, MON, { ...extra, id: `x${round}-${i}` })
            else if (what === 4) removeDayBlock(d, MON, b.id)
            else if (what === 5) setMinutes(d, MON, b.id, rnd(2) ? 15 : null)
            else if (what === 6 && !rnd(3)) resetDayToRoutine(d, MON)
            else editDayBlock(d, MON, { ...b, start: `${10 + rnd(10)}:00`, end: `${20 + rnd(4)}:30` })
          }, at)
      }
      for (let n = 0; n < 2; n++) for (const a of all) for (const b of all) a.apply(b.data)
      expect(sameSynced(all[0].data, all[1].data)).toBe(true)
      expect(sameSynced(all[1].data, all[2].data)).toBe(true)
      const day = all[0].data.days[MON]
      if (day?.blocks.length) expect(Object.keys(day.statuses).filter((id) => !day.blocks.some((b) => b.id === id))).toEqual([])
    }
  })
})

describe('two devices on one day, found in review', () => {
  it('a block added on the Mac survives a tick on a phone that has not caught up', () => {
    const mac = device()
    const phone = device(structuredClone(mac.data))
    const extra = { id: 'x', start: '22:00', end: '23:00', title: 'Dentist', details: '', category: 'other' }
    mac.edit((d) => addDayBlock(d, MON, extra), 2_000)
    phone.edit((d) => setMinutes(d, MON, blocksOf(d, MON)[0].id, 15), 3_000)
    phone.apply(mac.data)
    mac.apply(phone.data)
    for (const { data } of [mac, phone]) {
      expect(data.days[MON].blocks.map((b) => b.title)).toContain('Dentist')
      expect(Object.keys(data.days[MON].statuses)).toHaveLength(1)
    }
  })
  it('a block added on the phone and closing the day on the Mac both stay, whichever came first', () => {
    for (const [close, add] of [[2_000, 3_000], [3_000, 2_000]]) {
      const mac = device()
      const phone = device(structuredClone(mac.data))
      const extra = { id: 'x', start: '22:00', end: '23:00', title: 'Dentist', details: '', category: 'other' }
      phone.edit((d) => addDayBlock(d, MON, extra), add)
      mac.edit((d) => logDay(d, MON), close)
      phone.apply(mac.data)
      mac.apply(phone.data)
      for (const { data } of [mac, phone]) {
        expect(data.days[MON].confirmed).toBe(true)
        expect(data.days[MON].blocks).toHaveLength(14)
        expect(Object.keys(data.days[MON].statuses)).toHaveLength(13)
      }
    }
  })
  it('copies of the same age settle on one, so two open apps never send forever', async () => {
    const c = cloud()
    const start = device()
    for (let i = 0; i < 13; i++) start.edit((d) => logDay(d, addDays(MON, i)))
    const phone = device(structuredClone(start.data)) // a day behind
    start.edit((d) => logDay(d, addDays(MON, 13)))
    const mac = device(structuredClone(start.data))
    const today = addDays(MON, 14)
    const prev = mac.data
    mac.edit((d) => toggleHabit(d, today, 'meds'), 50_000)
    const patch = undoPatch(prev, mac.data)
    await sync(mac, c)
    mac.edit((d) => applyUndo(d, patch), 51_000)
    for (let i = 0; i < 4; i++) for (const dev of [mac, phone]) await sync(dev, c)
    const settled = c.pushes
    for (let i = 0; i < 6; i++) for (const dev of [mac, phone]) await sync(dev, c)
    expect(c.pushes).toBe(settled)
    expect(sameSynced(mac.data, phone.data)).toBe(true)
  })
  it('after clearing everything, a new tick does not bring the old ones back from the phone', () => {
    const mac = device()
    mac.edit((d) => logDay(d, MON))
    const phone = device(structuredClone(mac.data))
    mac.edit((d) => void delete d.days[MON], 5_000)
    mac.edit((d) => toggleHabit(d, MON, 'meds'), 6_000)
    phone.apply(mac.data)
    mac.apply(phone.data)
    for (const { data } of [mac, phone]) {
      expect(data.days[MON].habits).toEqual({ meds: true })
      expect(data.days[MON].statuses).toEqual({})
      expect(data.days[MON].confirmed).toBeUndefined()
    }
  })
})

describe('syncOnce with a shared cloud copy', () => {
  it('first device seeds the cloud; second device receives everything', async () => {
    const c = cloud()
    const mac = device()
    mac.edit((d) => applyDayMode(d, MON, 'ceiling'))
    const r1 = await sync(mac, c)
    expect(r1.pushed).toBe(true)

    const phone = device()
    const r2 = await sync(phone, c)
    expect(r2.changedLocal).toBe(true)
    expect(modeOf(phone.data.days[MON])).toBe('ceiling')
  })
  it('concurrent edits on both devices converge, and idle syncs push nothing', async () => {
    const c = cloud()
    const mac = device()
    const phone = device()
    await sync(mac, c)
    await sync(phone, c)
    mac.edit((d) => applyDayMode(d, MON, 'ceiling'))
    phone.edit((d) => applyDayMode(d, TUE, 'floor'))
    await sync(mac, c)
    await sync(phone, c)
    await sync(mac, c)
    expect(modeOf(mac.data.days[TUE])).toBe('floor')
    expect(modeOf(phone.data.days[MON])).toBe('ceiling')
    expect(sameSynced(mac.data, phone.data)).toBe(true)
    const before = c.pushes
    await sync(mac, c)
    await sync(phone, c)
    expect(c.pushes).toBe(before) // nothing new → no writes
  })
  it('a phone with only defaults never overwrites real history', async () => {
    const c = cloud()
    const mac = device()
    mac.edit((d) => { logDay(d, MON); logDay(d, TUE); d.settings.lifeAreas![0].label = 'Growth' })
    await sync(mac, c)
    const phone = device()
    phone.edit((d) => (d.settings.theme = 'dark')) // only a per-device tweak
    await sync(phone, c)
    expect(Object.keys(phone.data.days)).toHaveLength(2)
    expect(label(phone.data, 0)).toBe('Growth')
    expect(phone.data.settings.theme).toBe('dark')
    expect(Object.keys(c.stored!.days)).toHaveLength(2)
  })
})

describe('the previous version and this one, side by side', () => {
  /** What the previous version saved: areas without ranges, and a meal plan. */
  const older = () => {
    const d = JSON.parse(JSON.stringify(fresh()))
    d.settings.areasVersion = 2
    delete d.settings.rangeLog
    d.settings.lifeAreas = d.settings.lifeAreas.map(({ range: _r, ...a }: { range: unknown }) => a)
    d.mealPlan = { slots: [{ id: 'mine' }], waterGlasses: 9 }
    d.myFoods = [{ id: 'f' }]
    d.days[MON] = { date: MON, blocks: [], statuses: {}, habits: { meds: true }, water: 3, updatedAt: 5 }
    d.meta = { sections: {}, tombstones: {} }
    return d
  }
  it('a new device never wipes the meal plan, and two devices settle', async () => {
    const c = cloud()
    await c.remote.push(older())
    const mac = device()
    const phone = device()
    await sync(mac, c)
    await sync(phone, c)
    expect(mac.data.mealPlan).toEqual({ slots: [{ id: 'mine' }], waterGlasses: 9 })
    expect(c.stored!.mealPlan).toBeDefined()
    expect(c.stored!.myFoods).toBeDefined()
    const before = c.pushes
    for (let i = 0; i < 3; i++) {
      await sync(mac, c)
      await sync(phone, c)
    }
    expect(c.pushes).toBe(before)
  })
  it('when the older version overwrites the shared settings, this one does not fight it', async () => {
    const c = cloud()
    const mac = device(normalize(older()))
    await sync(mac, c)
    await c.remote.push(older())
    const before = c.pushes
    await sync(mac, c)
    await sync(mac, c)
    expect(c.pushes).toBe(before)
    expect(mac.data.settings.areasVersion).toBe(3)
  })
})

describe('undo', () => {
  it('puts back only what the change touched, even after another device changed other days', () => {
    const mac = device()
    mac.edit((d) => logDay(d, MON))
    const prev = mac.data
    mac.edit((d) => { logDay(d, TUE); setDayResult(d, MON, 'missed') })
    const patch = undoPatch(prev, mac.data)
    const phone = device(structuredClone(mac.data))
    phone.edit((d) => setDayOff(d, WED, true), 5000)
    mac.apply(phone.data)
    mac.edit((d) => applyUndo(d, patch), 6000)
    expect(mac.data.days[MON].result).toBeUndefined()
    expect(mac.data.days[TUE]).toBeUndefined()
    expect(mac.data.days[WED].off).toBe('off')
    phone.apply(mac.data) // the undo reaches the phone too
    expect(phone.data.days[TUE]).toBeUndefined()
    expect(phone.data.days[MON].result).toBeUndefined()
  })
  it('on a phone that had not caught up, takes back only its own tap: the day the Mac closed stays closed', () => {
    const start = device()
    start.edit((d) => logDay(d, TUE))
    const mac = device(structuredClone(start.data))
    const phone = device(structuredClone(start.data))
    mac.edit((d) => logDay(d, MON, { Gym: 0 }), 2_000)
    const prev = phone.data
    phone.edit((d) => setMinutes(d, MON, blocksOf(d, MON).find((b) => b.title === 'Reading')!.id, null), 3_000)
    const patch = undoPatch(prev, phone.data)
    phone.apply(mac.data)
    phone.edit((d) => applyUndo(d, patch), 4_000)
    mac.apply(phone.data)
    for (const { data } of [mac, phone]) {
      const day = data.days[MON]
      expect(day.confirmed).toBe(true)
      expect(Object.keys(day.statuses)).toHaveLength(12)
      expect(day.statuses[idOf(data, MON, 'Gym')]).toBe('missed')
      expect(day.statuses[idOf(data, MON, 'Reading')]).toBeUndefined()
      expect(Object.keys(day.habits)).toHaveLength(data.habits.length)
    }
  })
  it('takes back a plan change and keeps ticks that arrived in between', () => {
    const start = device()
    start.edit((d) => setMinutes(d, MON, blocksOf(d, MON)[0].id, 15))
    const mac = device(structuredClone(start.data))
    const phone = device(structuredClone(start.data))
    phone.edit((d) => toggleHabit(d, MON, 'meds'), 2_000)
    const prev = mac.data
    const extra = { id: 'x', start: '22:00', end: '23:00', title: 'Dentist', details: '', category: 'other' }
    mac.edit((d) => addDayBlock(d, MON, extra), 3_000)
    const patch = undoPatch(prev, mac.data)
    mac.apply(phone.data)
    mac.edit((d) => applyUndo(d, patch), 4_000)
    phone.apply(mac.data)
    for (const { data } of [mac, phone]) {
      expect(data.days[MON].blocks.some((b) => b.id === 'x')).toBe(false)
      expect(data.days[MON].habits.meds).toBe(true)
      expect(Object.keys(data.days[MON].statuses)).toHaveLength(1)
    }
  })
  it('covers routine, habits and ranges', () => {
    const mac = device()
    const prev = mac.data
    mac.edit((d) => { d.templates.weekday.pop(); d.habits.pop() })
    const patch = undoPatch(prev, mac.data)
    mac.edit((d) => applyUndo(d, patch))
    expect(mac.data.templates).toEqual(prev.templates)
    expect(mac.data.habits).toEqual(prev.habits)
  })
})

describe('device clocks that disagree', () => {
  it('two edits in the same instant both count, and so does taking the second one back', () => {
    vi.spyOn(Date, 'now').mockReturnValue(5_000)
    const mac = device()
    mac.edit((d) => toggleHabit(d, MON, 'meds'), 5_000)
    const before = mac.data
    mac.edit((d) => toggleHabit(d, MON, 'brush'), 5_000)
    expect(Object.keys(mac.data.days[MON].edits!)).toEqual(expect.arrayContaining(['h:meds', 'h:brush']))
    const undo = undoPatch(before, mac.data)
    const at = mac.data.days[MON].edits!['h:brush']
    mac.edit((d) => applyUndo(d, undo), 5_000)
    expect(mac.data.days[MON].habits.brush).toBeFalsy()
    expect(mac.data.days[MON].edits!['h:brush']).toBeGreaterThan(at)
    vi.restoreAllMocks()
  })

  const DAY = '2026-11-20'
  const BLANK = structuredClone(touchDay(fresh(), DAY))
  const at = (d: AppData, t: number, edit: (d: AppData) => void) => {
    const next = structuredClone(d)
    edit(next)
    return stampChanges(d, next, t)
  }
  it('an edit made after seeing the other device’s change wins, even from a slow clock', () => {
    const base = at(fresh(), 1000, (d) => void (d.days[DAY] = { ...BLANK, updatedAt: 1000 }))
    const mac = at(base, 90_000, (d) => {
      d.days[DAY] = { ...d.days[DAY], off: 'off', updatedAt: 90_000 }
      d.habits = []
      d.weeks['2026-11-16'] = { statuses: { a: true } } as never
    })
    const seen = mergeData(base, mac)
    const phone = at(seen, 60_000, (d) => {
      d.days[DAY] = { ...d.days[DAY], off: undefined, updatedAt: 60_000 }
      d.habits = base.habits
      d.weeks['2026-11-16'] = { statuses: { a: false } } as never
    })
    const merged = mergeData(mac, phone)
    expect(merged.days[DAY].off).toBeUndefined()
    expect(merged.habits).toHaveLength(base.habits.length)
    expect(merged.weeks['2026-11-16']).toMatchObject({ statuses: { a: false } })
  })
  it('a day deleted on a slow clock stays deleted, and can be started again', () => {
    const mac = at(fresh(), 90_000, (d) => void (d.days[DAY] = { ...BLANK, updatedAt: 90_000 }))
    const phone = at(mergeData(fresh(), mac), 60_000, (d) => void delete d.days[DAY])
    expect(mergeData(mac, phone).days[DAY]).toBeUndefined()
    const again = at(phone, 61_000, (d) => void (d.days[DAY] = { ...BLANK, updatedAt: 61_000 }))
    expect(mergeData(mac, again).days[DAY]).toBeDefined()
  })
})
