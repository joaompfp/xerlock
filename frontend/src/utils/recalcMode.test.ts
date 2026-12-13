import { describe, expect, it } from 'vitest'
import type { Activity, Schedule } from '../types/schedule'
import { applyRecalculated, differsFromFile, isRecalculated, showsRecalculated, staleStoredDates, RECALCULATED_VIEWS, type RecalculatedResult } from './recalcMode'

const act = (id: number, over: Partial<Activity> = {}): Activity => ({
  task_id: id, task_code: `A${id}`, task_name: `Activity ${id}`, early_start: '2026-03-02 08:00', early_end: '2026-03-03 16:00',
  late_start: '2026-03-02 08:00', late_end: '2026-03-03 16:00', total_float_hrs: 0, free_float_hrs: 0, is_critical: true,
  is_negative_float: false, status: 'TK_NotStart', ...over,
} as Activity)

const data = (activities: Activity[], recalculation: unknown = { supported: true, differing: 1 }): Schedule =>
  ({ project: { recalculation }, activities } as unknown as Schedule)

const result = (over: Partial<RecalculatedResult> = {}): RecalculatedResult => ({
  schema: 'xerlock.recalculated/1',
  options: { progress_mode: 'retained', float_type: 'FT_FF', lag_calendar: 'rcal_Predecessor', critical_basis: 'total float <= 0 h', data_date: '2026-03-02 08:00' },
  activities: { '1': { es: '2026-03-05 08:00', ef: '2026-03-06 16:00', ls: '2026-03-05 08:00', lf: '2026-03-06 16:00', tf: 16, ff: 8, critical: false, driving: [] } },
  differing: 1, differs: { '1': ['es', 'ef'] }, differs_truncated: false, warnings: [], ...over,
})

describe('applyRecalculated', () => {
  it('replaces dates, float and critical flag, and keeps what the file stored beside them', () => {
    const out = applyRecalculated(data([act(1)]), result(), '1.21.0').activities[0]
    expect(out.early_start).toBe('2026-03-05 08:00')
    expect(out.total_float_hrs).toBe(16)
    expect(out.is_critical).toBe(false)
    expect(out.recalc?.stored).toMatchObject({ early_start: '2026-03-02 08:00', total_float_hrs: 0, is_critical: true })
    expect(out.recalc?.differs).toEqual(['es', 'ef'])
  })

  it('never edits the schedule that was loaded', () => {
    const d = data([act(1)])
    const before = JSON.stringify(d)
    applyRecalculated(d, result(), '1.21.0')
    expect(JSON.stringify(d)).toBe(before)
  })

  it('leaves an activity the engine does not place exactly as the file has it, unmarked', () => {
    const done = act(2, { status: 'TK_Complete' })
    const out = applyRecalculated(data([act(1), done]), result(), '1.21.0').activities[1]
    expect(out).toBe(done)
    expect(isRecalculated(out)).toBe(false)
  })

  it('says on the project who recalculated it, on which settings, and how many stored values were wrong', () => {
    const p = applyRecalculated(data([act(1)]), result({ warnings: ['note'] }), '1.21.0').project.recalculated_by
    expect(p).toMatchObject({ engine_version: '1.21.0', differing: 1, warnings: ['note'] })
    expect(p?.options.critical_basis).toBe('total float <= 0 h')
  })

  it('marks an activity whose file value was right as recalculated, with nothing differing', () => {
    const out = applyRecalculated(data([act(1)]), result({ differs: {}, differing: 0 }), '1.21.0').activities[0]
    expect(isRecalculated(out)).toBe(true)
    expect(differsFromFile(out, 'es')).toBe(false)
  })

  it('reads negative float from the recalculated float, not the stored flag', () => {
    const r = result({ activities: { '1': { ...result().activities['1'], tf: -8 } } })
    expect(applyRecalculated(data([act(1)]), r, 'x').activities[0].is_negative_float).toBe(true)
  })
})

describe('a file with more differences than the report lists', () => {
  it('does not claim the unlisted fields match: they are unknown', () => {
    const out = applyRecalculated(data([act(1), act(2)]), result({ differs_truncated: true, activities: { ...result().activities, '2': result().activities['1'] } }), 'x')
    expect(out.activities.every(a => a.recalc?.differs_known === false)).toBe(true)
  })
  it('knows them when the report was complete', () => {
    expect(applyRecalculated(data([act(1)]), result(), 'x').activities[0].recalc?.differs_known).toBe(true)
  })
})

describe('differsFromFile', () => {
  it('is true only for the fields the file got wrong', () => {
    const a = applyRecalculated(data([act(1)]), result(), 'x').activities[0]
    expect(differsFromFile(a, 'es')).toBe(true)
    expect(differsFromFile(a, 'tf')).toBe(false)
    expect(differsFromFile(act(1), 'es')).toBe(false)
  })
})

describe('staleStoredDates', () => {
  it('is the number of activities the file stored wrongly, when the engine models the file', () => {
    expect(staleStoredDates(data([], { supported: true, differing: 4 }))).toBe(4)
  })
  it('is zero for a file the engine refused, which has nothing to offer', () => {
    expect(staleStoredDates(data([], { supported: false, differing: 0, reason: 'x' }))).toBe(0)
    expect(staleStoredDates(data([], null))).toBe(0)
  })
})

describe('where recalculated values are shown', () => {
  it('only on views that mark them: the rest keep the file\'s own values', () => {
    expect(RECALCULATED_VIEWS.map(v => v.id)).toEqual(['table'])
    expect(showsRecalculated('table')).toBe(true)
    for (const t of ['review', 'gantt', 'health', 'story', 'whatif', 'workingcopy', 'compare']) expect(showsRecalculated(t)).toBe(false)
  })
})
