// Health over time: the same checks, under one configuration, run on each saved snapshot of a programme and on the
// schedule on screen, so a reviewer sees whether the contractor's updates are getting healthier, and which check moved.
//
// The basis is the point: every column is re-run under the CURRENT configuration (targets, weights, thresholds) on the
// values each file stored. A score from last month's snapshot is therefore comparable with this month's, and is not the
// score anyone saw at the time if the configuration has changed since.

import { CHECK_DEFS, runChecks, weightedScore, type CheckKey, type HealthConfig } from './healthChecks'
import type { Schedule, ScheduleCore } from '../types/schedule'

export interface HistoryInput {
  /** What the row is called: a snapshot's file name, or "This file". */
  label: string
  /** The file's data date (ISO), or null when it states none. */
  dataDate: string | null
  data: ScheduleCore
  /** When two files share a data date (or have none), the one with the lower order is the earlier submission: a snapshot's
   *  saved-at time, and the file on screen last. Absent, the order given. */
  order?: number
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

/** Oldest first by data date; files with no data date last; ties by submission order, then as given. */
function chronological<T>(items: T[], key: (t: T) => { dataDate: string | null; order?: number }): T[] {
  return items.map((t, i) => ({ t, i, k: key(t) })).sort((a, b) => {
    const da = a.k.dataDate, db = b.k.dataDate
    if (da && !db) return -1
    if (!da && db) return 1
    if (da && db && da !== db) return da < db ? -1 : 1
    const oa = a.k.order ?? a.i, ob = b.k.order ?? b.i
    return oa !== ob ? oa - ob : a.i - b.i
  }).map(x => x.t)
}

/** The inputs oldest first, in the order the history and the ledger use. */
export function inOrder<T extends HistoryInput>(inputs: T[]): T[] {
  return chronological(inputs, x => x)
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
  return chronological(points, p => ({ dataDate: p.point.dataDate, order: inputs[p.i].order })).map(p => p.point)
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
  return chronological(rows, r => ({ dataDate: r.row.dataDate, order: inputs[r.i].order })).map(r => r.row)
}

/** What makes two parses the same update: the data date and every activity, field for field (identity, status, durations,
 *  dates, float, constraints, resources, logic and the rest). Anything less lets a revision that differs only in a field left
 *  out of the comparison vanish from the history, so equality here means the whole content is equal. A snapshot with the
 *  same fingerprint as the file on screen is that file saved and is not listed twice; one that merely shares a data date and
 *  an activity count is a different submission and stays. JSON drops what a snapshot's own round trip drops, so the two sides
 *  compare like for like. */
export function fingerprint(data: ScheduleCore & Partial<Pick<Schedule, 'calendars'>>): string {
  // The calendars and the project's scheduling options are part of what an update is: the engine reschedules from them, so a
  // revision that changes only a calendar is another submission, not the same parse.
  return JSON.stringify([data.project.data_date, data.activities, data.project.schedule_options ?? null, data.calendars ?? null])
}

/** How far an activity's float moved between two ledger rows, in days: each row's float is converted with its own
 *  calendar before they are subtracted, so a change of calendar cannot hide or invent movement. Null when either side has none. */
export function floatMovedDays(before: LedgerRow, now: LedgerRow): number | null {
  if (!before.found || !now.found || before.floatHrs == null || now.floatHrs == null) return null
  const days = (r: LedgerRow) => (r.floatHrs as number) / (r.hrsPerDay || 8)
  return Math.round((days(now) - days(before)) * 10) / 10
}
