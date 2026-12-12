import { describe, it, expect } from 'vitest'
import {
  biggestMovers, criticalEntered, criticalLeft, dateChanges, durationChanges, floatErosion, linkTotals,
  logicChanges, matchByCode, milestoneDomain, milestoneMoves, msBetween,
} from './compareChanges'
import { makeActivity } from '../testing/factories'
import type { Activity } from '../types/schedule'
import type { MatchedPair } from './compareChecks'

// A task id that differs for every code (P1 and P2 must not collide).
const idOf = (code: string) => [...code].reduce((h, c) => h * 31 + c.charCodeAt(0), 7)
const act = (code: string, over: Partial<Activity> = {}) => makeActivity({ task_code: code, task_id: idOf(code), ...over })
const pair = (code: string, base: Partial<Activity>, cur: Partial<Activity>): MatchedPair => ({ code, base: act(code, base), cur: act(code, cur) })

describe('matchByCode', () => {
  it('pairs by activity code and keeps what has no partner on either side', () => {
    const m = matchByCode([act('A'), act('B'), act('N')], [act('A'), act('B'), act('R')])
    expect(m.matched.map(p => p.code)).toEqual(['A', 'B'])
    expect(m.added.map(a => a.task_code)).toEqual(['N'])
    expect(m.removed.map(a => a.task_code)).toEqual(['R'])
  })
})

describe('dateChanges', () => {
  it('lists moved finishes, the biggest slip first, and leaves unchanged and undated ones out', () => {
    const r = dateChanges([
      pair('A', { early_end: '2026-03-10 16:00' }, { early_end: '2026-03-12 16:00' }),   // +2
      pair('B', { early_end: '2026-03-10 16:00' }, { early_end: '2026-03-10 16:00' }),   // 0
      pair('C', { early_end: '2026-03-10 16:00' }, { early_end: '2026-03-17 16:00' }),   // +7
      pair('D', { early_end: '2026-03-10 16:00' }, { early_end: '2026-03-08 16:00' }),   // -2
      pair('E', { early_end: null }, { early_end: '2026-03-08 16:00' }),                 // no earlier finish
    ])
    expect(r.map(d => [d.code, d.deltaDays])).toEqual([['C', 7], ['A', 2], ['D', -2]])
  })
})

describe('durationChanges', () => {
  it('measures the change in working days of the activity own calendar, to a tenth, biggest first', () => {
    const r = durationChanges([
      pair('A', { duration_hrs: 80, calendar_hrs_per_day: 8 }, { duration_hrs: 120, calendar_hrs_per_day: 8 }),   // +5d
      pair('B', { duration_hrs: 80 }, { duration_hrs: 80 }),                                                          // unchanged
      pair('C', { duration_hrs: 100, calendar_hrs_per_day: 10 }, { duration_hrs: 70, calendar_hrs_per_day: 10 }),   // -3d
      pair('D', { duration_hrs: 20, calendar_hrs_per_day: 8 }, { duration_hrs: 24, calendar_hrs_per_day: 8 }),      // +0.5d
    ])
    expect(r.map(d => [d.code, d.deltaDays])).toEqual([['A', 5], ['C', -3], ['D', 0.5]])
  })
})

describe('floatErosion', () => {
  it('needs a loss of at least one working day on the activity calendar, and the worst loss comes first', () => {
    const r = floatErosion([
      pair('A', { total_float_hrs: 80, calendar_hrs_per_day: 8 }, { total_float_hrs: 72, calendar_hrs_per_day: 8 }),    // -8h = exactly a day
      pair('B', { total_float_hrs: 80, calendar_hrs_per_day: 8 }, { total_float_hrs: 76, calendar_hrs_per_day: 8 }),    // -4h: rounding
      pair('C', { total_float_hrs: 200, calendar_hrs_per_day: 8 }, { total_float_hrs: 0, calendar_hrs_per_day: 8 }),    // -200h
      pair('D', { total_float_hrs: null }, { total_float_hrs: 0 }),                                                       // no earlier float
      pair('E', { total_float_hrs: 0 }, { total_float_hrs: 40 }),                                                         // gained float
    ])
    expect(r.map(d => [d.code, d.delta])).toEqual([['C', -200], ['A', -8]])
  })
})

describe('critical set', () => {
  it('splits what entered from what left (total float at or below zero)', () => {
    const m = [
      pair('A', { is_critical: false }, { is_critical: true }),
      pair('B', { is_critical: true }, { is_critical: false }),
      pair('C', { is_critical: true }, { is_critical: true }),
    ]
    expect(criticalEntered(m).map(d => d.code)).toEqual(['A'])
    expect(criticalLeft(m).map(d => d.code)).toEqual(['B'])
  })
})

describe('logicChanges', () => {
  const link = (pred: Activity, type = 'PR_FS', lag = 0) => ({ task_id: pred.task_id, type, lag_hrs: lag, driving: false })

  it('names the links gained and lost, with type and lag, and an unknown predecessor by its id', () => {
    const p1 = act('P1'), p2 = act('P2')
    const base = act('X', { predecessors: [link(p1)] })
    const cur = act('X', { predecessors: [link(p2, 'PR_SS', 16)] })
    const r = logicChanges([{ code: 'X', base, cur }], [cur, p1, p2], [base, p1, p2])
    expect(r).toHaveLength(1)
    expect(r[0].added).toEqual(['P2 (SS +2d)'])
    expect(r[0].removed).toEqual(['P1 (FS)'])
    const orphan = act('Y', { predecessors: [{ task_id: 999, type: 'PR_FS', lag_hrs: 0, driving: false }] })
    expect(logicChanges([{ code: 'Y', base: act('Y'), cur: orphan }], [orphan], [act('Y')])[0].added).toEqual(['?999 (FS)'])
  })
  it('treats a changed lag as one link removed and one added, and a same link as no change', () => {
    const p = act('P')
    const same = logicChanges([{ code: 'X', base: act('X', { predecessors: [link(p)] }), cur: act('X', { predecessors: [link(p)] }) }], [p], [p])
    expect(same).toEqual([])
    const lagged = logicChanges([{ code: 'X', base: act('X', { predecessors: [link(p, 'PR_FS', 0)] }), cur: act('X', { predecessors: [link(p, 'PR_FS', 8)] }) }], [p], [p])
    expect(lagged[0].added).toHaveLength(1)
    expect(lagged[0].removed).toHaveLength(1)
    expect(linkTotals(lagged)).toEqual({ added: 1, removed: 1 })
  })
})

describe('milestones', () => {
  const ms = (code: string, base: string | null, cur: string | null) =>
    pair(code, { task_type: 'TT_FinMile', early_end: base, early_start: base }, { task_type: 'TT_FinMile', early_end: cur, early_start: cur })

  it('has no axis without milestones', () => {
    expect(milestoneDomain([pair('A', {}, {})])).toEqual({ min: null, max: null })
    expect(milestoneMoves([pair('A', {}, {})])).toEqual([])
  })
  it('places each milestone on one padded axis, in current-date order, with the move in days', () => {
    const r = milestoneMoves([ms('B', '2026-06-01 08:00', '2026-06-21 08:00'), ms('A', '2026-02-01 08:00', '2026-02-01 08:00')])
    expect(r.map(m => [m.code, m.delta])).toEqual([['A', 0], ['B', 20]])
    for (const m of r) { expect(m.baseX).toBeGreaterThan(0); expect(m.curX).toBeLessThan(100) }  // the padding keeps dots off the edges
    expect(r[1].curX).toBeGreaterThan(r[1].baseX)
  })
  it('leaves out a milestone that has no date in one of the files', () => {
    expect(milestoneMoves([ms('A', null, '2026-03-01 08:00')])).toEqual([])
  })
  it('pads the axis by 4% of its span, and by at least a day', () => {
    const d = milestoneDomain([ms('A', '2026-01-01 00:00', '2026-01-01 00:00')])
    expect(msBetween(d.max!, d.min!)).toBe(2 * 86400000)
  })
})

describe('biggestMovers', () => {
  it('takes the largest moves in either direction, up to the limit, with the scale to draw them to', () => {
    const mk = (code: string, deltaDays: number) => ({ ...pair(code, {}, {}), deltaDays })
    const r = biggestMovers([mk('A', 3), mk('B', -9), mk('C', 5)], 2)
    expect(r.rows.map(d => d.code)).toEqual(['B', 'C'])
    expect(r.max).toBe(9)
    expect(biggestMovers([], 30).max).toBe(1)
  })
})
