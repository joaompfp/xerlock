// The native document in the page (XERlock#139): what the Document view shows and the operations it builds.
// The rules are openCPM's (opencpm.ops, run by backend/nativedoc.py in the worker); this file only turns what a
// person typed into operations, naming a problem before anything is sent.

export interface DocActivity {
  id: string; code: string; name: string; type: string; status: string; hrs: string
  created_here: boolean; es: string | null; ef: string | null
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
  calc: { ok: boolean; reason: string | null; finish: string | null; basis: string }
}
export interface DocState { document: string; summary: DocSummary }
export interface DocXer { xer: string; loss: { dropped_tables: Record<string, number>; notes: string[] } }

export type DocForm =
  | 'add_activity' | 'rename' | 'duration' | 'delete_activity' | 'link' | 'unlink'

export interface DocFields {
  code: string; name: string; hrs: number | null; pred: string; succ: string; type: string; lag: number | null
}

export const FORM_LABELS: Record<DocForm, string> = {
  add_activity: 'Add an activity',
  rename: 'Rename an activity',
  duration: 'Change remaining duration',
  delete_activity: 'Delete an activity (its relationships go with it)',
  link: 'Add a relationship',
  unlink: 'Remove a relationship',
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
    case 'set_setting': return `Setting ${op.field}: ${op.value}`
    default: return String(op.op)
  }
}
