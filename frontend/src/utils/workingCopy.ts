// Working copies: the same .xer with a listed set of edits, and the manifest that proves
// what changed. The writer is backend/xerwrite.py, the same Python the API route runs, and
// it runs here in the browser, so an edited schedule never leaves the machine.
//
// What a working copy is for: replying to a submission with a derived file instead of a
// letter. What makes it safe to send: two SHA-256 hashes (source and result) and a line
// diff in the manifest, plus a byte-identical guarantee for every line that was not
// edited. "Has this schedule been tampered with?" is answered by hashing it.

import type { Schedule } from '../types/schedule'

export type WorkingCopyOp =
  | 'set_name'
  | 'set_duration'
  | 'remove_constraint'
  | 'add_link'
  | 'remove_link'
  | 'set_note'
  /** Structural edits (XERlock#139 Phase A): the writer's backend/xerstructure.py. */
  | 'insert_activity'
  | 'delete_activity'
  | 'dissolve_activity'
  /** On its own: every date, float and longest-path flag rewritten from XERlock's engine (issue #102, phase 2). */
  | 'reschedule'
  /** Progress edits (issue #102, phase 3): the writer's backend/xerprogress.py. */
  | 'set_data_date'
  | 'set_actual_start'
  | 'set_actual_finish'
  | 'set_percent_complete'
  | 'set_constraint'

export interface WorkingCopyEdit {
  op: WorkingCopyOp
  task_id?: number
  /** A new activity's code (insert_activity), and the project it goes into: a multi-project file needs it named. */
  code?: string
  proj_id?: number | null
  /** delete_activity: also remove the activity's relationships, which opens the logic around it. */
  drop_links?: boolean
  name?: string
  days?: number
  /** Activity ids. A code is never put here: an activity inserted earlier in the same batch is named by `pred_code` /
   *  `succ_code`, so a code that looks like a number cannot be taken for an id. */
  pred?: number
  succ?: number
  pred_code?: string
  succ_code?: string
  type?: string
  lag_days?: number
  text?: string
  /** 'YYYY-MM-DD HH:MM'. */
  date?: string
  /** An actual finish on work that has not started also needs its start. */
  start?: string
  pct?: number
}

export interface JournalCell {
  table: string
  field: string
  before: string | null
  after: string | null
}

export interface JournalEntry {
  n: number
  op: string
  task_id: number | null
  task_code: string | null
  detail: string
  cells: JournalCell[]
}

export interface WorkingCopyManifest {
  schema: string
  generated_by: { app: string; version: string; url: string }
  generated_at: string
  source: {
    filename: string
    sha256: string
    size_bytes: number
    format: string
    encoding: string
    project: { proj_id: number | null; name: string | null; short_name: string | null; data_date: string | null }
  }
  result: { filename: string; sha256: string; size_bytes: number }
  edits: JournalEntry[]
  diff: {
    lines_replaced: number
    lines_added: number
    lines_removed: number
    lines_changed: number
    truncated: boolean
    text: string
  }
  verification: { method: string; unchanged_line_share: number }
  notes: string[]
  warnings: string[]
  /** Present only on a rescheduled copy: whose dates these are, on what settings, and what was and was not written. */
  rescheduled?: RescheduledBlock
}

export interface RescheduledBlock {
  engine_version: string
  statement: string
  options: { progress_mode: string; float_type: string; lag_calendar: string; critical_basis: string; data_date: string | null }
  activities_changed: number
  stored_dates_that_differed: number
  wbs_summaries_written: number
  warnings: string[]
  refusals: string[]
  round_trip: { compared: number; differing: number }
}

export interface WorkingCopyPayload {
  schema: 'xerlock.workingcopy/1'
  manifest: WorkingCopyManifest
  journal: JournalEntry[]
  summary: {
    edits: number
    activities: number
    cells_changed: number
    lines_added: number
    lines_removed: number
    lines_replaced: number
    source_sha256: string
    result_sha256: string
  }
  diff: WorkingCopyManifest['diff']
  warnings: string[]
}

/** A working copy edits the .xer's own lines. The other formats are different documents
 *  with their own writers, so they say why instead of producing a file that looks right. */
export function workingCopySupport(data: Schedule): { ok: boolean; reason: string | null } {
  const fmt = data.project.source_format
  if (fmt === 'xer') return { ok: true, reason: null }
  if (fmt === 'mpp' || fmt === 'mspdi') {
    return {
      ok: false,
      reason: 'A working copy is written by editing the .xer’s own lines, so it covers Primavera P6 ' +
        'exports only. A Microsoft Project file is a different document with its own writer; ' +
        'edit it in Project.',
    }
  }
  if (fmt === 'pmxml') {
    return {
      ok: false,
      reason: 'This is a Primavera P6 XML export. A working copy is written into the .xer text, ' +
        'so export the programme as .xer (File > Export > XER) and open that instead.',
    }
  }
  return { ok: false, reason: 'This file’s format is not known, so a working copy cannot be written.' }
}

/** A notebook note is a row in TASKMEMO. A cut-down export has no such table, so the writer
 *  refuses the edit; saying so here blocks the row before the write instead of after it. */
export function notebookSupport(data: Schedule): { ok: boolean; reason: string | null } {
  if (data.project.source_format !== 'xer') {
    return { ok: false, reason: 'Notebook notes are written into a P6 .xer export.' }
  }
  if (!data.raw_tables || !data.raw_tables.TASKMEMO) {
    return {
      ok: false,
      reason: 'This export has no notebook table (TASKMEMO), so there is nowhere to record a note. ' +
        'Re-export from P6 with the full data, or send the note as correspondence.',
    }
  }
  return { ok: true, reason: null }
}

/** The version the manifest records. Stamped by Vite at build time. */
export const APP_VERSION: string = __APP_VERSION__

/** SHA-256 of a file's bytes, lowercase hex: the identity a manifest records. */
export async function sha256Hex(bytes: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

export function downloadBytes(bytes: Uint8Array, filename: string, type = 'application/octet-stream'): void {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const url = URL.createObjectURL(new Blob([copy], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** An edit as the view holds it, turned into the writer's JSON. Throws with a message the
 *  view shows verbatim; the writer validates everything again. */
export function toEdit(row: WorkingCopyEdit): WorkingCopyEdit {
  return JSON.parse(JSON.stringify(row)) as WorkingCopyEdit
}
