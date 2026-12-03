import { describe, it, expect, beforeEach } from 'vitest'
import {
  matchesNoteFilter, NOTE_FILTER_LABELS, openNotes, saveAnnotation, removeAnnotation, setCallout, setStatus,
  setUnmatchedStatus, deleteUnmatched, relinkUnmatched, visibleNotes, DEFAULT_CALLOUT, type Annotation,
} from './annotations'
import type { Schedule } from '../types/schedule'

const mem = new Map<string, string>()
globalThis.localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => { mem.set(k, v) },
} as Storage
const KEY = 'schedule-app:annotations:PRJ'

/** A schedule with only what the note store reads: [task_id, task_code] pairs. */
function sched(acts: [number, string][], dataDate = '2026-11-04'): Schedule {
  return {
    project: { proj_short_name: 'PRJ', data_date: dataDate },
    activities: acts.map(([task_id, task_code]) => ({ task_id, task_code })),
  } as unknown as Schedule
}
const A = sched([[5, 'CODE-1'], [6, 'CODE-2']])
const B = sched([[99, 'CODE-1'], [100, 'CODE-3']], '2026-12-02')

beforeEach(() => mem.clear())

describe('notes filter', () => {
  const base = { updatedAt: 0, raisedIn: { file: 'a.xer', dataDate: null } }
  const risk: Annotation = { ...base, severity: 'risk', note: 'check access date', status: 'open' }
  const plain: Annotation = { ...base, severity: null, note: 'ask the planner', status: 'closed' }

  it('passes everything when unset', () => {
    expect([undefined, risk, plain].every(a => matchesNoteFilter(a, ''))).toBe(true)
  })
  it('keeps every noted activity, open or closed, for "any"', () => {
    expect([undefined, risk, plain].map(a => matchesNoteFilter(a, 'any'))).toEqual([false, true, true])
  })
  it('matches status, one severity, or notes saved without one', () => {
    expect([undefined, risk, plain].map(a => matchesNoteFilter(a, 'open'))).toEqual([false, true, false])
    expect([undefined, risk, plain].map(a => matchesNoteFilter(a, 'closed'))).toEqual([false, false, true])
    expect([undefined, risk, plain].map(a => matchesNoteFilter(a, 'risk'))).toEqual([false, true, false])
    expect([undefined, risk, plain].map(a => matchesNoteFilter(a, 'unflagged'))).toEqual([false, false, false])
  })
  it('severity and "No severity" mean what is still open: a closed note never matches them', () => {
    const closedRisk: Annotation = { ...risk, status: 'closed' }
    expect(matchesNoteFilter(closedRisk, 'risk')).toBe(false)
    expect(matchesNoteFilter(closedRisk, 'closed')).toBe(true)
    expect(matchesNoteFilter({ ...plain, status: 'open' }, 'unflagged')).toBe(true)
  })
  it('labels each choice', () => {
    expect(Object.keys(NOTE_FILTER_LABELS)).toEqual(['any', 'open', 'closed', 'query', 'risk', 'logic', 'unflagged'])
  })
})

describe('carrying notes between files', () => {
  it('matches a note to the same code under a different task_id', () => {
    const { session } = openNotes(A, 'A.xer')
    saveAnnotation(session, 5, { severity: 'risk', note: 'float is thin' })
    const next = openNotes(B, 'B.xer')
    expect(next.annotations[99].note).toBe('float is thin')
    expect(next.unmatched).toEqual([])
  })

  it('a note whose code is missing becomes unmatched, not lost, and re-attaches later', () => {
    const { session } = openNotes(A, 'A.xer')
    saveAnnotation(session, 6, { severity: null, note: 'CODE-2 is odd' })
    const gone = openNotes(B, 'B.xer')
    expect(gone.annotations).toEqual({})
    expect(gone.unmatched.map(u => u.code)).toEqual(['CODE-2'])
    const back = openNotes(A, 'A.xer')
    expect(back.annotations[6].note).toBe('CODE-2 is odd')
    expect(back.unmatched).toEqual([])
  })

  it('records where a note was raised and closed; reopening clears the close', () => {
    const { session } = openNotes(A, 'A.xer')
    saveAnnotation(session, 5, { severity: 'logic', note: 'open end' })
    const s2 = openNotes(B, 'B.xer').session
    const closed = setStatus(s2, 99, 'closed').annotations[99]
    expect(closed.status).toBe('closed')
    expect(closed.raisedIn).toEqual({ file: 'A.xer', dataDate: '2026-11-04' })
    expect(closed.closedIn).toEqual({ file: 'B.xer', dataDate: '2026-12-02' })
    expect(setStatus(s2, 99, 'open').annotations[99].closedIn).toBeUndefined()
  })

  it('editing keeps status, provenance and callout', () => {
    const { session } = openNotes(A, 'A.xer')
    saveAnnotation(session, 5, { severity: 'risk', note: 'first' })
    setStatus(session, 5, 'closed')
    setCallout(session, 5, { dx: 40.4, dy: -12.6 })
    const e = saveAnnotation(session, 5, { severity: 'query', note: 'edited' }).annotations[5]
    expect(e).toMatchObject({ note: 'edited', status: 'closed', callout: { dx: 40, dy: -13 }, raisedIn: { file: 'A.xer' } })
  })

  it('callouts ignore a task without a note, and close', () => {
    const { session } = openNotes(A, 'A.xer')
    expect(setCallout(session, 99, DEFAULT_CALLOUT).annotations[99]).toBeUndefined()
    saveAnnotation(session, 5, { severity: null, note: 'x' })
    setCallout(session, 5, DEFAULT_CALLOUT)
    expect(setCallout(session, 5, null).annotations[5].callout).toBeUndefined()
  })

  it('removes a note', () => {
    const { session } = openNotes(A, 'A.xer')
    saveAnnotation(session, 5, { severity: null, note: 'x' })
    expect(removeAnnotation(session, 5).annotations).toEqual({})
  })
})

describe('migration from the pre-1.17 format', () => {
  const old = { 5: { severity: 'resolved', note: 'fixed?', updatedAt: 1 }, 7: { severity: 'risk', note: 'orphan', updatedAt: 2 } }

  it('converts once: resolved becomes closed, unknown ids become unmatched', () => {
    mem.set(KEY, JSON.stringify(old))
    const first = openNotes(A, 'A.xer')
    expect(first.annotations[5]).toMatchObject({ status: 'closed', severity: null, raisedIn: { file: 'A.xer', migrated: true } })
    expect(first.unmatched).toMatchObject([{ code: '#7', note: 'orphan', status: 'open' }])
    expect(JSON.parse(mem.get(KEY)!).v).toBe(2)
    const second = openNotes(A, 'A.xer')
    expect(second.annotations).toEqual(first.annotations)
    expect(second.unmatched).toEqual(first.unmatched)
  })
})

describe('activities without a usable code', () => {
  it('keys empty and shared codes by task_id, with no collisions', () => {
    const odd = sched([[1, 'DUP'], [2, 'DUP'], [3, '']])
    const { session } = openNotes(odd, 'M.xml')
    for (const id of [1, 2, 3]) saveAnnotation(session, id, { severity: null, note: `n${id}` })
    expect(Object.keys(JSON.parse(mem.get(KEY)!).notes).sort()).toEqual(['#1', '#2', '#3'])
    const again = openNotes(odd, 'M.xml')
    expect(Object.values(again.annotations).map(a => a.note).sort()).toEqual(['n1', 'n2', 'n3'])
  })
})

describe('bad storage', () => {
  it('loads corrupt JSON as no notes, without throwing', () => {
    mem.set(KEY, '{not json')
    const v = openNotes(A, 'A.xer')
    expect(v.annotations).toEqual({})
    expect(v.unmatched).toEqual([])
  })
})

describe('unmatched notes', () => {
  function withOrphan() {
    const { session } = openNotes(A, 'A.xer')
    saveAnnotation(session, 6, { severity: 'risk', note: 'orphan' })
    return openNotes(B, 'B.xer').session
  }

  it('closes, reopens and deletes', () => {
    const s = withOrphan()
    expect(setUnmatchedStatus(s, 'CODE-2', 'closed').unmatched[0]).toMatchObject({ status: 'closed', closedIn: { file: 'B.xer' } })
    expect(setUnmatchedStatus(s, 'CODE-2', 'open').unmatched[0].closedIn).toBeUndefined()
    expect(deleteUnmatched(s, 'CODE-2').unmatched).toEqual([])
  })

  it('re-links onto an activity, keeping provenance', () => {
    const s = withOrphan()
    const v = relinkUnmatched(s, 'CODE-2', 100)
    expect('error' in v).toBe(false)
    if ('error' in v) return
    expect(v.unmatched).toEqual([])
    expect(v.annotations[100]).toMatchObject({ note: 'orphan', raisedIn: { file: 'A.xer' } })
  })

  it('refuses to re-link onto an activity that already has a note', () => {
    const s = withOrphan()
    saveAnnotation(s, 100, { severity: null, note: 'mine' })
    const v = relinkUnmatched(s, 'CODE-2', 100)
    expect(v).toHaveProperty('error')
    const after = openNotes(B, 'B.xer')
    expect(after.annotations[100].note).toBe('mine')
    expect(after.unmatched.map(u => u.code)).toEqual(['CODE-2'])
  })
})

describe('what the Gantt draws', () => {
  const base = { severity: null, note: 'n', updatedAt: 0, raisedIn: { file: 'a.xer', dataDate: null } } as const
  const all = { 1: { ...base, status: 'open' }, 2: { ...base, status: 'closed' } } as Record<string, Annotation>

  it('hides closed notes unless the notes filter is Any or Closed', () => {
    expect(Object.keys(visibleNotes(all, ''))).toEqual(['1'])
    expect(Object.keys(visibleNotes(all, 'open'))).toEqual(['1'])
    expect(Object.keys(visibleNotes(all, 'risk'))).toEqual(['1'])
    expect(Object.keys(visibleNotes(all, 'any')).sort()).toEqual(['1', '2'])
    expect(Object.keys(visibleNotes(all, 'closed')).sort()).toEqual(['1', '2'])
  })
})

describe('migrated notes on ids missing from the first file', () => {
  it('come back by themselves when a later file has that id', () => {
    mem.set(KEY, JSON.stringify({ 7: { severity: 'risk', note: 'was on id 7', updatedAt: 1 } }))
    const first = openNotes(A, 'A.xer')               // A has no id 7
    expect(first.unmatched).toMatchObject([{ note: 'was on id 7', legacyId: 7 }])
    const later = openNotes(sched([[7, 'A1010'], [8, 'A1020']]), 'U5.xer')
    expect(later.annotations[7].note).toBe('was on id 7')
    expect(later.unmatched).toEqual([])
    expect(Object.keys(JSON.parse(mem.get(KEY)!).notes)).toEqual(['A1010'])
  })
})
