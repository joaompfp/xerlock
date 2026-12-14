import { describe, expect, it } from 'vitest'
import type { Activity, Relationship, Schedule } from '../types/schedule'
import { applyRecalculated, provenanceStatement, viewData, recalculatedNote, differsFromFile, isRecalculated, markClass, markTitle, showsRecalculated, staleStoredDates, RECALCULATED_VIEWS, type RecalculatedResult } from './recalcMode'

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
  activities: { '1': { es: '2026-03-05 08:00', ef: '2026-03-06 16:00', ls: '2026-03-05 08:00', lf: '2026-03-06 16:00', tf: 16, ff: 8, critical: false, longest: false, driving: [] } },
  project: { earliest_start: '2026-03-05 08:00', latest_end: '2026-03-06 16:00', total_critical: 0, total_longest_path: 0, total_negative_float: 0, cpli: null },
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

describe('recalculatedNote', () => {
  it('is empty for a value that is the file\'s', () => expect(recalculatedNote(act(1))).toBe(''))
  it('says whose the value is and what the file stored', () => {
    const a = applyRecalculated(data([act(1)]), result(), 'x').activities[0]
    expect(recalculatedNote(a)).toMatch(/Recalculated by XERlock, not P6\. The file stored: .* \(differs\)/)
  })
  it('does not say "the same" when it is not known', () => {
    const a = applyRecalculated(data([act(1)]), result({ differs: {}, differs_truncated: true }), 'x').activities[0]
    expect(recalculatedNote(a)).toContain('not known')
  })
})

describe('the project figures', () => {
  it('are the recalculated ones, so the project agrees with its activities and the Gantt\'s range holds the moved dates', () => {
    const d = { ...data([act(1)]), project: { ...data([]).project, earliest_start: '2026-03-02 08:00', latest_end: '2026-03-03 16:00', total_critical: 1 } } as unknown as Schedule
    const p = applyRecalculated(d, result(), 'x').project
    expect(p).toMatchObject({ earliest_start: '2026-03-05 08:00', latest_end: '2026-03-06 16:00', total_critical: 0 })
  })
  it('flag the longest path from the recalculation, not the stored flag', () => {
    const r = result({ activities: { '1': { ...result().activities['1'], longest: true } } })
    const a = applyRecalculated(data([act(1, { is_longest_path: false })]), r, 'x').activities[0]
    expect(a.is_longest_path).toBe(true)
  })
})

describe('relationships', () => {
  const rel = (id: number, driving: boolean, ff: number | null = 8) => ({ task_id: id, type: 'PR_FS', lag_hrs: 0, driving, free_float_hrs: ff }) as Relationship
  const net = () => data([
    act(1, { successors: [rel(2, false)] }),
    act(2, { predecessors: [rel(1, false)] }),
  ])
  const res = (driving: number[]) => result({ activities: { '1': result().activities['1'], '2': { ...result().activities['1'], driving } } })

  it('drive as the recalculation found them, not as the stale dates did, from both ends', () => {
    const out = applyRecalculated(net(), res([1]), 'x').activities
    expect(out[1].predecessors[0].driving).toBe(true)
    expect(out[0].successors[0].driving).toBe(true)
  })
  it('stop driving when the recalculation says another link does', () => {
    const d = data([act(1, { successors: [rel(2, true)] }), act(2, { predecessors: [rel(1, true)] })])
    expect(applyRecalculated(d, res([]), 'x').activities[1].predecessors[0].driving).toBe(false)
  })
  it('lose the free float the file computed from its stored dates, rather than show it as current', () => {
    const out = applyRecalculated(net(), res([1]), 'x').activities
    expect(out[1].predecessors[0].free_float_hrs).toBeNull()
    expect(out[0].successors[0].free_float_hrs).toBeNull()
  })
  it('leave a relationship between two activities the engine does not place as the file has it', () => {
    const done = (id: number, r: Relationship[]) => act(id, { status: 'TK_Complete', successors: r, predecessors: r })
    const d = data([done(7, [rel(8, true, 4)]), done(8, [rel(7, true, 4)])])
    const out = applyRecalculated(d, result(), 'x').activities
    expect(out[0].successors[0]).toEqual(rel(8, true, 4))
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
    expect(RECALCULATED_VIEWS.map(v => v.id)).toEqual(['table', 'gantt', 'story', 'whatif', 'risk', 'health', 'review'])
    expect(showsRecalculated('table')).toBe(true)
    expect(showsRecalculated('gantt')).toBe(true)
    for (const t of ['workingcopy', 'compare']) expect(showsRecalculated(t)).toBe(false)
  })
})

describe('viewData', () => {
  const stored = data([act(1)])
  const rec = applyRecalculated(stored, result(), 'x')
  it('gives a marking view the recalculated schedule, and every other view the file\'s', () => {
    expect(viewData('gantt', stored, rec, false)).toBe(rec)
    expect(viewData('risk', stored, rec, false)).toBe(rec)
    for (const t of ['compare', 'workingcopy', 'calendars']) expect(viewData(t, stored, rec, false)).toBe(stored)
  })
  it('gives everything the file\'s own when nothing is recalculated', () => {
    expect(viewData('gantt', stored, null, false)).toBe(stored)
  })
  it('keeps the Review on the file\'s own values while an earlier file is loaded, so no like-for-like lie is told', () => {
    expect(viewData('review', stored, rec, true)).toBe(stored)
    expect(viewData('review', stored, rec, false)).toBe(rec)
    expect(viewData('gantt', stored, rec, true)).toBe(rec)
  })
})

describe('provenanceStatement', () => {
  it('is empty for the file\'s own values', () => expect(provenanceStatement({})).toEqual([]))
  it('says it is XERlock\'s, on which settings, and how many stored dates were wrong', () => {
    const lines = provenanceStatement(applyRecalculated(data([act(1)]), result({ warnings: ['check this'] }), '1.22.0').project)
    expect(lines[0]).toBe('Dates, float and critical flags here were recalculated by XERlock v1.22.0, not by Primavera P6.')
    expect(lines.join(' ')).toMatch(/retained progress mode.*FT_FF float.*rcal_Predecessor.*total float <= 0 h.*2026-03-02 08:00/)
    expect(lines.join(' ')).toContain('differ from this recalculation in 1 activity')
    expect(lines).toContain('Note: check this.')
  })

  it('says what the float path numbers rest on, wherever the statement goes', () => {
    const r = result({ float_paths: { basis: 'numbering not verified against a P6 export', unassigned: 0, paths: [] } })
    const lines = provenanceStatement(applyRecalculated(data([act(1)]), r, '1.39.0').project)
    expect(lines).toContain('Float path numbers: numbering not verified against a P6 export.')
  })
})

describe('the mark on a value', () => {
  const rec = (over: Partial<Activity> = {}) => applyRecalculated(data([act(1, over)]), result(), '1.26.0').activities[0]

  it('marks a recalculated start and says what the file stored', () => {
    const a = rec()
    expect(markClass(a, 'es')).toEqual(['recalc-val', { differs: true }])
    expect(markTitle(a, 'es')).toContain('The file stored: ')
    expect(markTitle(a, 'es')).toContain('(wrong)')
  })

  it('does not mark a start or finish that is an actual date: the cell shows the file\'s value, so it must not claim otherwise', () => {
    const a = rec({ act_start: '2026-03-01 08:00', status: 'TK_Active' })
    expect(markClass(a, 'es')).toBeNull()
    expect(markTitle(a, 'es')).toBe('Actual start: from the file, not recalculated')
    // the finish of the same activity is still the recalculated early finish
    expect(markClass(a, 'ef')).toEqual(['recalc-val', { differs: true }])
    expect(markClass(rec({ act_end: '2026-03-04 16:00' }), 'ef')).toBeNull()
  })

  it('marks nothing on the file\'s own values', () => {
    expect(markClass(act(1), 'tf')).toBeNull()
    expect(markTitle(act(1), 'tf')).toBeUndefined()
  })
})
