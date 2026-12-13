// The review document: one assessment of a schedule as a versioned JSON object, built from
// the same check run the Health Check view shows. It is what the JSON export writes and
// what the narrative report (.docx) renders — one authoritative set of figures, so the
// spreadsheet, the memo and any integration cannot disagree.
//
// Deterministic by construction: every number comes from runChecks and the parsed project,
// every list has a stated order, and the only timestamp is `generated_at`. No model writes
// a forensic deliverable's sentences.

import { CHECK_DEFS, runChecks, weightedScore, scoreBreakdown, type CheckKey, type HealthState } from './healthChecks'
import { profileSummary, type CriterionEntry } from './criteria'
import type { Annotations, UnmatchedNote } from './annotations'
import { SEVERITY_LABELS, provenanceText } from './annotations'
import { reportRowOrder } from './export'
import { provenanceStatement } from './recalcMode'
import type { ScheduleCore } from '../types/schedule'

export const REVIEW_SCHEMA = 'xerlock.review/1'

export interface ReviewCheck {
  key: CheckKey
  label: string
  /** 'DCMA nn' or 'XERlock'. */
  source: string
  unit: string
  target: number
  /** The check's own threshold in working days (High Float's 44, Lags' 0), when it has one. */
  param: number | null
  /** The measured value (a percentage of its own denominator, a count, or the ratio). */
  value: number
  /** What a percentage check divides by (the activities or links in its scope). */
  denominator: number
  display: number | string
  pass: boolean
  included: boolean
  weight: number
  /** Points of the 100 this check is worth, and what it costs while failing. */
  points: number
  points_lost: number
  clause: string | null
  severity: string | null
  evidence: string | null
}

export interface ReviewNote {
  activity_code: string
  activity_name: string | null
  severity: string | null
  status: 'open' | 'closed'
  note: string
  updated_at: string | null
  provenance: string
}

export interface ReviewDocument {
  schema: string
  generated_at: string
  tool: { name: string; version: string; license: string; source: string }
  /** Words saying the values below are XERlock's recalculation, not the file's; null when they are the file's. */
  provenance: string[] | null
  project: {
    name: string
    data_date: string | null
    source_format: string | null
    activities: number
    milestones: number
    complete: number
    active: number
    not_started: number
    pct_complete: number
    earliest_start: string | null
    latest_end: string | null
    longest_path_activities: number
    critical_activities: number
    negative_float_activities: number
  }
  assessment: {
    profile: { name: string; client: string; contract: string; revision: string; summary: string }
    score: number
    checks_included: number
    checks_passed: number
    failing: string[]
    checks: ReviewCheck[]
    not_checkable: { key: string; label: string; reason: string }[]
  }
  scheduling: {
    options: Record<string, unknown>
    recalculation: unknown
    critical_path_test: unknown
    cpli: unknown
  }
  notes: {
    annotated_activities: number
    open: number
    closed: number
    unmatched: number
    by_severity: Record<string, number>
    items: ReviewNote[]
    unmatched_items: { activity_code: string; severity: string | null; status: string; note: string; provenance: string }[]
  }
  method: string[]
}

function criterionOf(criteria: Record<CheckKey, CriterionEntry>, key: CheckKey) {
  const c = criteria?.[key] ?? {}
  return {
    clause: c.clause?.trim() || null,
    severity: c.severity || null,
    evidence: c.evidence?.trim() || null,
  }
}

export function buildReviewDocument(data: ScheduleCore, state: HealthState, annotations: Annotations, unmatched: UnmatchedNote[] = []): ReviewDocument {
  const { cfg } = state
  const checks = runChecks(data, cfg)
  const score = weightedScore(checks.results, cfg)
  const shares = new Map(scoreBreakdown(checks.results, cfg).map(s => [s.key, s]))
  const includedDefs = CHECK_DEFS.filter(d => checks.results[d.key].included)

  const rows: ReviewCheck[] = includedDefs.map(d => {
    const r = checks.results[d.key]
    const share = shares.get(d.key)
    const meta = criterionOf(state.criteria, d.key)
    return {
      key: d.key,
      label: d.label,
      source: d.source,
      unit: d.unit,
      target: cfg[d.key].target,
      param: cfg[d.key].param ?? null,
      value: r.value,
      denominator: r.denom,
      display: r.display,
      pass: r.pass,
      included: r.included,
      weight: share?.weight ?? cfg[d.key].weight,
      points: share?.points ?? 0,
      points_lost: share?.lost ?? 0,
      ...meta,
    }
  })

  const notCheckable = CHECK_DEFS
    .filter(d => !checks.availability[d.key])
    .map(d => ({ key: d.key, label: d.label, reason: checks.naReasons[d.key] || d.naReason || 'not checkable in this file' }))

  const actById = new Map(data.activities.map(a => [a.task_id, a]))
  const noteEntries = Object.entries(annotations).flatMap(([taskId, ann]) => {
    const activity = actById.get(Number(taskId))
    return activity ? [{ ann, activity }] : []
  }).sort((a, b) => reportRowOrder({ ann: a.ann, code: a.activity.task_code }, { ann: b.ann, code: b.activity.task_code }))
  const items: ReviewNote[] = noteEntries.map(({ ann, activity }) => ({
    activity_code: activity.task_code,
    activity_name: activity.task_name,
    severity: ann.severity ?? null,
    status: ann.status === 'closed' ? 'closed' : 'open',
    note: ann.note || '',
    updated_at: ann.updatedAt ? new Date(ann.updatedAt).toISOString() : null,
    provenance: provenanceText(ann),
  }))
  const open = items.filter(n => n.status === 'open').length
  const bySeverity: Record<string, number> = {}
  for (const n of items) {
    if (n.status !== 'open' || !n.severity) continue
    bySeverity[n.severity] = (bySeverity[n.severity] || 0) + 1
  }

  const p = data.project
  return {
    schema: REVIEW_SCHEMA,
    generated_at: new Date().toISOString(),
    tool: {
      name: 'XERlock',
      version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev',
      license: 'AGPL-3.0-or-later',
      source: 'https://github.com/joaompfp/xerlock',
    },
    provenance: provenanceStatement(p).length ? provenanceStatement(p) : null,
    project: {
      name: p.proj_short_name,
      data_date: p.data_date ?? null,
      source_format: p.source_format ?? null,
      activities: p.total_activities,
      milestones: p.total_milestones,
      complete: p.total_complete,
      active: p.total_active,
      not_started: p.total_not_started,
      pct_complete: p.pct_complete,
      earliest_start: p.earliest_start ?? null,
      latest_end: p.latest_end ?? null,
      longest_path_activities: p.total_longest_path,
      critical_activities: p.total_critical,
      negative_float_activities: p.total_negative_float,
    },
    assessment: {
      profile: {
        name: state.profile.name || '',
        client: state.profile.client || '',
        contract: state.profile.contract || '',
        revision: state.profile.revision || '',
        summary: profileSummary(state.profile),
      },
      score,
      checks_included: includedDefs.length,
      checks_passed: includedDefs.filter(d => checks.results[d.key].pass).length,
      failing: rows.filter(r => !r.pass).map(r => r.label),
      checks: rows,
      not_checkable: notCheckable,
    },
    scheduling: {
      options: (p.schedule_options ?? {}) as Record<string, unknown>,
      recalculation: p.recalculation ?? null,
      critical_path_test: p.critical_path_test ?? null,
      cpli: p.cpli ?? null,
    },
    notes: {
      annotated_activities: items.length,
      open,
      closed: items.length - open,
      unmatched: unmatched.length,
      by_severity: bySeverity,
      items,
      unmatched_items: unmatched.map(u => ({
        activity_code: u.code,
        severity: u.severity ?? null,
        status: u.status,
        note: u.note,
        provenance: provenanceText(u),
      })),
    },
    method: [
      'Read-only: the schedule was parsed in memory, never stored and never modified. Every figure here is recomputed from the parsed file.',
      'DCMA 14-Point Assessment metrics follow DCMA\'s definitions; checks marked XERlock are additions, not DCMA figures. The score is XERlock\'s weighted share of passing checks, not a DCMA metric.',
      'The recalculation engine reproduces the file\'s own dates and float from its logic before any derived check is trusted. The Critical Path Test runs only when that comparison is exact.',
      'A check that cannot run on this file says so and is left out of the score; it is never counted as a pass.',
      'The profile above names the client, contract and clause behind each threshold where the reviewer supplied them.',
    ],
  }
}

/** "DCMA 05 Hard Constraints — clause 4.2 (major)" for a report line. */
export function checkLabel(check: ReviewCheck): string {
  const parts = [check.source, check.label]
  const line = parts.join(' ')
  const extras = [check.clause ? `clause ${check.clause}` : '', check.severity ? check.severity : ''].filter(Boolean)
  return extras.length ? `${line} — ${extras.join(', ')}` : line
}

export function severityLabel(severity: string | null): string {
  return (severity && SEVERITY_LABELS[severity]) || '—'
}
