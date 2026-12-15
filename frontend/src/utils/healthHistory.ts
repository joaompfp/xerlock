// Health over time: the same checks, under one configuration, run on each saved snapshot of a programme and on the
// schedule on screen, so a reviewer sees whether the contractor's updates are getting healthier, and which check moved.
//
// The basis is the point: every column is re-run under the CURRENT configuration (targets, weights, thresholds) on the
// values each file stored. A score from last month's snapshot is therefore comparable with this month's, and is not the
// score anyone saw at the time if the configuration has changed since.

import { CHECK_DEFS, runChecks, weightedScore, type CheckKey, type HealthConfig } from './healthChecks'
import type { ScheduleCore } from '../types/schedule'

export interface HistoryInput {
  /** What the row is called: a snapshot's file name, or "This file". */
  label: string
  /** The file's data date (ISO), or null when it states none. */
  dataDate: string | null
  data: ScheduleCore
}

export interface HistoryPoint {
  label: string
  dataDate: string | null
  /** XERlock's weighted roll-up under the configuration used; not a DCMA figure. */
  score: number
  /** Included checks that pass / are included. */
  passed: number
  included: number
  /** Per check: null when the check is not included for this file. */
  checks: Record<string, { pass: boolean; display: number | string } | null>
}

export interface HistoryChange {
  key: CheckKey
  label: string
  from: string
  to: string
  direction: 'worse' | 'better'
}

/** Points oldest first by data date; a file with no data date goes last, in the order given. */
export function healthHistory(inputs: HistoryInput[], cfg: HealthConfig): HistoryPoint[] {
  const points = inputs.map((x, i) => {
    const { results } = runChecks(x.data, cfg)
    const checks: HistoryPoint['checks'] = {}
    let passed = 0
    let included = 0
    for (const d of CHECK_DEFS) {
      const r = results[d.key]
      if (!r.included) { checks[d.key] = null; continue }
      included++
      if (r.pass) passed++
      checks[d.key] = { pass: r.pass, display: r.display }
    }
    return { i, point: { label: x.label, dataDate: x.dataDate, score: weightedScore(results, cfg), passed, included, checks } as HistoryPoint }
  })
  points.sort((a, b) => {
    const da = a.point.dataDate, db = b.point.dataDate
    if (da && db) return da < db ? -1 : da > db ? 1 : a.i - b.i
    if (da) return -1
    if (db) return 1
    return a.i - b.i
  })
  return points.map(p => p.point)
}

/** The checks whose pass/fail flipped between two consecutive points. A check not included at either end is not a change. */
export function historyChanges(before: HistoryPoint, after: HistoryPoint): HistoryChange[] {
  const out: HistoryChange[] = []
  for (const d of CHECK_DEFS) {
    const a = before.checks[d.key], b = after.checks[d.key]
    if (!a || !b || a.pass === b.pass) continue
    out.push({ key: d.key, label: d.label, from: String(a.display), to: String(b.display), direction: b.pass ? 'better' : 'worse' })
  }
  return out
}

export interface LedgerRow {
  label: string
  dataDate: string | null
  /** False when this update has no activity with that code (added later, or removed): never shown as zero. */
  found: boolean
  finish: string | null
  floatHrs: number | null
  hrsPerDay: number
}

/** One activity followed across the updates by its code: its finish and total float in each file, as that file stored
 *  them. Codes are how P6 names an activity from one export to the next; an update without the code says so. */
export function floatLedger(inputs: HistoryInput[], code: string): LedgerRow[] {
  const rows = inputs.map((x, i) => {
    const a = x.data.activities.find(act => act.task_code === code)
    return {
      i,
      row: {
        label: x.label, dataDate: x.dataDate, found: !!a,
        finish: a ? (a.act_end || a.early_end || null) : null,
        floatHrs: a && a.total_float_hrs != null ? a.total_float_hrs : null,
        hrsPerDay: (a && a.calendar_hrs_per_day) || 8,
      } as LedgerRow,
    }
  })
  rows.sort((a, b) => {
    const da = a.row.dataDate, db = b.row.dataDate
    if (da && db) return da < db ? -1 : da > db ? 1 : a.i - b.i
    return da ? -1 : db ? 1 : a.i - b.i
  })
  return rows.map(r => r.row)
}

/** What makes two parses the same update: the data date and every activity's identity, status, remaining duration, dates, float and
 *  logic. A snapshot with the same fingerprint as the file on screen is that file saved, and is not listed twice; one that
 *  merely shares a data date and an activity count is a different submission and stays. */
export function fingerprint(data: ScheduleCore): string {
  return String(data.project.data_date) + '\n' + data.activities.map(a => [
    a.task_id, a.task_code, a.status, a.remain_duration_hrs, a.act_start, a.act_end, a.early_start, a.early_end, a.late_start, a.late_end,
    a.total_float_hrs, (a.predecessors || []).map(r => `${r.task_id}${r.type}${r.lag_hrs}`).join(','),
  ].join('|')).join('\n')
}
