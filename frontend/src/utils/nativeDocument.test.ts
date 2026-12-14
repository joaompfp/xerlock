import { describe, expect, it } from 'vitest'
import { buildOperations, describeOperation, type DocFields, type DocSummary } from './nativeDocument'

const act = (id: string, code: string, status = 'TK_NotStart') =>
  ({ id, code, name: code, type: 'TT_Task', status, hrs: '8', created_here: false, es: null, ef: null })
const summary: DocSummary = {
  project: { id: 'p', name: 'P' },
  activities: [act('u1', 'A'), act('u2', 'B', 'TK_Active'), act('u3', 'DUP'), act('u4', 'DUP')],
  relationships: [{ id: 'r1', pred: 'u1', succ: 'u2', pred_code: 'A', succ_code: 'B', type: 'PR_FS', lag_hrs: 0 }],
  log: [], dropped: {}, calc: { ok: true, reason: null, finish: null, basis: '' },
}
const f = (o: Partial<DocFields>): DocFields => ({ code: '', name: '', hrs: null, pred: '', succ: '', type: 'PR_FS', lag: null, ...o })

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
