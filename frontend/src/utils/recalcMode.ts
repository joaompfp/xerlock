// Recalculate mode: a schedule whose dates, float and critical flags come from XERlock's engine
// (backend/recalculated.py) instead of the file, for a file exported without a recalculation in P6.
//
// The one rule, from the spec of issue #102: it must always be unmistakable what XERlock
// recalculated and what came from the file. So this never edits the schedule that was loaded: it
// returns a copy in which each recalculated activity carries `recalc`, the file's own values and the
// fields that differ, and the copy's project says so. A surface that cannot show that marking is
// given the original instead (App.vue decides which), and nothing is replaced silently.

import type { Activity, RecalculatedBy, Schedule } from '../types/schedule'
import { slim } from './scenario'

export interface RecalculatedActivity {
  es: string | null; ef: string | null; ls: string | null; lf: string | null
  tf: number | null; ff: number | null
  critical: boolean
  driving: number[]
}

/** backend/recalculated.py's answer. */
export interface RecalculatedResult {
  schema: 'xerlock.recalculated/1'
  options: { progress_mode: string; float_type: string; lag_calendar: string; critical_basis: string; data_date: string | null }
  activities: Record<string, RecalculatedActivity>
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
]

export function showsRecalculated(tabId: string): boolean {
  return RECALCULATED_VIEWS.some(v => v.id === tabId)
}

/** Whether the file's stored dates differ from a recalculation in at least one activity, so the page
 *  should offer to recalculate. False for a file the engine does not model, which has nothing to offer. */
export function staleStoredDates(data: Schedule): number {
  const r = data.project.recalculation
  return r && r.supported ? r.differing : 0
}

/** A copy of `data` whose recalculated activities carry the engine's values and `recalc`. */
export function applyRecalculated(data: Schedule, result: RecalculatedResult, engineVersion: string): Schedule {
  const activities: Activity[] = data.activities.map(a => {
    const r = result.activities[String(a.task_id)]
    if (!r) return a
    return {
      ...a,
      early_start: r.es, early_end: r.ef, late_start: r.ls, late_end: r.lf,
      total_float_hrs: r.tf, free_float_hrs: r.ff ?? a.free_float_hrs,
      is_critical: r.critical,
      is_negative_float: r.tf !== null && r.tf < 0,
      recalc: {
        stored: {
          early_start: a.early_start, early_end: a.early_end, late_start: a.late_start, late_end: a.late_end,
          total_float_hrs: a.total_float_hrs, free_float_hrs: a.free_float_hrs, is_critical: a.is_critical,
        },
        differs: result.differs[String(a.task_id)] || [],
        differs_known: !result.differs_truncated,
      },
    }
  })
  const recalculated_by: RecalculatedBy = {
    engine_version: engineVersion, options: result.options, differing: result.differing, warnings: result.warnings,
  }
  return { ...data, activities, project: { ...data.project, recalculated_by } }
}

/** True when this activity's value for `field` (es, ef, ls, lf, tf, ff) is recalculated and the file's differs. */
export function differsFromFile(a: Activity, field: string): boolean {
  return !!a.recalc && a.recalc.differs.includes(field)
}

export function isRecalculated(a: Activity): boolean {
  return !!a.recalc
}

export async function runRecalculated(data: Schedule): Promise<RecalculatedResult> {
  const { runScenarioLocally } = await import('./localParser')
  // The served structure carries everything the engine needs; the worker sees nothing else.
  return await runScenarioLocally('recalculate', slim(data), {}) as RecalculatedResult
}
