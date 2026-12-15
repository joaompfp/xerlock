// The what-if fragnet as the page edits it: a few proposed activities and the relationships
// that tie them in. The draft is what the form holds; `fragnetProblem` says what is wrong with
// it before a run, and `fragnetOperation` turns it into the operation backend/fragnet.py
// validates again (the backend is the authority; this only saves a round trip).

import type { Schedule } from '../types/schedule'
import type { FragnetLinkOp, WhatIfOp } from './scenario'
import { activityByCode } from './scenario'

export interface FragnetActivityDraft { code: string; name: string; days: number | null }
export interface FragnetLinkDraft { pred: string; succ: string; type: string; lag: number | null }
export interface FragnetDraft { activities: FragnetActivityDraft[]; links: FragnetLinkDraft[] }

export function emptyFragnet(): FragnetDraft {
  return {
    activities: [{ code: '', name: '', days: null }],
    links: [{ pred: '', succ: '', type: 'PR_FS', lag: 0 }],
  }
}

const blank = (v: string) => !v.trim()

/** True while the draft holds nothing: an empty fragnet is not yet a change. */
export function isEmptyFragnet(f: FragnetDraft): boolean {
  return f.activities.every(a => blank(a.code) && blank(a.name) && a.days == null)
    && f.links.every(l => blank(l.pred) && blank(l.succ))
}

function ownCodes(f: FragnetDraft): Set<string> {
  return new Set(f.activities.map(a => a.code.trim().toLowerCase()).filter(Boolean))
}

/** What is wrong with the draft, or null. Mirrors the checks that need no engine. */
export function fragnetProblem(f: FragnetDraft, data: Schedule): string | null {
  if (isEmptyFragnet(f)) return null
  const own = new Set<string>()
  for (const [i, a] of f.activities.entries()) {
    const code = a.code.trim()
    const at = `Activity ${i + 1}`
    if (!code) return `${at}: give it an ID.`
    if (/^\d+$/.test(code)) return `${at}: an ID of digits only names an activity of the file; add a letter.`
    if (activityByCode(data, code)) return `${at}: ${code} is already an activity of this file.`
    if (own.has(code.toLowerCase())) return `${at}: ${code} is used twice in this fragnet.`
    own.add(code.toLowerCase())
    // A cleared number input holds '', not null (v-model.number): it is a missing duration, not a zero.
    if (typeof a.days !== 'number' || Number.isNaN(a.days)) return `${at}: enter its duration in working days.`
    if (a.days < 0) return `${at}: a duration cannot be negative.`
  }
  if (!f.activities.length) return 'Add at least one activity.'
  let tied = 0
  for (const [i, l] of f.links.entries()) {
    const at = `Relationship ${i + 1}`
    const ends = [l.pred, l.succ].map(v => {
      const code = v.trim()
      if (!code) return null
      if (own.has(code.toLowerCase())) return 'own'
      return activityByCode(data, code) ? 'file' : null
    })
    if (!ends[0]) return `${at}: pick a predecessor from this fragnet or the file.`
    if (!ends[1]) return `${at}: pick a successor from this fragnet or the file.`
    if (l.pred.trim().toLowerCase() === l.succ.trim().toLowerCase()) return `${at}: an activity cannot be linked to itself.`
    if (ends[0] === 'file' && ends[1] === 'file') return `${at}: both ends are in the file; add that as its own change.`
    tied++
  }
  if (!tied) return 'Add a relationship that ties the fragnet to an activity of the file.'
  return null
}

/** The operation for a valid draft; blank relationships are skipped, as blank rows are. */
export function fragnetOperation(f: FragnetDraft, data: Schedule): WhatIfOp {
  const own = ownCodes(f)
  const end = (v: string): number | string => {
    const code = v.trim()
    // The draft's own code, as typed (the backend matches it exactly), else the file's activity number.
    const mine = f.activities.find(a => a.code.trim().toLowerCase() === code.toLowerCase())
    return own.has(code.toLowerCase()) && mine ? mine.code.trim() : activityByCode(data, code)!.task_id
  }
  const links: FragnetLinkOp[] = f.links
    .filter(l => !blank(l.pred) || !blank(l.succ))
    .map(l => ({ pred: end(l.pred), succ: end(l.succ), type: l.type, lag_days: Number(l.lag || 0) }))
  return {
    op: 'add_fragnet',
    activities: f.activities.map(a => ({ ref: a.code.trim(), name: a.name.trim() || undefined, days: Number(a.days) })),
    links,
  }
}
