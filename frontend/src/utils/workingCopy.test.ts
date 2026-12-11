import { describe, it, expect } from 'vitest'
import { notebookSupport, workingCopySupport } from './workingCopy'
import type { RawTable, Schedule } from '../types/schedule'

// A working copy edits the .xer's own lines, so its two limits are worth pinning: the
// format must be an XER, and a notebook note needs a TASKMEMO table to land in. The view
// blocks a note without one instead of letting the writer refuse the whole batch.

function schedule(patch: {
  format?: Schedule['project']['source_format']
  tables?: string[]
}): Schedule {
  const raw_tables: Record<string, RawTable> = {}
  for (const name of patch.tables ?? []) raw_tables[name] = { fields: [], rows: [], row_count: 0, truncated: false }
  return {
    project: { source_format: patch.format ?? 'xer' },
    raw_tables,
  } as unknown as Schedule
}

describe('working copy support', () => {
  it('writes a .xer', () => {
    expect(workingCopySupport(schedule({})).ok).toBe(true)
  })

  it('refuses Microsoft Project and P6 XML, naming the way out', () => {
    const mpp = workingCopySupport(schedule({ format: 'mspdi' }))
    expect(mpp.ok).toBe(false)
    expect(mpp.reason).toContain('Microsoft Project')
    const xml = workingCopySupport(schedule({ format: 'pmxml' }))
    expect(xml.ok).toBe(false)
    expect(xml.reason).toContain('as .xer')
  })
})

describe('notebook support', () => {
  it('accepts an export that carries TASKMEMO', () => {
    expect(notebookSupport(schedule({ tables: ['TASK', 'TASKMEMO'] })).ok).toBe(true)
  })

  it('blocks a note on a cut-down export, before the writer runs', () => {
    const support = notebookSupport(schedule({ tables: ['TASK', 'TASKPRED'] }))
    expect(support.ok).toBe(false)
    expect(support.reason).toContain('TASKMEMO')
  })

  it('is not offered for a format a note cannot be written into', () => {
    expect(notebookSupport(schedule({ format: 'mspdi', tables: ['TASKMEMO'] })).ok).toBe(false)
    expect(notebookSupport(schedule({ format: 'pmxml' })).ok).toBe(false)
  })
})
