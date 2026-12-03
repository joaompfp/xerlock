// The reviewer's notes on activities. This module owns the store; nothing else knows its
// format.
//
// Persisted: keyed by the activity CODE (`task_code`), which survives a re-export, where
// the P6 `task_id` may be renumbered. An activity whose code is empty or shared gets the
// key `#<task_id>` instead, which re-matches only while that id exists.
// In memory (what every view reads): keyed by the open file's `task_id`.
// A note whose code is not in the open file is never dropped: it is returned as
// `unmatched`, for the Review page to list.

import type { Schedule } from '../types/schedule'
import { formatDate } from './format'

const PREFIX = 'schedule-app:annotations:'
const STORE_VERSION = 2

export type Severity = 'query' | 'risk' | 'logic'
export type NoteStatus = 'open' | 'closed'

/** Which submission a note was raised or closed in. */
export interface Provenance {
  file: string
  dataDate: string | null
  /** A note that predates 1.17 was moved here from the old store, not raised in `file`. */
  migrated?: boolean
}

export interface Annotation {
  /** null for a note saved without a severity flag. */
  severity: Severity | null
  note: string
  status: NoteStatus
  updatedAt: number
  raisedIn: Provenance
  closedIn?: Provenance
  /** Only on a note migrated from the pre-1.17 store whose id was not in the file that
   *  was open: the id it was written against, so it can find its activity (by code) in a
   *  later file that has that id. */
  legacyId?: number
  /** Present while the note's callout is shown on the Gantt: its offset in pixels from
   *  the bar's finish end, so it follows the bar through zoom and scroll. */
  callout?: CalloutOffset
}

export interface CalloutOffset { dx: number; dy: number }

/** Where a newly opened callout sits: just right of the bar end, a little below it. */
export const DEFAULT_CALLOUT: CalloutOffset = { dx: 18, dy: 10 }

/** task_id -> annotation, for the file that is open. */
export type Annotations = Record<string, Annotation>

/** A note whose activity code is not in the open file. */
export interface UnmatchedNote extends Annotation { code: string }

export interface NotesView { annotations: Annotations; unmatched: UnmatchedNote[] }

/** What a note operation needs to know about the open file. */
export interface NoteSession {
  projectKey: string
  file: string
  dataDate: string | null
  codeById: Record<number, string>
  idByCode: Record<string, number>
}

export const SEVERITIES: readonly Severity[] = ['query', 'risk', 'logic']
export const SEVERITY_LABELS: Record<string, string> = { query: 'Query', risk: 'Risk', logic: 'Logic Issue' }
export const NOTE_STATUS_LABELS: Record<NoteStatus, string> = { open: 'Open', closed: 'Closed' }

// The Gantt's notes filter: every noted activity, one status, one severity, or notes saved
// without a severity.
export type NoteFilter = '' | 'any' | 'open' | 'closed' | 'unflagged' | Severity

export const NOTE_FILTER_LABELS: Record<Exclude<NoteFilter, ''>, string> = {
  any: 'Any note', open: 'Open', closed: 'Closed', ...SEVERITY_LABELS, unflagged: 'No severity',
} as Record<Exclude<NoteFilter, ''>, string>

export function matchesNoteFilter(a: Annotation | undefined, f: NoteFilter): boolean {
  if (!f) return true
  if (!a) return false
  if (f === 'any') return true
  if (f === 'open' || f === 'closed') return a.status === f
  // A severity (or "no severity") means what is still wrong: a closed note is found under Closed.
  if (a.status === 'closed') return false
  if (f === 'unflagged') return a.severity === null
  return a.severity === f
}

/** The notes the Gantt draws: closed ones only while the Notes filter is Any or Closed. */
export function visibleNotes(annotations: Annotations, f: NoteFilter): Annotations {
  if (f === 'any' || f === 'closed') return annotations
  return Object.fromEntries(Object.entries(annotations).filter(([, a]) => a.status === 'open'))
}

type Notes = Record<string, Annotation>

function storageKey(projectKey: string): string {
  return PREFIX + projectKey
}

function readRaw(projectKey: string): unknown {
  try {
    const raw = localStorage.getItem(storageKey(projectKey))
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

/** The CSS class that colours a note: closed notes share one colour whatever their severity. */
export function noteClass(severity: Severity | null, status: NoteStatus): string {
  return status === 'closed' ? 'sev-closed' : 'sev-' + severity
}

function when(p: Provenance): string {
  return p.dataDate ? `${p.file} (${formatDate(p.dataDate)})` : p.file
}

/** "Raised in A.xer (04-Nov-26) · closed in B.xer (02-Dec-26)". */
export function provenanceText(a: Annotation): string {
  const raised = a.raisedIn.migrated ? `Raised before 1.17 (${when(a.raisedIn)})` : `Raised in ${when(a.raisedIn)}`
  return a.closedIn ? `${raised} · closed in ${when(a.closedIn)}` : raised
}

function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null && !Array.isArray(x)
}

function readNotes(projectKey: string): Notes {
  const raw = readRaw(projectKey)
  return isRecord(raw) && raw.v === STORE_VERSION && isRecord(raw.notes) ? (raw.notes as Notes) : {}
}

function persist(projectKey: string, notes: Notes): void {
  try {
    localStorage.setItem(storageKey(projectKey), JSON.stringify({ v: STORE_VERSION, notes }))
  } catch {
    // Quota exceeded or storage unavailable — notes just won't persist across reloads.
  }
}

/** A migrated note that had no activity in its first file moves onto the activity that has its id now. */
function adoptLegacyNotes(notes: Notes, s: NoteSession): boolean {
  let changed = false
  for (const [key, n] of Object.entries(notes)) {
    if (n.legacyId === undefined || s.codeById[n.legacyId] === undefined) continue
    const target = s.codeById[n.legacyId]
    if (target !== key && notes[target]) continue   // that activity already has a note: leave this one listed
    delete notes[key]
    delete n.legacyId
    notes[target] = n
    changed = true
  }
  return changed
}

/** The pre-1.17 store: `{ [task_id]: { severity, note, updatedAt, callout? } }`. */
function migrate(old: Record<string, unknown>, s: NoteSession): Notes {
  const notes: Notes = {}
  for (const [id, v] of Object.entries(old)) {
    if (!isRecord(v)) continue
    const closed = v.severity === 'resolved'
    const sev = v.severity === 'query' || v.severity === 'risk' || v.severity === 'logic' ? v.severity : null
    const known = s.codeById[Number(id)]
    const key = known ?? `#${id}`
    notes[key] = {
      ...(known === undefined ? { legacyId: Number(id) } : {}),
      severity: sev,
      note: typeof v.note === 'string' ? v.note : '',
      status: closed ? 'closed' : 'open',
      updatedAt: typeof v.updatedAt === 'number' ? v.updatedAt : 0,
      raisedIn: { file: s.file, dataDate: s.dataDate, migrated: true },
      ...(isRecord(v.callout) ? { callout: v.callout as unknown as CalloutOffset } : {}),
    }
  }
  return notes
}

function view(s: NoteSession, notes: Notes): NotesView {
  const annotations: Annotations = {}
  const unmatched: UnmatchedNote[] = []
  for (const [key, n] of Object.entries(notes)) {
    const id = s.idByCode[key]
    if (id === undefined) unmatched.push({ ...n, code: key })
    else annotations[id] = n
  }
  return { annotations, unmatched }
}

/**
 * Open the notes for a file just loaded: the session every later call needs, the notes
 * that belong to this file's activities, and those that do not. Converts a pre-1.17 store
 * the first time it sees one.
 */
export function openNotes(schedule: Schedule, file: string): { session: NoteSession } & NotesView {
  const counts = new Map<string, number>()
  for (const a of schedule.activities) counts.set(a.task_code, (counts.get(a.task_code) || 0) + 1)
  const codeById: Record<number, string> = {}
  const idByCode: Record<string, number> = {}
  for (const a of schedule.activities) {
    const key = a.task_code && counts.get(a.task_code) === 1 ? a.task_code : `#${a.task_id}`
    codeById[a.task_id] = key
    idByCode[key] = a.task_id
  }
  const session: NoteSession = {
    projectKey: schedule.project.proj_short_name || 'default',
    file,
    dataDate: schedule.project.data_date ?? null,
    codeById,
    idByCode,
  }
  const raw = readRaw(session.projectKey)
  let notes: Notes
  if (isRecord(raw) && raw.v === STORE_VERSION) {
    notes = readNotes(session.projectKey)
  } else if (isRecord(raw)) {
    notes = migrate(raw, session)
    persist(session.projectKey, notes)
  } else {
    notes = {}
  }
  if (adoptLegacyNotes(notes, session)) persist(session.projectKey, notes)
  return { session, ...view(session, notes) }
}

function provenance(s: NoteSession): Provenance {
  return { file: s.file, dataDate: s.dataDate }
}

/** Run one change against the stored notes and return the resulting view. */
function change(s: NoteSession, fn: (notes: Notes) => void): NotesView {
  const notes = readNotes(s.projectKey)
  fn(notes)
  persist(s.projectKey, notes)
  return view(s, notes)
}

function close(n: Annotation, status: NoteStatus, s: NoteSession): void {
  n.status = status
  if (status === 'closed') n.closedIn = provenance(s)
  else delete n.closedIn
}

export function saveAnnotation(
  s: NoteSession,
  taskId: number,
  { severity, note }: { severity: Severity | null; note: string },
): NotesView {
  return change(s, notes => {
    const key = s.codeById[taskId]
    if (key === undefined) return
    const prev = notes[key]
    // Editing the text keeps the status, where it was raised and the callout.
    notes[key] = prev
      ? { ...prev, severity, note, updatedAt: Date.now() }
      : { severity, note, status: 'open', updatedAt: Date.now(), raisedIn: provenance(s) }
  })
}

export function removeAnnotation(s: NoteSession, taskId: number): NotesView {
  return change(s, notes => { delete notes[s.codeById[taskId]] })
}

/** Show (with an offset) or hide (null) a note's callout. No-op for an unannotated task. */
export function setCallout(s: NoteSession, taskId: number, callout: CalloutOffset | null): NotesView {
  return change(s, notes => {
    const n = notes[s.codeById[taskId]]
    if (!n) return
    if (callout) n.callout = { dx: Math.round(callout.dx), dy: Math.round(callout.dy) }
    else delete n.callout
  })
}

/** Close (recording this file as where) or reopen a note. */
export function setStatus(s: NoteSession, taskId: number, status: NoteStatus): NotesView {
  return change(s, notes => {
    const n = notes[s.codeById[taskId]]
    if (n) close(n, status, s)
  })
}

export function setUnmatchedStatus(s: NoteSession, code: string, status: NoteStatus): NotesView {
  return change(s, notes => {
    const n = notes[code]
    if (n) close(n, status, s)
  })
}

export function deleteUnmatched(s: NoteSession, code: string): NotesView {
  return change(s, notes => { delete notes[code] })
}

/** Move an unmatched note onto an activity of the open file; refused if it already has a note. */
export function relinkUnmatched(s: NoteSession, code: string, taskId: number): NotesView | { error: string } {
  const target = s.codeById[taskId]
  if (target === undefined) return { error: 'That activity is not in this file.' }
  const notes = readNotes(s.projectKey)
  if (!notes[code]) return { error: 'That note no longer exists.' }
  if (notes[target]) return { error: 'That activity already has a note. Close or remove it first.' }
  return change(s, n => { n[target] = n[code]; delete n[code] })
}
