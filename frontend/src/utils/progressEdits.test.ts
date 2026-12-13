import { describe, expect, it } from 'vitest'
import { isProgressOp, needsActivity, progressEdit, progressProblem, stamp, type ProgressRow } from './progressEdits'

const row = (over: Partial<ProgressRow>): ProgressRow => ({ op: 'set_actual_start', date: '', start: '', pct: null, cstr: '', ...over })

describe('stamp', () => {
  it('turns a datetime-local value into the writer\'s stamp', () => expect(stamp('2026-03-02T08:00')).toBe('2026-03-02 08:00'))
  it('drops seconds', () => expect(stamp('2026-03-02T08:00:30')).toBe('2026-03-02 08:00'))
})

describe('progressProblem', () => {
  it('asks for a time of day, never inventing one', () => {
    expect(progressProblem(row({ op: 'set_data_date', date: '2026-03-02' }))).toMatch(/time of day/)
    expect(progressProblem(row({ op: 'set_data_date', date: '2026-03-02T08:00' }))).toBeNull()
  })
  it('keeps percent strictly between none and all, and points 100% at the finish', () => {
    for (const pct of [null, 0, 100, -1, 150]) expect(progressProblem(row({ op: 'set_percent_complete', pct }))).toMatch(/exclusive/)
    expect(progressProblem(row({ op: 'set_percent_complete', pct: 40 }))).toBeNull()
  })
  it('needs a type for a constraint, and a date unless it is as late as possible', () => {
    expect(progressProblem(row({ op: 'set_constraint' }))).toMatch(/type/)
    expect(progressProblem(row({ op: 'set_constraint', cstr: 'CS_MSO' }))).toMatch(/date/)
    expect(progressProblem(row({ op: 'set_constraint', cstr: 'CS_MSO', date: '2026-04-01T08:00' }))).toBeNull()
    expect(progressProblem(row({ op: 'set_constraint', cstr: 'CS_ALAP' }))).toBeNull()
  })
  it('lets a finish carry its start, which needs a time too', () => {
    expect(progressProblem(row({ op: 'set_actual_finish', date: '2026-03-02T08:00', start: '2026-02-27' }))).toMatch(/start/)
    expect(progressProblem(row({ op: 'set_actual_finish', date: '2026-03-02T08:00', start: '2026-02-27T08:00' }))).toBeNull()
  })
})

describe('progressEdit', () => {
  it('builds each edit as the writer takes it', () => {
    expect(progressEdit(row({ op: 'set_data_date', date: '2026-03-09T08:00' }), null)).toEqual({ op: 'set_data_date', date: '2026-03-09 08:00' })
    expect(progressEdit(row({ op: 'set_actual_start', date: '2026-03-02T08:00' }), 7)).toEqual({ op: 'set_actual_start', task_id: 7, date: '2026-03-02 08:00' })
    expect(progressEdit(row({ op: 'set_actual_finish', date: '2026-03-02T08:00', start: '2026-02-27T08:00' }), 7))
      .toEqual({ op: 'set_actual_finish', task_id: 7, date: '2026-03-02 08:00', start: '2026-02-27 08:00' })
    expect(progressEdit(row({ op: 'set_percent_complete', pct: 40 }), 7)).toEqual({ op: 'set_percent_complete', task_id: 7, pct: 40 })
    expect(progressEdit(row({ op: 'set_constraint', cstr: 'CS_MSO', date: '2026-04-01T08:00' }), 7)).toEqual({ op: 'set_constraint', task_id: 7, type: 'CS_MSO', date: '2026-04-01 08:00' })
    expect(progressEdit(row({ op: 'set_constraint', cstr: 'CS_ALAP', date: 'ignored' }), 7)).toEqual({ op: 'set_constraint', task_id: 7, type: 'CS_ALAP' })
  })
})

describe('which operations are progress edits', () => {
  it('names them, and says which are about an activity', () => {
    expect(isProgressOp('set_name')).toBe(false)
    expect(isProgressOp('set_data_date')).toBe(true)
    expect(needsActivity('set_data_date')).toBe(false)
    expect(needsActivity('set_percent_complete')).toBe(true)
    expect(needsActivity('add_link')).toBe(false)
  })
})
