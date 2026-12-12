// The lists Compare shows: what changed between an earlier submission and the current one, over
// activities matched by code. Pure, so each list and its ordering is testable on its own; the
// view only draws them. (The forensic rules, such as moved actuals and constraint edits, are in
// compareChecks.ts.)

import type { Activity } from '../types/schedule'
import { REL_TYPE_LABELS, displayEnd, displayStart } from './p6'
import { formatLag } from './format'
import { finishSlipDays, type MatchedPair } from './compareChecks'

const DAY_MS = 86400000

/** Milliseconds from `b` to `a`. */
export const msBetween = (a: string | number | Date, b: string | number | Date): number => new Date(a).getTime() - new Date(b).getTime()

export type Delta = MatchedPair & { deltaDays: number }

export interface MilestoneMove extends MatchedPair {
  curDate: string | null
  baseDate: string | null
  delta: number
  /** Position on the shared axis, 0-100 (percent), for the earlier and the current date. */
  baseX: number
  curX: number
}

export interface Matching {
  matched: MatchedPair[]
  /** In the current file only. */
  added: Activity[]
  /** In the earlier file only. */
  removed: Activity[]
}

/** The activities of the two files paired by activity code, and those that have no partner. */
export function matchByCode(current: Activity[], baseline: Activity[]): Matching {
  const cur = new Map(current.map(a => [a.task_code, a]))
  const base = new Map(baseline.map(a => [a.task_code, a]))
  const matched: MatchedPair[] = []
  for (const [code, c] of cur) {
    const b = base.get(code)
    if (b) matched.push({ code, cur: c, base: b })
  }
  return {
    matched,
    added: current.filter(a => !base.has(a.task_code)),
    removed: baseline.filter(a => !cur.has(a.task_code)),
  }
}

/** Activities whose finish moved, the biggest slip first. */
export function dateChanges(matched: MatchedPair[]): Delta[] {
  return matched
    .map(d => ({ ...d, deltaDays: finishSlipDays(d.cur, d.base) }))
    .filter((d): d is Delta => d.deltaDays !== null && d.deltaDays !== 0)
    .sort((a, b) => b.deltaDays - a.deltaDays)
}

/** Activities whose original duration was edited, the biggest change first. A quiet duration edit
 *  between submissions is exactly what a diff must surface. Measured in working days of the
 *  activity's own calendar, to a tenth. */
export function durationChanges(matched: MatchedPair[]): Delta[] {
  return matched
    .filter(d => d.cur.duration_hrs !== d.base.duration_hrs)
    .map(d => ({ ...d, deltaDays: Math.round(((d.cur.duration_hrs - d.base.duration_hrs) / (d.cur.calendar_hrs_per_day || 8)) * 10) / 10 }))
    .sort((a, b) => Math.abs(b.deltaDays) - Math.abs(a.deltaDays))
}

/** Activities that lost a working day or more of total float (smaller moves are rounding in the
 *  export, not erosion anyone would act on), the biggest loss first. `delta` is negative. */
export function floatErosion(matched: MatchedPair[]): (MatchedPair & { delta: number })[] {
  return matched
    .filter(d => d.cur.total_float_hrs != null && d.base.total_float_hrs != null
      && d.base.total_float_hrs - d.cur.total_float_hrs >= (d.cur.calendar_hrs_per_day || 8))
    .map(d => ({ ...d, delta: Math.round((d.cur.total_float_hrs! - d.base.total_float_hrs!) * 10) / 10 }))
    .sort((a, b) => a.delta - b.delta)
}

export const criticalEntered = (matched: MatchedPair[]): MatchedPair[] => matched.filter(d => !d.base.is_critical && d.cur.is_critical)
export const criticalLeft = (matched: MatchedPair[]): MatchedPair[] => matched.filter(d => d.base.is_critical && !d.cur.is_critical)

export type LogicChange = MatchedPair & { added: string[]; removed: string[] }

/** The predecessor links an activity gained and lost, each as "CODE (FS +2d)". A link is compared
 *  by predecessor code, type and lag, so a changed lag shows as one removed and one added. */
export function logicChanges(matched: MatchedPair[], current: Activity[], baseline: Activity[]): LogicChange[] {
  const linkSet = (activity: Activity, byId: Map<number, Activity>) => {
    const set = new Set<string>()
    for (const p of activity.predecessors) {
      const pred = byId.get(p.task_id)
      const code = pred ? pred.task_code : '?' + p.task_id
      set.add(`${code} (${REL_TYPE_LABELS[p.type] || p.type}${p.lag_hrs ? ' ' + formatLag(p.lag_hrs) : ''})`)
    }
    return set
  }
  const curById = new Map(current.map(a => [a.task_id, a]))
  const baseById = new Map(baseline.map(a => [a.task_id, a]))
  const out: LogicChange[] = []
  for (const d of matched) {
    const curLinks = linkSet(d.cur, curById)
    const baseLinks = linkSet(d.base, baseById)
    const added = [...curLinks].filter(l => !baseLinks.has(l))
    const removed = [...baseLinks].filter(l => !curLinks.has(l))
    if (added.length || removed.length) out.push({ ...d, added, removed })
  }
  return out
}

export function linkTotals(changes: LogicChange[]): { added: number; removed: number } {
  let added = 0, removed = 0
  for (const d of changes) { added += d.added.length; removed += d.removed.length }
  return { added, removed }
}

const isMilestone = (a: Activity) => (a.task_type || '').includes('Mile')
const milestoneDate = (a: Activity) => displayEnd(a) || displayStart(a)

/** The shared axis the milestone chart is drawn on: every milestone date of both files, with 4%
 *  padding each side so a dot at either end is not clipped. */
export function milestoneDomain(matched: MatchedPair[]): { min: string | null; max: string | null } {
  const dates: Date[] = []
  for (const d of matched) {
    if (!isMilestone(d.cur)) continue
    const c = milestoneDate(d.cur)
    const b = milestoneDate(d.base)
    if (c) dates.push(new Date(c))
    if (b) dates.push(new Date(b))
  }
  if (!dates.length) return { min: null, max: null }
  const min = new Date(Math.min(...dates.map(Number)))
  const max = new Date(Math.max(...dates.map(Number)))
  const pad = Math.max(DAY_MS, msBetween(max, min) * 0.04)
  return { min: new Date(+min - pad).toISOString(), max: new Date(+max + pad).toISOString() }
}

/** Matched milestones that have a date in both files, in current-date order, each placed on the axis. */
export function milestoneMoves(matched: MatchedPair[]): MilestoneMove[] {
  const rows = matched
    .filter(d => isMilestone(d.cur))
    .map(d => {
      const curDate = milestoneDate(d.cur)
      const baseDate = milestoneDate(d.base)
      return { ...d, curDate, baseDate, delta: curDate && baseDate ? Math.round(msBetween(curDate, baseDate) / DAY_MS) : 0 }
    })
    .filter(m => m.curDate && m.baseDate)
    .sort((a, b) => msBetween(a.curDate!, b.curDate!))
  const dom = milestoneDomain(matched)
  const span = Math.max(1, msBetween(dom.max ?? 0, dom.min ?? 0))
  return rows.map(m => ({
    ...m,
    baseX: (100 * msBetween(m.baseDate!, dom.min ?? 0)) / span,
    curX: (100 * msBetween(m.curDate!, dom.min ?? 0)) / span,
  }))
}

/** The biggest movers, by size of the move in either direction, and the scale to draw them to. */
export function biggestMovers(changes: Delta[], limit = 30): { rows: Delta[]; max: number } {
  const rows = [...changes].sort((a, b) => Math.abs(b.deltaDays) - Math.abs(a.deltaDays)).slice(0, limit)
  return { rows, max: Math.max(1, ...rows.map(d => Math.abs(d.deltaDays))) }
}
