import { describe, expect, it } from 'vitest'
import { EMPTY_FIELDS, buildOperations, describeOperation, type DocFields, type DocSummary } from './nativeDocument'

const act = (id: string, code: string, status = 'TK_NotStart') =>
  ({ id, code, name: code, type: 'TT_Task', status, hrs: '8', created_here: false, es: null, ef: null, actual_start: '', actual_finish: '', constraint: '' })
const summary: DocSummary = {
  project: { id: 'p', name: 'P' },
  activities: [act('u1', 'A'), act('u2', 'B', 'TK_Active'), act('u3', 'DUP'), act('u4', 'DUP')],
  relationships: [{ id: 'r1', pred: 'u1', succ: 'u2', pred_code: 'A', succ_code: 'B', type: 'PR_FS', lag_hrs: 0 }],
  log: [], dropped: {}, libraries: {}, data_date: '2026-03-02 08:00',
  calendars: [{ id: 'c1', name: '5d', default: true, exceptions: 0 }], wbs: [{ id: 'w1', code: 'ROOT', name: 'Root' }],
  calc: { ok: true, reason: null, finish: null, basis: '' },
}
const f = (o: Partial<DocFields>): DocFields => ({ ...EMPTY_FIELDS, hrs: null, lag: null, ...o })

describe('the operations a form stands for', () => {
  it('adds an activity', () => {
    expect(buildOperations('add_activity', f({ code: ' N1 ', name: 'New', hrs: 16 }), summary))
      .toEqual({ ok: true, operations: [{ op: 'add_activity', code: 'N1', name: 'New', duration_hrs: 16 }] })
  })
  it('names what stops it before anything is sent', () => {
    expect(buildOperations('add_activity', f({ code: '', hrs: 1 }), summary)).toMatchObject({ ok: false })
    expect(buildOperations('add_activity', f({ code: 'X', hrs: -1 }), summary)).toMatchObject({ ok: false })
    expect(buildOperations('rename', f({ code: 'Z', name: 'x' }), summary)).toMatchObject({ ok: false, problem: expect.stringContaining('no activity has the code Z') })
    expect(buildOperations('delete_activity', f({ code: 'DUP' }), summary)).toMatchObject({ ok: false, problem: expect.stringContaining('share the code DUP') })
  })
  it('changes duration on both fields only for work that has not started', () => {
    const a = buildOperations('duration', f({ code: 'A', hrs: 40 }), summary)
    const b = buildOperations('duration', f({ code: 'B', hrs: 40 }), summary)
    expect(a.ok && a.operations.map(o => o.field)).toEqual(['remain_drtn_hr_cnt', 'target_drtn_hr_cnt'])
    expect(b.ok && b.operations.map(o => o.field)).toEqual(['remain_drtn_hr_cnt'])
  })
  it('treats a cleared number input as missing, not as an empty duration', () => {
    const blank = '' as unknown as number
    expect(buildOperations('duration', f({ code: 'A', hrs: blank }), summary)).toMatchObject({ ok: false })
    expect(buildOperations('add_activity', f({ code: 'N', hrs: blank }), summary)).toMatchObject({ ok: false })
    expect(buildOperations('link', f({ pred: 'A', succ: 'B', lag: blank }), summary)).toMatchObject({ ok: true, operations: [{ lag_hrs: 0 }] })
    expect(buildOperations('link', f({ pred: 'B', succ: 'A', lag: 'x' as unknown as number }), summary)).toMatchObject({ ok: false })
  })
  it('links by id, and unlinks the relationship that exists', () => {
    expect(buildOperations('link', f({ pred: 'B', succ: 'A', lag: 4 }), summary))
      .toEqual({ ok: true, operations: [{ op: 'link', pred: 'u2', succ: 'u1', type: 'PR_FS', lag_hrs: 4 }] })
    expect(buildOperations('unlink', f({ pred: 'A', succ: 'B' }), summary)).toEqual({ ok: true, operations: [{ op: 'unlink', relationship: 'r1' }] })
    expect(buildOperations('unlink', f({ pred: 'B', succ: 'A' }), summary)).toMatchObject({ ok: false })
  })
  it('describes a log entry by code', () => {
    expect(describeOperation({ op: 'link', pred: 'u1', succ: 'u2', type: 'PR_FS', lag_hrs: 0 }, summary)).toBe('Linked A → B (PR_FS, lag 0 h)')
    expect(describeOperation({ op: 'set', activity: 'u1', field: 'task_name', value: 'N', was: 'O' }, summary)).toBe('A: task_name O → N')
  })
})

describe('progress, constraints, WBS and calendar forms', () => {
  it('turns a datetime-local value into the document\'s stamp', () => {
    expect(buildOperations('actual_start', f({ code: 'A', when: '2026-03-02T08:00' }), summary))
      .toEqual({ ok: true, operations: [{ op: 'set_actual_start', activity: 'u1', date: '2026-03-02 08:00' }] })
    expect(buildOperations('actual_start', f({ code: 'A', when: '2026-03-02' }), summary)).toMatchObject({ ok: false })
    expect(buildOperations('actual_start', f({ code: 'A', when: '' }), summary)).toMatchObject({ ok: false })
  })
  it('finishes with an optional start', () => {
    const r = buildOperations('actual_finish', f({ code: 'A', when: '2026-03-03T17:00', start: '2026-03-02T08:00' }), summary)
    expect(r).toEqual({ ok: true, operations: [{ op: 'set_actual_finish', activity: 'u1', date: '2026-03-03 17:00', start: '2026-03-02 08:00' }] })
    expect(buildOperations('actual_finish', f({ code: 'A', when: '2026-03-03T17:00', start: 'x' }), summary)).toMatchObject({ ok: false })
  })
  it('refuses a cleared percent, and sends the constraint without a date for ALAP only', () => {
    expect(buildOperations('percent', f({ code: 'A', pct: '' as unknown as null }), summary)).toMatchObject({ ok: false })
    expect(buildOperations('percent', f({ code: 'A', pct: 40 }), summary)).toMatchObject({ ok: true })
    expect(buildOperations('constraint', f({ code: 'A', ctype: 'CS_ALAP' }), summary))
      .toEqual({ ok: true, operations: [{ op: 'set_constraint', activity: 'u1', type: 'CS_ALAP' }] })
    expect(buildOperations('constraint', f({ code: 'A', ctype: 'CS_MSO' }), summary)).toMatchObject({ ok: false })
  })
  it('finds WBS elements by code and the calendar by id', () => {
    expect(buildOperations('add_wbs', f({ code: 'N', name: 'New', wbs: 'ROOT' }), summary))
      .toEqual({ ok: true, operations: [{ op: 'add_wbs', code: 'N', name: 'New', parent: 'w1' }] })
    expect(buildOperations('add_wbs', f({ code: 'N', wbs: 'NOPE' }), summary)).toMatchObject({ ok: false })
    expect(buildOperations('move', f({ code: 'A', wbs: 'ROOT' }), summary)).toMatchObject({ ok: true })
    expect(buildOperations('holiday', f({ when: '2026-12-25' }), summary))
      .toEqual({ ok: true, operations: [{ op: 'add_exception', calendar: 'c1', date: '2026-12-25', periods: [] }] })
    expect(buildOperations('holiday', f({ when: '' }), summary)).toMatchObject({ ok: false })
  })
  it('describes the new log entries', () => {
    expect(describeOperation({ op: 'set_constraint', activity: 'u1', type: 'CS_MSO', date: 'd', ignored_by_p6: true }, summary)).toContain('ignores')
    expect(describeOperation({ op: 'add_exception', date: '2026-12-25', periods: [] }, summary)).toContain('holiday')
  })
})
