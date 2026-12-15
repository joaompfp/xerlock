// Recalculate mode: a schedule whose dates, float and critical flags come from XERlock's engine
// (backend/recalculated.py) instead of the file, for a file exported without a recalculation in P6.
//
// The one rule, from the spec of issue #102: it must always be unmistakable what XERlock
// recalculated and what came from the file. So this never edits the schedule that was loaded: it
// returns a copy in which each recalculated activity carries `recalc`, the file's own values and the
// fields that differ, and the copy's project says so. A surface that cannot show that marking is
// given the original instead (App.vue decides which), and nothing is replaced silently.

import type { Activity, RecalculatedBy, Relationship, Schedule } from '../types/schedule'
import { slim } from './scenario'
import { formatDate, formatFloat } from './format'

export interface RecalculatedActivity {
  es: string | null; ef: string | null; ls: string | null; lf: string | null
  tf: number | null; ff: number | null
  critical: boolean
  /** On the Longest Path as the parser traces it. */
  longest: boolean
  driving: number[]
  /** The float path number (1 = longest path), when the activity lies on one of the first 20. */
  float_path?: number
}

/** backend/recalculated.py's answer. */
export interface RecalculatedResult {
  schema: 'xerlock.recalculated/1'
  options: { progress_mode: string; float_type: string; lag_calendar: string; critical_basis: string; data_date: string | null }
  activities: Record<string, RecalculatedActivity>
  /** Driving chains numbered by proximity to critical, and what the numbering rests on. */
  float_paths?: { basis: string; stored_in_file?: boolean; unassigned: number; paths: { number: number; ends_at: number; activities: number; total_float_hrs: number }[] }
  /** The project figures the parser derives from the activities, recomputed from the recalculated ones. */
  project: Pick<Schedule['project'], 'earliest_start' | 'latest_end' | 'total_critical' | 'total_longest_path' | 'total_negative_float' | 'cpli'>
  differing: number
  differs: Record<string, string[]>
  differs_truncated: boolean
  warnings: string[]
}

/** The views that show recalculated values and mark each one. A view not named here gets the file's
 *  own values, whatever the mode: "if provenance cannot be shown somewhere, that surface does not get
 *  recalculated values". The banner lists these by name. */
export const RECALCULATED_VIEWS: { id: string; label: string }[] = [
  { id: 'table', label: 'Activity table' },
  { id: 'gantt', label: 'Gantt chart' },
  { id: 'story', label: 'Critical path' },
  { id: 'whatif', label: 'What-if (from the recalculation)' },
  { id: 'risk', label: 'Risk simulation (from the recalculation)' },
  { id: 'health', label: 'Health check' },
  { id: 'review', label: 'Review (when no earlier file is loaded)' },
]

export function showsRecalculated(tabId: string): boolean {
  return RECALCULATED_VIEWS.some(v => v.id === tabId)
}

/** The schedule a view is given. The recalculated one only on a view that marks recalculated values, and
 *  never on the Review while an earlier file is loaded: its comparison would set XERlock's recalculated
 *  dates against the earlier file's stored ones, which is not a like-for-like difference. */
export function viewData(tabId: string, stored: Schedule, recalculated: Schedule | null, hasEarlierFile: boolean): Schedule {
  if (!recalculated || !showsRecalculated(tabId)) return stored
  if (tabId === 'review' && hasEarlierFile) return stored
  return recalculated
}

/** Whether the file's stored dates differ from a recalculation in at least one activity, so the page
 *  should offer to recalculate. False for a file the engine does not model, which has nothing to offer. */
export function staleStoredDates(data: Schedule): number {
  const r = data.project.recalculation
  return r && r.supported ? r.differing : 0
}

/** A copy of `data` whose recalculated activities carry the engine's values and `recalc`. */
export function applyRecalculated(data: Schedule, result: RecalculatedResult, engineVersion: string): Schedule {
  // Which relationships drive, as the engine found them. The relationship values the file stored (driving,
  // free float) were computed from its stored dates, so on any relationship that touches a recalculated
  // activity they are replaced: `driving` from the recalculation, and the relationship's free float, which
  // the engine does not compute link by link, withdrawn rather than shown as if it still held.
  const placed = (id: number) => result.activities[String(id)]
  const drives = (pred: number, succ: number) => placed(succ)?.driving.includes(pred) ?? false
  const rels = (rs: Relationship[], mine: number, mineIsSucc: boolean): Relationship[] => rs.map(rel => {
    const other = rel.task_id
    const [pred, succ] = mineIsSucc ? [other, mine] : [mine, other]
    if (!placed(pred) && !placed(succ)) return rel
    return { ...rel, driving: placed(succ) ? drives(pred, succ) : rel.driving, free_float_hrs: null }
  })
  const activities: Activity[] = data.activities.map(a => {
    const r = result.activities[String(a.task_id)]
    const predecessors = rels(a.predecessors || [], a.task_id, true)
    const successors = rels(a.successors || [], a.task_id, false)
    // An activity nothing about which was recalculated is the very same object, so nothing is copied for it.
    if (!r && predecessors.every((x, i) => x === a.predecessors[i]) && successors.every((x, i) => x === a.successors[i])) return a
    if (!r) return { ...a, predecessors, successors }
    return {
      ...a,
      predecessors, successors,
      early_start: r.es, early_end: r.ef, late_start: r.ls, late_end: r.lf,
      total_float_hrs: r.tf, free_float_hrs: r.ff ?? a.free_float_hrs,
      is_critical: r.critical,
      is_longest_path: r.longest,
      driving_path_flag: r.longest,
      is_negative_float: r.tf !== null && r.tf < 0,
      recalc: {
        stored: {
          early_start: a.early_start, early_end: a.early_end, late_start: a.late_start, late_end: a.late_end,
          total_float_hrs: a.total_float_hrs, free_float_hrs: a.free_float_hrs, is_critical: a.is_critical,
        },
        differs: result.differs[String(a.task_id)] || [],
        float_path: r.float_path,
        differs_known: !result.differs_truncated,
      },
    }
  })
  const recalculated_by: RecalculatedBy = {
    engine_version: engineVersion, options: result.options, differing: result.differing, warnings: result.warnings,
    float_path_basis: result.float_paths?.basis,
    float_path_stored_in_file: result.float_paths?.stored_in_file,
  }
  // The project's own figures are derived from the activities: left as the file has them they would
  // contradict the activities beside them, and a chart drawn on the file's range would clip moved dates.
  return { ...data, activities, project: { ...data.project, ...result.project, recalculated_by } }
}

/** True when this activity's value for `field` (es, ef, ls, lf, tf, ff) is recalculated and the file's differs. */
export function differsFromFile(a: Activity, field: string): boolean {
  return !!a.recalc && a.recalc.differs.includes(field)
}

/** The line a hover text adds to say a value is XERlock's and what the file stored: empty for a value that is the file's. */
export function recalculatedNote(a: Activity): string {
  if (!a.recalc) return ''
  const st = a.recalc.stored
  const wrong = a.recalc.differs.length > 0
  return `\nRecalculated by XERlock, not P6. The file stored: ${formatDate(st.early_start)} → ${formatDate(st.early_end)}` +
    (wrong ? ' (differs)' : a.recalc.differs_known ? ' (the same)' : ' (whether it differs is not known)')
}

/** The words every report, export and page uses to say its values are XERlock's. Empty when they are the file's. */
export function provenanceStatement(project: { recalculated_by?: RecalculatedBy }): string[] {
  const by = project.recalculated_by
  if (!by) return []
  const o = by.options
  return [
    `Dates, float and critical flags here were recalculated by XERlock v${by.engine_version}, not by Primavera P6.`,
    `Settings used: ${o.progress_mode} progress mode, ${o.float_type} float, lag on the ${o.lag_calendar} calendar, critical = ${o.critical_basis}, data date ${o.data_date ?? 'none'}.`,
    `The dates stored in the file differ from this recalculation in ${by.differing} ${by.differing === 1 ? 'activity' : 'activities'}.`,
    ...by.warnings.map(w => `Note: ${w}.`),
    ...(by.float_path_basis ? [`Float path numbers: ${by.float_path_basis}.`] : []),
  ]
}

export function isRecalculated(a: Activity): boolean {
  return !!a.recalc
}

export type MarkField = 'es' | 'ef' | 'tf'

/** Whether the value a view shows for `field` is XERlock's. A start or finish that has actually happened
 *  is shown from the file (`displayStart`/`displayEnd` prefer the actual date), so it is not marked. */
export function valueIsRecalculated(a: Activity, field: MarkField): boolean {
  if (!a.recalc) return false
  if (field === 'es' && a.act_start) return false
  if (field === 'ef' && a.act_end) return false
  return true
}

/** The mark on a value XERlock recalculated (styles/recalc.css), stronger where the file's was wrong. */
export function markClass(a: Activity, field: MarkField): (string | Record<string, boolean>)[] | null {
  return valueIsRecalculated(a, field) ? ['recalc-val', { differs: differsFromFile(a, field) }] : null
}

/** What the file stored, said where the recalculated value is; for a value shown from the file, that it is the file's. */
export function markTitle(a: Activity, field: MarkField): string | undefined {
  if (!a.recalc) return undefined
  if (!valueIsRecalculated(a, field)) return `Actual ${field === 'es' ? 'start' : 'finish'}: from the file, not recalculated`
  const st = a.recalc.stored
  const stored = field === 'es' ? formatDate(st.early_start) : field === 'ef' ? formatDate(st.early_end)
    : formatFloat(st.total_float_hrs, a.calendar_hrs_per_day)
  const verdict = differsFromFile(a, field) ? ' (wrong)' : a.recalc.differs_known ? ' (the same)' : ' (this file has too many differences to list, so whether it differs is not known)'
  return `Recalculated by XERlock. The file stored: ${stored || '—'}${verdict}`
}

export async function runRecalculated(data: Schedule): Promise<RecalculatedResult> {
  const { runScenarioLocally } = await import('./localParser')
  // The served structure carries everything the engine needs; the worker sees nothing else.
  return await runScenarioLocally('recalculate', slim(data), {}) as RecalculatedResult
}
