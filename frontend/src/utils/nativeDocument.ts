// The native document in the page (XERlock#139): what the Document view shows and the operations it builds.
// The rules are openCPM's (opencpm.ops, run by backend/nativedoc.py in the worker); this file only turns what a
// person typed into operations, naming a problem before anything is sent.

export interface DocActivity {
  id: string; code: string; name: string; type: string; status: string; hrs: string
  created_here: boolean; es: string | null; ef: string | null
  actual_start: string; actual_finish: string; constraint: string
}
export interface DocRelationship { id: string; pred: string | null; succ: string | null; pred_code: string; succ_code: string; type: string; lag_hrs: number }
export interface DocOperation { op: string; [k: string]: unknown }
export interface DocSummary {
  project: { id: string; name: string }
  activities: DocActivity[]
  relationships: DocRelationship[]
  log: DocOperation[]
  /** Tables of the file the document does not hold, with their row counts. */
  dropped: Record<string, number>
  libraries: Record<string, number>
  data_date: string
  calendars: Array<{ id: string; name: string; default: boolean; exceptions: number }>
  wbs: Array<{ id: string; code: string; name: string }>
  calc: { ok: boolean; reason: string | null; finish: string | null; basis: string }
}
export interface DocState { document: string; summary: DocSummary }
export interface DocXer { xer: string; loss: { dropped_tables: Record<string, number>; notes: string[] } }

export interface DocChange { id: string; label: string; fields?: Array<{ field: string; was: string | null; now: string | null }> }
export interface DocDiff {
  diff: Record<'calendars' | 'wbs' | 'activities' | 'relationships', { added: DocChange[]; removed: DocChange[]; changed: DocChange[] }>
  settings: Array<{ field: string; was: string | null; now: string | null }>
  project: Array<{ field: string; was: string | null; now: string | null }>
  empty: boolean
}
/** What opening an MS Project file as a document is not: shown beside the document. */
export interface DocLoss { dropped_tables: Record<string, number>; notes: string[] }
export interface DocMspdi { mspdi: string; loss: { dropped_tables: Record<string, number>; notes: string[] } }
export interface DocCsv { activities: string; relationships: string; loss: { dropped_tables: Record<string, number>; notes: string[] } }

export type DocForm =
  | 'add_activity' | 'rename' | 'duration' | 'delete_activity' | 'link' | 'unlink'
  | 'actual_start' | 'actual_finish' | 'percent' | 'constraint' | 'data_date'
  | 'add_wbs' | 'move' | 'holiday' | 'remove_holiday'

export interface DocFields {
  code: string; name: string; hrs: number | null; pred: string; succ: string; type: string; lag: number | null
  /** A date and time as a datetime-local input gives it: YYYY-MM-DDTHH:MM (a date alone for a holiday). */
  when: string; start: string; pct: number | null; ctype: string; wbs: string; calendar: string
}

export const EMPTY_FIELDS: DocFields = {
  code: '', name: '', hrs: 8, pred: '', succ: '', type: 'PR_FS', lag: 0,
  when: '', start: '', pct: null, ctype: 'CS_MSOA', wbs: '', calendar: '',
}

export const CONSTRAINT_TYPES: Array<[string, string]> = [
  ['CS_MSO', 'Start on'], ['CS_MSOA', 'Start on or after'], ['CS_MSOB', 'Start on or before'],
  ['CS_MEO', 'Finish on'], ['CS_MEOA', 'Finish on or after'], ['CS_MEOB', 'Finish on or before'],
  ['CS_MANDSTART', 'Mandatory start'], ['CS_MANDFIN', 'Mandatory finish'], ['CS_ALAP', 'As late as possible'],
]

export const FORM_LABELS: Record<DocForm, string> = {
  add_activity: 'Add an activity',
  rename: 'Rename an activity',
  duration: 'Change remaining duration',
  delete_activity: 'Delete an activity (its relationships go with it)',
  link: 'Add a relationship',
  unlink: 'Remove a relationship',
  actual_start: 'Record an actual start',
  actual_finish: 'Record an actual finish',
  percent: 'Record percent complete',
  constraint: 'Set a constraint',
  data_date: 'Move the data date',
  add_wbs: 'Add a WBS element',
  move: 'Move an activity to a WBS element',
  holiday: 'Add a calendar holiday',
  remove_holiday: 'Remove a calendar holiday',
}

export const LINK_TYPES: Array<[string, string]> = [
  ['PR_FS', 'Finish to start'], ['PR_SS', 'Start to start'], ['PR_FF', 'Finish to finish'], ['PR_SF', 'Start to finish'],
]

export type Built = { ok: true; operations: DocOperation[] } | { ok: false; problem: string }

function byCode(summary: DocSummary, code: string, what: string): { id: string; activity: DocActivity } | string {
  const wanted = code.trim()
  if (!wanted) return `${what}: name an activity.`
  const found = summary.activities.filter(a => a.code === wanted)
  if (found.length === 0) return `${what}: no activity has the code ${wanted}.`
  if (found.length > 1) return `${what}: ${found.length} activities share the code ${wanted}; the document tells them apart, a code cannot.`
  return { id: found[0].id, activity: found[0] }
}

/** The operations a form stands for, or the problem that stops it. Hours are working hours on the activity's calendar. */
export function buildOperations(form: DocForm, f: DocFields, summary: DocSummary): Built {
  // A cleared number input is '' at runtime (v-model.number), not null: only a finite number passes.
  const need = (v: unknown, what: string): string | null =>
    typeof v !== 'number' || !Number.isFinite(v) || v < 0 ? `${what} is a number of hours, zero or more.` : null
  if (form === 'add_activity') {
    if (!f.code.trim()) return { ok: false, problem: 'An activity needs a code.' }
    const bad = need(f.hrs, 'The duration')
    if (bad) return { ok: false, problem: bad }
    return { ok: true, operations: [{ op: 'add_activity', code: f.code.trim(), name: f.name.trim(), duration_hrs: f.hrs }] }
  }
  if (form === 'rename' || form === 'duration' || form === 'delete_activity') {
    const a = byCode(summary, f.code, 'This change')
    if (typeof a === 'string') return { ok: false, problem: a }
    if (form === 'delete_activity') return { ok: true, operations: [{ op: 'delete_activity', activity: a.id }] }
    if (form === 'rename') {
      if (!f.name.trim()) return { ok: false, problem: 'The new name is empty.' }
      return { ok: true, operations: [{ op: 'set', activity: a.id, field: 'task_name', value: f.name.trim() }] }
    }
    const bad = need(f.hrs, 'The duration')
    if (bad) return { ok: false, problem: bad }
    const value = String(f.hrs)
    const ops: DocOperation[] = [{ op: 'set', activity: a.id, field: 'remain_drtn_hr_cnt', value }]
    // Work that has not started also carries the planned duration; started work keeps its plan.
    if (a.activity.status === 'TK_NotStart') ops.push({ op: 'set', activity: a.id, field: 'target_drtn_hr_cnt', value })
    return { ok: true, operations: ops }
  }
  const extra = buildProgress(form, f, summary)
  if (extra) return extra
  const p = byCode(summary, f.pred, 'The predecessor')
  if (typeof p === 'string') return { ok: false, problem: p }
  const s = byCode(summary, f.succ, 'The successor')
  if (typeof s === 'string') return { ok: false, problem: s }
  if (form === 'unlink') {
    const rel = summary.relationships.find(r => r.pred === p.id && r.succ === s.id)
    return rel ? { ok: true, operations: [{ op: 'unlink', relationship: rel.id }] }
      : { ok: false, problem: `${f.pred.trim()} and ${f.succ.trim()} are not linked.` }
  }
  const blank = (f.lag as unknown) === null || (f.lag as unknown) === ''
  if (!blank && (typeof f.lag !== 'number' || !Number.isFinite(f.lag))) return { ok: false, problem: 'The lag is a number of hours.' }
  return { ok: true, operations: [{ op: 'link', pred: p.id, succ: s.id, type: f.type || 'PR_FS', lag_hrs: blank ? 0 : f.lag }] }
}

/** One log entry in words, by the codes the document had when it was read. */
export function describeOperation(op: DocOperation, summary: DocSummary): string {
  const code = (id: unknown) => summary.activities.find(a => a.id === id)?.code ?? '(deleted)'
  switch (op.op) {
    case 'add_activity': return `Added ${op.code} for ${op.duration_hrs} h`
    case 'delete_activity': return `Deleted ${code(op.activity)}`
    case 'set': return `${code(op.activity)}: ${op.field} ${op.was === undefined || op.was === null || op.was === '' ? '' : `${op.was} → `}${op.value}`
    case 'link': return `Linked ${code(op.pred)} → ${code(op.succ)} (${op.type}, lag ${op.lag_hrs} h)`
    case 'unlink': return 'Removed a relationship'
    case 'set_actual_start': return `${code(op.activity)}: started ${op.date}`
    case 'set_actual_finish': return `${code(op.activity)}: finished ${op.date}`
    case 'set_percent_complete': return `${code(op.activity)}: ${op.pct}% complete`
    case 'set_constraint': return `${code(op.activity)}: constraint ${op.type}${op.date ? ` ${op.date}` : ''}${op.ignored_by_p6 ? ' (P6 ignores it on started work)' : ''}`
    case 'set_data_date': return `Data date ${op.was ? `${op.was} → ` : ''}${op.date}`
    case 'add_wbs': return `Added WBS element ${op.code}`
    case 'move_activity': return `${code(op.activity)} moved to another WBS element`
    case 'add_exception': return `Calendar: ${op.date} ${(op.periods as unknown[] | undefined)?.length ? 'is worked' : 'is a holiday'}`
    case 'remove_exception': return `Calendar: ${op.date} is back to its weekday pattern`
    case 'set_weekday': return `Calendar: weekday ${op.weekday} pattern changed`
    case 'adopt_library': return `Adopted library ${(op.library as { id: string; version: number }).id} version ${(op.library as { version: number }).version}`
    case 'set_setting': return `Setting ${op.field}: ${op.value}`
    default: return String(op.op)
  }
}

/** A datetime-local value as the document wants it: 'YYYY-MM-DD HH:MM'. */
function stamp(v: string, what: string): string | { problem: string } {
  const m = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})$/.exec(v.trim())
  return m ? `${m[1]} ${m[2]}` : { problem: `${what} needs a date and a time.` }
}

function buildProgress(form: DocForm, f: DocFields, summary: DocSummary): Built | null {
  const fail = (problem: string): Built => ({ ok: false, problem })
  if (form === 'data_date') {
    const d = stamp(f.when, 'The data date')
    return typeof d === 'string' ? { ok: true, operations: [{ op: 'set_data_date', date: d }] } : fail(d.problem)
  }
  if (form === 'add_wbs') {
    if (!f.code.trim()) return fail('A WBS element needs a code.')
    const parent = f.wbs.trim() ? summary.wbs.find(w => w.code === f.wbs.trim()) : undefined
    if (f.wbs.trim() && !parent) return fail(`No WBS element has the code ${f.wbs.trim()}.`)
    return { ok: true, operations: [{ op: 'add_wbs', code: f.code.trim(), name: f.name.trim(), ...(parent ? { parent: parent.id } : {}) }] }
  }
  if (form === 'holiday' || form === 'remove_holiday') {
    const cal = summary.calendars.find(c => c.id === f.calendar) ?? summary.calendars.find(c => c.default)
    if (!cal) return fail('The document has no calendar.')
    const day = f.when.trim().slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return fail('Give the date of the holiday.')
    return { ok: true, operations: [form === 'holiday' ? { op: 'add_exception', calendar: cal.id, date: day, periods: [] }
      : { op: 'remove_exception', calendar: cal.id, date: day }] }
  }
  if (!['actual_start', 'actual_finish', 'percent', 'constraint', 'move'].includes(form)) return null
  const a = byCode(summary, f.code, 'This change')
  if (typeof a === 'string') return fail(a)
  if (form === 'move') {
    const w = summary.wbs.find(x => x.code === f.wbs.trim())
    return w ? { ok: true, operations: [{ op: 'move_activity', activity: a.id, wbs: w.id }] } : fail(`No WBS element has the code ${f.wbs.trim()}.`)
  }
  if (form === 'percent') {
    return typeof f.pct === 'number' && Number.isFinite(f.pct)
      ? { ok: true, operations: [{ op: 'set_percent_complete', activity: a.id, pct: f.pct }] } : fail('The percent complete is a number.')
  }
  if (form === 'constraint') {
    if (f.ctype === 'CS_ALAP') return { ok: true, operations: [{ op: 'set_constraint', activity: a.id, type: 'CS_ALAP' }] }
    const d = stamp(f.when, 'A constraint')
    return typeof d === 'string' ? { ok: true, operations: [{ op: 'set_constraint', activity: a.id, type: f.ctype, date: d }] } : fail(d.problem)
  }
  const d = stamp(f.when, 'An actual date')
  if (typeof d !== 'string') return fail(d.problem)
  if (form === 'actual_start') return { ok: true, operations: [{ op: 'set_actual_start', activity: a.id, date: d }] }
  const start = f.start.trim() ? stamp(f.start, 'The actual start') : undefined
  if (start && typeof start !== 'string') return fail(start.problem)
  return { ok: true, operations: [{ op: 'set_actual_finish', activity: a.id, date: d, ...(start ? { start } : {}) }] }
}
