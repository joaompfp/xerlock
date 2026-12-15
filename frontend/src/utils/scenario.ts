// The scenario tools — the risk simulation (QSRA) and the what-if sandbox — as the page
// talks to them. Both run in the in-browser Python worker on every surface: a schedule
// the user never uploaded must not start travelling because a simulation needs a CPU.
// The shapes below are backend/qsra.py and backend/whatif.py's responses, documented in
// docs/SCENARIOS.md; the server route /api/scenario serves the same two shapes to
// integrations.

import type { Activity, Schedule } from '../types/schedule'

export interface ScenarioSummary {
  finish: string | null
  finish_activity: string | null
  critical_count: number
  critical_basis: string
}

export interface ScenarioSelfCheck {
  compared: number
  differing: number
  self_checked: boolean
}

export interface QsraResult {
  schema: 'xerlock.qsra/1'
  supported: boolean
  reason: string | null
  self_check: ScenarioSelfCheck
  /** 'file': the baseline reproduces the file's own dates. 'recalculated': it is XERlock's recalculation of a stale file. */
  basis?: 'file' | 'recalculated'
  iterations: number
  seed: number
  factors: { low: number; mode: number; high: number }
  sampled_activities: number
  baseline: ScenarioSummary
  finish: {
    p10: string; p50: string; p80: string; p90: string
    mean: string; min: string; max: string
    std_dev_hrs: number
    std_dev_days: number
    p50_delta_hrs: number
    p50_delta_days: number | null
    p80_delta_days: number | null
    p90_delta_days: number | null
    baseline_percentile: number | null
  }
  target: { date: string | null; source: string; probability: number | null }
  histogram: { from: string; to: string; count: number }[]
  tornado: TornadoRow[]
  tornado_screen: string
  independent_durations: boolean
  elapsed_ms: number
}

export interface TornadoRow {
  task_id: number
  task_code: string | null
  task_name: string | null
  remaining_hrs: number
  finish_low: string
  finish_high: string
  span_hrs: number
  span_days: number
}

export interface AppliedChange {
  op: string
  task_id: number
  task_code: string | null
  detail: string
}

export interface ChangedActivity {
  task_id: number
  task_code: string | null
  task_name: string | null
  es_before: string | null
  es_after: string | null
  ef_before: string | null
  ef_after: string | null
  tf_before: number | null
  tf_after: number | null
  es_delta_hrs: number | null
  ef_delta_hrs: number | null
  tf_delta_hrs: number | null
  newly_critical: boolean
  left_critical: boolean
}

/** An activity a fragnet proposes, as the copy schedules it. Not in the file; every figure is the engine's. */
export interface AddedActivity {
  task_id: number
  task_code: string
  task_name: string
  es: string | null
  ef: string | null
  tf: number | null
  critical: boolean
}

export interface WhatIfResult {
  schema: 'xerlock.whatif/1'
  supported: boolean
  reason: string | null
  self_check: ScenarioSelfCheck
  /** 'file': the baseline reproduces the file's own dates. 'recalculated': it is XERlock's recalculation of a stale file. */
  basis?: 'file' | 'recalculated'
  applied: AppliedChange[]
  /** The activities a fragnet proposed, scheduled on the copy; empty when no change added any. */
  added: AddedActivity[]
  baseline: ScenarioSummary
  scenario: ScenarioSummary
  finish_delta_hrs: number | null
  finish_delta_days: number | null
  changed_count: number
  changed: ChangedActivity[]
  truncated: boolean
  newly_critical: string[]
  left_critical: string[]
}

/** One proposed edit, as the sandbox's rows build it (backend/whatif.py validates each). */
export interface FragnetLinkOp { pred: number | string; succ: number | string; type?: string; lag_days?: number }
export interface WhatIfOp {
  op: 'remove_constraint' | 'set_duration' | 'add_link' | 'remove_link' | 'add_fragnet'
  task_id?: number
  days?: number
  pred?: number
  succ?: number
  type?: string
  lag_days?: number
  /** add_fragnet: the proposed activities (`ref` is their ID) and the relationships tying them in (an end is a `ref` or an activity number of the file). */
  activities?: { ref: string; name?: string; days: number }[]
  links?: FragnetLinkOp[]
}

export interface QsraOptions {
  iterations: number
  seed: number
  low: number
  mode: number
  high: number
  /** 'recalculated' starts from XERlock's recalculation of a file whose stored dates are out of date. */
  basis?: 'file' | 'recalculated'
}

/**
 * Whether the scenario tools can run on this schedule, and when not, the reason the
 * backend would give. The page asks before offering the tools, so a Microsoft Project
 * file says why instead of failing after a wait.
 */
export function scenarioSupport(data: Schedule, onRecalculated = false): { ok: boolean; reason: string | null } {
  const fmt = data.project.source_format
  if (fmt === 'mspdi' || fmt === 'mpp') {
    return {
      ok: false,
      reason: 'The what-if sandbox and the risk simulation run on Primavera P6 files (.xer or P6 XML). ' +
        "Microsoft Project's rules are reproduced from the XML itself, not from the structure the app keeps, " +
        'so rebuilding the file here would describe a different programme.',
    }
  }
  const recalc = data.project.recalculation
  if (!recalc) return { ok: false, reason: 'This schedule was loaded before the recalculation engine; reload the file to use the scenario tools.' }
  if (!recalc.supported) return { ok: false, reason: `The schedule cannot be rescheduled: ${recalc.reason || 'the engine refused it'}` }
  // Recalculate mode: the scenario starts from XERlock's recalculation, not from dates the file got wrong.
  if (recalc.differing && !onRecalculated) {
    return {
      ok: false,
      reason: `The recalculation differs from the file on ${recalc.differing} ` +
        `${recalc.differing === 1 ? 'activity' : 'activities'}, so a scenario would describe a different programme. ` +
        'Recalculate the file (the notice above) to run a what-if or a risk simulation from XERlock\'s recalculation instead.',
    }
  }
  return { ok: true, reason: null }
}

/**
 * The sample size the view starts on. The engine reschedules the whole network once per
 * iteration, so the cost is activities x iterations; these defaults keep a browser run
 * under about half a minute. The user can raise them.
 */
export function defaultIterations(activities: number): number {
  if (activities <= 400) return 200
  if (activities <= 1000) return 100
  return 50
}

/** A rough browser estimate, for the warning next to the Run button. */
export function estimateSeconds(activities: number, iterations: number): number {
  return Math.round(activities * iterations * 0.00015)
}

/** The schedule as the worker's Python needs it: no WBS tree, raw tables or header. The
 *  round trip also strips Vue's reactive proxies, which a Worker cannot structured-clone. */
export function slim(data: Schedule) {
  return JSON.parse(JSON.stringify({ project: data.project, activities: data.activities, calendars: data.calendars })) as {
    project: unknown; activities: unknown[]; calendars: unknown[]
  }
}

export function activityByCode(data: Schedule, code: string): Activity | null {
  const c = code.trim().toLowerCase()
  if (!c) return null
  return data.activities.find(a => a.task_code.toLowerCase() === c) || null
}

export async function runQsra(data: Schedule, options: QsraOptions, onStage?: (s: string) => void): Promise<QsraResult> {
  const { runScenarioLocally } = await import('./localParser')
  const payload = JSON.parse(JSON.stringify(options)) as Record<string, unknown>
  const r = await runScenarioLocally('qsra', slim(data), payload, onStage)
  return r as QsraResult
}

export async function runWhatIf(data: Schedule, operations: WhatIfOp[], onStage?: (s: string) => void, basis: 'file' | 'recalculated' = 'file'): Promise<WhatIfResult> {
  const { runScenarioLocally } = await import('./localParser')
  const payload = { operations: JSON.parse(JSON.stringify(operations)), basis } as Record<string, unknown>
  const r = await runScenarioLocally('whatif', slim(data), payload, onStage)
  return r as WhatIfResult
}

/** backend/activitystats.py's answer: per-activity simulation statistics and critical path drag, each with its basis. */
export interface ActivityStatsResult {
  schema: 'xerlock.activitystats/1'
  basis: 'file' | 'recalculated'
  iterations: number
  seed: number
  factors: { low: number; mode: number; high: number }
  /** What the simulation statistics assume; shown with them. */
  simulation_basis: string
  /** What the drag numbers are (theoretical, no resources, not a realisable saving); shown with them, null when no drag was computed. */
  drag_basis: string | null
  drag_screen: string
  activities: {
    task_id: number; task_code: string | null; task_name: string | null
    criticality: number; sensitivity: number | null
    finish_p10: string; finish_p90: string
    drag_days: number | null
    /** The remaining duration (hours) the drag test removed; null when drag was not computed for this row. */
    drag_from_hrs: number | null
  }[]
  elapsed_ms: number
}

export async function runActivityStats(data: Schedule, options: Record<string, unknown>, onStage?: (s: string) => void): Promise<ActivityStatsResult> {
  const { runScenarioLocally } = await import('./localParser')
  const r = await runScenarioLocally('activitystats', slim(data), JSON.parse(JSON.stringify(options)) as Record<string, unknown>, onStage)
  return r as ActivityStatsResult
}

/** backend/redundantlogic.py's answer: finish-to-start links another chain already forces. */
export interface RedundantLogicResult {
  schema: 'xerlock.redundantlogic/1'
  links_checked: number
  links: { pred: LogicActivity; succ: LogicActivity; type: string; via: LogicActivity[] }[]
  /** What "redundant" means here; shown with the list. */
  basis: string
}
interface LogicActivity { task_id: number; task_code: string | null; task_name: string | null }

export async function runRedundantLogic(data: Schedule, onStage?: (s: string) => void): Promise<RedundantLogicResult> {
  const { runScenarioLocally } = await import('./localParser')
  return await runScenarioLocally('redundantlogic', slim(data), {}, onStage) as RedundantLogicResult
}

/** backend/halfstepanalysis.py's answer: the finish movement between two files split into progress and replanning. */
export interface HalfStepResult {
  schema: 'xerlock.halfstep/1'
  earlier_finish: string; intermediate_finish: string; later_finish: string
  progress_days: number; replanning_days: number; total_days: number
  /** Activities whose stored dates differ from the engine's recalculation, per file: nonzero means the figures are the engine's. */
  stale: { earlier: number; later: number }
  /** The method and its order of steps; shown with the figures. */
  basis: string
}

export async function runHalfStep(later: Schedule, earlier: Schedule, onStage?: (s: string) => void): Promise<HalfStepResult> {
  const { runScenarioLocally } = await import('./localParser')
  return await runScenarioLocally('halfstep', slim(later), { earlier: slim(earlier) } as unknown as Record<string, unknown>, onStage) as HalfStepResult
}

/** backend/halfstepseq.py's answer: the half-step split of each consecutive pair of updates, and their sum. */
export interface HalfStepSequenceResult {
  schema: 'xerlock.halfstepseq/1'
  steps: {
    earlier_data_date: string | null; later_data_date: string | null
    earlier_finish: string; intermediate_finish: string; later_finish: string
    progress_days: number; replanning_days: number; total_days: number
    /** Activities whose stored dates differ from the engine's recalculation, per file of the step. */
    stale: { earlier: number; later: number }
  }[]
  /** The steps added up; not the split of the first file against the last (see `basis`). */
  totals: { progress_days: number; replanning_days: number; total_days: number }
  /** The method, the order of its steps and what the totals are; shown with the figures. */
  basis: string
}

/** `earlier` are the updates before `latest`, oldest first; the caller orders them. */
export async function runHalfStepSequence(latest: Schedule, earlier: Schedule[], onStage?: (s: string) => void): Promise<HalfStepSequenceResult> {
  const { runScenarioLocally } = await import('./localParser')
  return await runScenarioLocally('halfstepseq', slim(latest), { updates: earlier.map(slim) } as unknown as Record<string, unknown>, onStage) as HalfStepSequenceResult
}
