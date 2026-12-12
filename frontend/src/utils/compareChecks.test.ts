import { describe, it, expect } from 'vitest'
import { actualDateChanges, baselineExecutionIndex, constraintChanges, finishSlipDays } from './compareChecks'

import type { Activity, Schedule } from '../types/schedule'
import { makeActivity, makeSchedule } from '../testing/factories'

const pair = (base: Partial<Activity>, cur: Partial<Activity>) =>
  ({ code: 'A1', base: makeActivity(base), cur: makeActivity(cur) })

describe('actualDateChanges', () => {
  it('flags a moved actual and a withdrawn actual', () => {
    const r = actualDateChanges([
      pair({ act_start: '2026-02-01 08:00' }, { act_start: '2026-02-03 08:00' }),
      pair({ act_start: '2026-02-01 08:00', act_end: '2026-02-10 16:00' }, { act_start: '2026-02-01 08:00', act_end: null }),
    ])
    expect(r.map(x => x.changes.map(c => [c.label, c.now]))).toEqual([
      [['Actual start', '2026-02-03 08:00']],
      [['Actual finish', null]],
    ])
  })

  it('does not flag new progress', () => {
    expect(actualDateChanges([pair({ act_start: null }, { act_start: '2026-02-03 08:00' })])).toEqual([])
  })
})

describe('constraintChanges', () => {
  it('flags added, removed and re-dated constraints only', () => {
    const r = constraintChanges([
      pair({}, { cstr_type: 'CS_MEOB', cstr_date: '2026-09-01' }),
      pair({ cstr_type: 'CS_MEOB', cstr_date: '2026-09-01' }, {}),
      pair({ cstr_type: 'CS_MEOB', cstr_date: '2026-09-01' }, { cstr_type: 'CS_MEOB', cstr_date: '2026-10-01' }),
      pair({ cstr_type: 'CS_MEOB', cstr_date: '2026-09-01' }, { cstr_type: 'CS_MEOB', cstr_date: '2026-09-01' }),
    ])
    expect(r).toHaveLength(3)
  })
})

describe('finishSlipDays', () => {
  it('measures the displayed finish in calendar days: later is positive, earlier negative', () => {
    const a = (f: Partial<Activity>) => makeActivity({ act_end: null, early_end: null, ...f })
    expect(finishSlipDays(a({ early_end: '2026-03-13 17:00' }), a({ early_end: '2026-03-10 17:00' }))).toBe(3)
    expect(finishSlipDays(a({ early_end: '2026-03-09 17:00' }), a({ early_end: '2026-03-10 17:00' }))).toBe(-1)
    // a completed activity is measured on its actual finish
    expect(finishSlipDays(a({ act_end: '2026-03-12 12:00', early_end: '2026-03-20 17:00' }), a({ early_end: '2026-03-10 12:00' }))).toBe(2)
    expect(finishSlipDays(a({}), a({ early_end: '2026-03-10 17:00' }))).toBeNull()
  })
})

describe('finishVerdict', () => {
  const kept = { pct: 90, baseCount: 20, driverChanged: false }
  it('reads a later finish as a slip, whatever else changed', async () => {
    const { finishVerdict } = await import('./compareChecks')
    expect(finishVerdict(5, kept, 30).cls).toBe('v-slip')
  })
  it('credits an earlier finish only when the driving logic survived', async () => {
    const { finishVerdict } = await import('./compareChecks')
    expect(finishVerdict(-8, kept, 30)).toEqual({ cls: 'v-gain', chips: [] })
    const replanned = finishVerdict(-8, { pct: 14, baseCount: 96, driverChanged: 'A100' }, 0)
    expect(replanned.cls).toBe('v-hold')
    expect(replanned.chips).toEqual(['finish driver changed', '14% of the longest path kept', 'data date unchanged: a re-plan, not progress'])
  })
  it('says nothing about the data date when the finish did not move', async () => {
    const { finishVerdict } = await import('./compareChecks')
    expect(finishVerdict(0, kept, 0)).toEqual({ cls: 'v-hold', chips: [] })
  })
})

describe('finishDrivers', () => {
  const mk = (id: number, code: string, over: Partial<Activity> = {}): Activity => ({
    task_id: id, task_code: code, task_name: code, duration_hrs: 40, calendar_hrs_per_day: 8, is_longest_path: true,
    early_start: '2026-03-02T08:00:00', act_start: null, predecessors: [], successors: [], cstr_type: null, cstr_date: null,
    cstr_type2: null, cstr_date2: null, ...over,
  } as unknown as Activity)
  const sched = (acts: Activity[]) => ({ project: {}, activities: acts } as unknown as import('../types/schedule').Schedule)

  it('marks what changed on each activity of the current longest path', async () => {
    const { finishDrivers } = await import('./compareChecks')
    const base = sched([mk(1, 'A'), mk(2, 'B', { early_start: '2026-03-09T08:00:00' }), mk(3, 'C')])
    const cur = sched([
      mk(1, 'A'),
      mk(2, 'B', { duration_hrs: 80, early_start: '2026-03-16T08:00:00', predecessors: [{ task_id: 1, type: 'PR_FS', lag_hrs: 0 }] as Activity['predecessors'] }),
      mk(4, 'D', { duration_hrs: 24, early_start: '2026-03-20T08:00:00' }),
      mk(3, 'C', { is_longest_path: false }),
    ])
    const d = finishDrivers(base, cur)
    expect(d.path.map(p => p.code)).toEqual(['A', 'B', 'D'])
    expect(d.path[1]).toMatchObject({ durationDays: 5, startDays: 7, logicEdited: true, added: false })
    expect(d.path[2]).toMatchObject({ added: true })
    expect(d.left).toEqual([{ code: 'C', name: 'C', removed: false }])
    expect(d.durationEditDays).toBe(5)
    expect(d.addedDays).toBe(3)
  })
})

describe('baselineExecutionIndex', () => {
  // The earlier file is the baseline; the current data date is 2026-03-01.
  const sched = (acts: Activity[], dd: string) => makeSchedule(acts, { data_date: dd }) as unknown as Schedule
  const act = (code: string, over: Partial<Activity>) => makeActivity({ task_code: code, task_id: code.charCodeAt(0), ...over })

  it('is activities finished over activities the earlier file had finishing by the data date', () => {
    const base = sched([
      act('A', { early_end: '2026-02-10 16:00' }),   // due, done
      act('B', { early_end: '2026-02-20 16:00' }),   // due, not done
      act('C', { early_end: '2026-02-25 16:00' }),   // due, done
      act('D', { early_end: '2026-04-01 16:00' }),   // not due yet
    ], '2026-01-15 00:00')
    const cur = sched([
      act('A', { status: 'TK_Complete', act_end: '2026-02-10 16:00' }),
      act('B', { status: 'TK_Active', early_end: '2026-03-10 16:00' }),
      act('C', { status: 'TK_Complete', act_end: '2026-02-27 16:00' }),
      act('D', { status: 'TK_NotStart', early_end: '2026-04-01 16:00' }),
    ], '2026-03-01 00:00')
    const r = baselineExecutionIndex(base, cur)!
    expect(r.planned).toBe(3)
    expect(r.completed).toBe(2)
    expect(r.bei).toBeCloseTo(2 / 3)
    expect(r.notDone.map(a => a.task_code)).toEqual(['B'])
  })

  it('counts an activity finished early in the numerator, so the index can pass 1', () => {
    const base = sched([
      act('A', { early_end: '2026-02-10 16:00' }),   // due, done
      act('B', { early_end: '2026-02-20 16:00' }),   // due, not done
      act('E', { early_end: '2026-04-01 16:00' }),   // not due yet, finished early
    ], '2026-01-15 00:00')
    const cur = sched([
      act('A', { status: 'TK_Complete', act_end: '2026-02-10 16:00' }),
      act('B', { status: 'TK_Active', early_end: '2026-03-10 16:00' }),
      act('E', { status: 'TK_Complete', act_end: '2026-02-26 16:00' }),
    ], '2026-03-01 00:00')
    const r = baselineExecutionIndex(base, cur)!
    expect(r.planned).toBe(2)
    expect(r.completed).toBe(2)
    expect(r.bei).toBe(1)
    expect(r.notDone.map(a => a.task_code)).toEqual(['B'])   // still outstanding, though the index is 1
  })

  it('counts an activity missing from the current file as not done, and says so', () => {
    const base = sched([act('A', { early_end: '2026-02-10 16:00' }), act('B', { early_end: '2026-02-12 16:00' })], '2026-01-15 00:00')
    const cur = sched([act('A', { status: 'TK_Complete', act_end: '2026-02-10 16:00' })], '2026-03-01 00:00')
    const r = baselineExecutionIndex(base, cur)!
    expect(r.planned).toBe(2)
    expect(r.completed).toBe(1)
    expect(r.absent).toBe(1)
  })

  it('leaves out level-of-effort and WBS summary activities', () => {
    const base = sched([
      act('A', { early_end: '2026-02-10 16:00' }),
      act('L', { early_end: '2026-02-10 16:00', task_type: 'TT_LOE' }),
      act('W', { early_end: '2026-02-10 16:00', task_type: 'TT_WBS' }),
    ], '2026-01-15 00:00')
    const cur = sched([act('A', { status: 'TK_Complete', act_end: '2026-02-10 16:00' })], '2026-03-01 00:00')
    expect(baselineExecutionIndex(base, cur)!.planned).toBe(1)
  })

  it('is null when nothing was due or the current file has no data date', () => {
    const base = sched([act('A', { early_end: '2026-06-10 16:00' })], '2026-01-15 00:00')
    expect(baselineExecutionIndex(base, sched([act('A', {})], '2026-03-01 00:00'))).toBeNull()
    expect(baselineExecutionIndex(base, makeSchedule([act('A', {})], { data_date: null }) as unknown as Schedule)).toBeNull()
  })
})
