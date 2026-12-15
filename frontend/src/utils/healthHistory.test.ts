import { describe, expect, it } from 'vitest'
import fixture from './fixtures/sample-schedule.json'
import { defaultConfig } from './healthChecks'
import { healthHistory, historyChanges } from './healthHistory'
import type { ScheduleCore } from '../types/schedule'

const sample: ScheduleCore = fixture
const cfg = defaultConfig()
const withDate = (d: string | null): ScheduleCore => ({ ...sample, project: { ...sample.project, data_date: d } })

describe('health over time', () => {
  it('orders the points by data date, oldest first, and puts a file with no data date last', () => {
    const pts = healthHistory([
      { label: 'none', dataDate: null, data: sample },
      { label: 'later', dataDate: '2026-04-01 08:00', data: sample },
      { label: 'earlier', dataDate: '2026-02-01 08:00', data: sample },
    ], cfg)
    expect(pts.map(p => p.label)).toEqual(['earlier', 'later', 'none'])
  })

  it('scores each file under the one configuration given, so the points are comparable', () => {
    const [a, b] = healthHistory([
      { label: 'a', dataDate: '2026-02-01 08:00', data: sample },
      { label: 'b', dataDate: '2026-03-01 08:00', data: sample },
    ], cfg)
    expect(a.score).toBe(b.score)
    expect(a.included).toBeGreaterThan(5)
    expect(a.passed).toBeLessThanOrEqual(a.included)
  })

  it('reports a check that flipped between two updates, with its direction', () => {
    const strict = { ...cfg, fs: { ...cfg.fs, target: 99 } }      // 93% finish-to-start passes 90 and fails 99
    const [lenient] = healthHistory([{ label: 'x', dataDate: '2026-02-01 08:00', data: sample }], cfg)
    const [tight] = healthHistory([{ label: 'x', dataDate: '2026-03-01 08:00', data: sample }], strict)
    const changes = historyChanges(lenient, tight)
    expect(changes.some(c => c.key === 'fs' && c.direction === 'worse')).toBe(true)
    expect(historyChanges(tight, lenient).some(c => c.key === 'fs' && c.direction === 'better')).toBe(true)
  })

  it('does not call a check that is absent at either end a change', () => {
    const [a] = healthHistory([{ label: 'a', dataDate: '2026-02-01 08:00', data: sample }], cfg)
    const b = { ...a, checks: { ...a.checks, fs: null } }
    expect(historyChanges(a, b).some(c => c.key === 'fs')).toBe(false)
    expect(healthHistory([{ label: 'd', dataDate: null, data: withDate(null) }], cfg)).toHaveLength(1)
  })
})

describe('the float ledger of one activity across updates', () => {
  const pick = sample.activities.find(a => a.total_float_hrs != null && a.total_float_hrs > 0)!
  const bumped = (hrs: number): ScheduleCore => ({ ...sample, activities: sample.activities.map(a => a.task_code === pick.task_code ? { ...a, total_float_hrs: hrs } : a) })
  const without: ScheduleCore = { ...sample, activities: sample.activities.filter(a => a.task_code !== pick.task_code) }

  it('follows the code through the updates, oldest first, with each file\'s own float', async () => {
    const { floatLedger } = await import('./healthHistory')
    const rows = floatLedger([
      { label: 'later', dataDate: '2026-04-01 08:00', data: bumped(8) },
      { label: 'earlier', dataDate: '2026-03-01 08:00', data: bumped(80) },
    ], pick.task_code)
    expect(rows.map(r => [r.label, r.floatHrs])).toEqual([['earlier', 80], ['later', 8]])
  })

  it('says an update does not have the activity instead of showing zero', async () => {
    const { floatLedger } = await import('./healthHistory')
    const rows = floatLedger([{ label: 'a', dataDate: '2026-03-01 08:00', data: sample }, { label: 'b', dataDate: '2026-04-01 08:00', data: without }], pick.task_code)
    expect(rows[1]).toMatchObject({ found: false, finish: null, floatHrs: null })
  })
})

describe('telling the update on screen from another submission', () => {
  it('gives the same fingerprint to the same parse and another to a revision with the same date and size', async () => {
    const { fingerprint } = await import('./healthHistory')
    const revised: ScheduleCore = { ...sample, activities: sample.activities.map((a, i) => i === 0 ? { ...a, total_float_hrs: (a.total_float_hrs ?? 0) + 8 } : a) }
    expect(fingerprint(sample)).toBe(fingerprint(JSON.parse(JSON.stringify(sample))))
    expect(fingerprint(revised)).not.toBe(fingerprint(sample))
    expect(fingerprint({ ...sample, project: { ...sample.project, data_date: '2020-01-01 08:00' } })).not.toBe(fingerprint(sample))      // the same content on another data date is another update
    const cstr: ScheduleCore = { ...sample, activities: sample.activities.map((a, i) => i === 0 ? { ...a, cstr_type: 'CS_MANDSTART' } : a) }
    // what the engine reschedules from is part of the update: a revision that changes only a calendar or an option is another one
    const withCal = (hrs: number) => ({ ...sample, calendars: [{ clndr_id: '1', day_hr_cnt: hrs }] }) as never
    expect(fingerprint(withCal(9))).not.toBe(fingerprint(withCal(8)))
    expect(fingerprint(withCal(8))).toBe(fingerprint(JSON.parse(JSON.stringify(withCal(8)))))
    const opt = JSON.parse(JSON.stringify(sample)); opt.project.schedule_options = { ...opt.project.schedule_options, retained_logic: !opt.project.schedule_options?.retained_logic }
    expect(fingerprint(opt)).not.toBe(fingerprint(sample))
    expect(fingerprint(cstr)).not.toBe(fingerprint(sample))      // a field the health checks read, outside the float and dates
    expect(revised.activities.length).toBe(sample.activities.length)
  })
})


describe('two submissions of the same data date', () => {
  const first: ScheduleCore = { ...sample, activities: sample.activities.map((a, i) => i === 0 ? { ...a, total_float_hrs: 80 } : a) }
  const second: ScheduleCore = { ...sample, activities: sample.activities.map((a, i) => i === 0 ? { ...a, total_float_hrs: 8 } : a) }
  const code = sample.activities[0].task_code

  it('go in the order they were submitted, whatever order they are handed over in', async () => {
    const { floatLedger } = await import('./healthHistory')
    const day = '2026-03-02 08:00'
    // the file on screen is the newest (order last) and is handed over first, as the component does
    const inputs = [{ label: 'now', dataDate: day, data: second, order: Number.MAX_SAFE_INTEGER }, { label: 'saved', dataDate: day, data: first, order: 1000 }]
    expect(healthHistory(inputs, cfg).map(p => p.label)).toEqual(['saved', 'now'])
    expect(floatLedger(inputs, code).map(r => [r.label, r.floatHrs])).toEqual([['saved', 80], ['now', 8]])
  })
})

describe('float movement between updates', () => {
  const row = (floatHrs: number, hrsPerDay: number) => ({ label: 'x', dataDate: null, found: true, finish: null, floatHrs, hrsPerDay })
  it('converts each update\'s float with its own calendar before subtracting', async () => {
    const { floatMovedDays } = await import('./healthHistory')
    expect(floatMovedDays(row(80, 8), row(80, 10))).toBe(-2)      // 10d then 8d: it moved, though the hours did not
    expect(floatMovedDays(row(80, 8), row(96, 8))).toBe(2)
    expect(floatMovedDays(row(80, 8), { ...row(0, 8), found: false })).toBeNull()
  })
})
