// The progress edits of a working copy (issue #102, phase 3) as the page builds them: which operations
// there are, what each needs, what is wrong with a row before it goes to the writer, and the edit the
// row becomes. The rules themselves are the writer's (backend/xerprogress.py), which refuses anything
// this lets through; this only keeps an unfinished row out of the batch and says why.

import type { WorkingCopyEdit, WorkingCopyOp } from './workingCopy'

export const PROGRESS_OPS: { op: WorkingCopyOp; label: string }[] = [
  { op: 'set_data_date', label: 'Set the data date' },
  { op: 'set_actual_start', label: 'Record an actual start' },
  { op: 'set_actual_finish', label: 'Record an actual finish' },
  { op: 'set_percent_complete', label: 'Set percent complete' },
  { op: 'set_constraint', label: 'Set a constraint' },
]

export const CONSTRAINT_TYPES: { value: string; label: string }[] = [
  { value: 'CS_MSO', label: 'Start on' },
  { value: 'CS_MSOA', label: 'Start on or after' },
  { value: 'CS_MSOB', label: 'Start on or before' },
  { value: 'CS_MEO', label: 'Finish on' },
  { value: 'CS_MEOA', label: 'Finish on or after' },
  { value: 'CS_MEOB', label: 'Finish on or before' },
  { value: 'CS_MANDSTART', label: 'Mandatory start' },
  { value: 'CS_MANDFIN', label: 'Mandatory finish' },
  { value: 'CS_ALAP', label: 'As late as possible' },
]

export interface ProgressRow {
  op: WorkingCopyOp
  /** From a datetime-local input: 'YYYY-MM-DDTHH:MM'. */
  date: string
  start: string
  pct: number | null
  cstr: string
}

export function isProgressOp(op: string): boolean {
  return PROGRESS_OPS.some(p => p.op === op)
}

/** Whether the operation is about an activity; the data date is about the project. */
export function needsActivity(op: string): boolean {
  return isProgressOp(op) && op !== 'set_data_date'
}

/** The writer's stamp: 'YYYY-MM-DD HH:MM', which a datetime-local value is once its T is a space. */
export function stamp(v: string): string {
  return v.trim().replace('T', ' ').slice(0, 16)
}

const STAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/

/** What is missing from a row, in words; null when it can go to the writer. */
export function progressProblem(row: ProgressRow): string | null {
  switch (row.op) {
    case 'set_data_date':
      return STAMP.test(stamp(row.date)) ? null : 'Pick the data date and its time of day.'
    case 'set_actual_start':
      return STAMP.test(stamp(row.date)) ? null : 'Pick the actual start and its time of day.'
    case 'set_actual_finish':
      if (!STAMP.test(stamp(row.date))) return 'Pick the actual finish and its time of day.'
      return row.start && !STAMP.test(stamp(row.start)) ? 'The actual start needs a time of day too.' : null
    case 'set_percent_complete':
      return row.pct != null && row.pct > 0 && row.pct < 100 ? null : 'Enter a percent between 0 and 100, exclusive: 100% is an actual finish.'
    case 'set_constraint':
      if (!row.cstr) return 'Pick the constraint type.'
      if (row.cstr === 'CS_ALAP') return null
      return STAMP.test(stamp(row.date)) ? null : 'Pick the constraint date and its time of day.'
    default:
      return null
  }
}

/** The edit a finished row becomes. `taskId` is the activity's id, null for the data date. */
export function progressEdit(row: ProgressRow, taskId: number | null): WorkingCopyEdit {
  const e: WorkingCopyEdit = { op: row.op }
  if (taskId !== null) e.task_id = taskId
  if (row.op === 'set_percent_complete') e.pct = row.pct as number
  else if (row.op === 'set_constraint') {
    e.type = row.cstr
    if (row.cstr !== 'CS_ALAP') e.date = stamp(row.date)
  } else {
    e.date = stamp(row.date)
    if (row.op === 'set_actual_finish' && row.start) e.start = stamp(row.start)
  }
  return e
}
