import { describe, it, expect } from 'vitest'
import { activitySlip, slipCellOf, wbsSlip, NO_SLIP } from './ganttSlip'
import { barTitle, milestoneTitle } from './ganttTitles'
import { makeActivity } from '../testing/factories'
import type { WbsRow } from './ganttRows'

describe('slipCellOf', () => {
  it('signs a slip, classes it, and words the hover text', () => {
    expect(slipCellOf(3, '10-Mar', 'Finish')).toEqual({ text: '+3d', cls: 'slip-late', title: 'Finish later by 3 calendar days (was 10-Mar)' })
    expect(slipCellOf(-1, '10-Mar', 'Finish')).toEqual({ text: '-1d', cls: 'slip-early', title: 'Finish earlier by 1 calendar day (was 10-Mar)' })
    expect(slipCellOf(0, '10-Mar', 'Finish')).toEqual({ text: '0d', cls: '', title: 'Finish unchanged (10-Mar)' })
  })
})

describe('activitySlip', () => {
  const base = makeActivity({ task_code: 'A', early_end: '2026-03-10 16:00' })
  it('is "new" for an activity the compared schedule does not have', () => {
    expect(activitySlip(makeActivity({ task_code: 'N' }), new Map([['A', base]])).text).toBe('new')
    expect(activitySlip(makeActivity({ task_code: 'N' }), null).text).toBe('new')
  })
  it('measures the finish against the compared one in calendar days', () => {
    const cur = makeActivity({ task_code: 'A', early_end: '2026-03-13 16:00' })
    expect(activitySlip(cur, new Map([['A', base]])).text).toBe('+3d')
  })
  it('is blank when either side has no finish', () => {
    const cur = makeActivity({ task_code: 'A', early_end: null })
    expect(activitySlip(cur, new Map([['A', base]]))).toEqual(NO_SLIP)
  })
})

describe('wbsSlip', () => {
  const row = (over: Partial<WbsRow>) => ({ type: 'wbs', finish: null, baseFinish: null, ...over } as unknown as WbsRow)
  it('is blank without a finish, "new" without a compared finish, and measured otherwise', () => {
    expect(wbsSlip(row({}))).toEqual(NO_SLIP)
    expect(wbsSlip(row({ finish: new Date('2026-03-10T16:00:00') })).text).toBe('new')
    expect(wbsSlip(row({ finish: new Date('2026-03-12T16:00:00'), baseFinish: new Date('2026-03-10T16:00:00') })).text).toBe('+2d')
  })
})

describe('hover titles', () => {
  const a = makeActivity({ task_code: 'MEP-020', task_name: 'CRAC unit', early_start: '2026-03-02 08:00', early_end: '2026-05-26 16:00', duration_hrs: 480, calendar_hrs_per_day: 8, total_float_hrs: 0, pct_complete: 25 })
  it('a bar says what it is, when, how long, how much float and how far along', () => {
    const t = barTitle(a)
    expect(t.split('\n')[0]).toBe('MEP-020 — CRAC unit')
    expect(t).toContain('→')
    expect(t).toContain('25% complete')
    expect(t).toContain('Duration:')
    expect(t).toContain('Float:')
  })
  it('a milestone says what it is, its date and its float', () => {
    const t = milestoneTitle(a)
    expect(t.split('\n')).toHaveLength(3)
    expect(t.split('\n')[2]).toMatch(/^Float: /)
  })
})
