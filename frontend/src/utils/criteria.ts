// Contract criteria profiles: the reviewer's targets and weights already lived in this
// browser, unnamed and unexported. A profile adds what makes a failing check an argument
// rather than an opinion — the clause it comes from, how serious a breach is, and the
// evidence a submission should contain — and makes the whole set a file a team can share,
// version and attach to a review.
//
// The file is plain JSON with a versioned schema. Import validates before it applies:
// a profile from another tool, or one naming checks this build does not have, must not
// half-apply. Unknown checks are reported and skipped; known ones take their saved
// target, weight, threshold and metadata.

import { CHECK_DEFS, defaultConfig, type CheckConfig, type CheckKey, type HealthConfig } from './healthChecks'

export const CRITERIA_SCHEMA = 'xerlock.criteria/1'

/** How serious a breach is. The profile's severity sets the check's weight when chosen:
 *  a contractual "critical" outweighs a housekeeping one, and that is the only place the
 *  two notions meet (the score itself stays a weighted share of passing checks). */
export type CriterionSeverity = 'critical' | 'major' | 'minor'

export const SEVERITY_WEIGHTS: Record<CriterionSeverity, number> = { critical: 3, major: 2, minor: 1 }
export const SEVERITY_OPTIONS: { value: CriterionSeverity | ''; label: string }[] = [
  { value: '', label: '—' },
  { value: 'critical', label: 'Critical' },
  { value: 'major', label: 'Major' },
  { value: 'minor', label: 'Minor' },
]

export interface CriterionEntry {
  clause?: string
  severity?: CriterionSeverity
  evidence?: string
}

export interface CriteriaProfileMeta {
  name: string
  client?: string
  contract?: string
  revision?: string
  note?: string
}

export interface CriteriaFileCheck extends CheckConfig {
  clause?: string
  severity?: CriterionSeverity
  evidence?: string
}

export interface CriteriaFile {
  schema: string
  meta: CriteriaProfileMeta
  checks: Partial<Record<CheckKey, CriteriaFileCheck>>
}

export function emptyProfile(): CriteriaProfileMeta {
  return { name: '', client: '', contract: '', revision: '', note: '' }
}

/** A full record, one entry per check, so the configuration table can bind to every
 *  row without guards. */
export function normaliseCriteria(partial: Partial<Record<CheckKey, CriterionEntry>> | undefined): Record<CheckKey, CriterionEntry> {
  const out = {} as Record<CheckKey, CriterionEntry>
  for (const d of CHECK_DEFS) out[d.key] = { ...(partial?.[d.key] ?? {}) }
  return out
}

export function severityWeight(severity: CriterionSeverity | '' | undefined): number | null {
  return severity ? SEVERITY_WEIGHTS[severity] : null
}

/** The profile as a file: every check's settings and metadata, versioned. */
export function buildProfileFile(cfg: HealthConfig, profile: CriteriaProfileMeta, criteria: Record<CheckKey, CriterionEntry>): CriteriaFile {
  const checks: Partial<Record<CheckKey, CriteriaFileCheck>> = {}
  for (const d of CHECK_DEFS) {
    const c = cfg[d.key]
    const meta = criteria[d.key] ?? {}
    checks[d.key] = {
      enabled: c.enabled,
      target: c.target,
      weight: c.weight,
      ...(c.param !== undefined ? { param: c.param } : {}),
      ...(meta.clause ? { clause: meta.clause } : {}),
      ...(meta.severity ? { severity: meta.severity } : {}),
      ...(meta.evidence ? { evidence: meta.evidence } : {}),
    }
  }
  return {
    schema: CRITERIA_SCHEMA,
    meta: {
      name: profile.name || 'Untitled profile',
      ...(profile.client ? { client: profile.client } : {}),
      ...(profile.contract ? { contract: profile.contract } : {}),
      ...(profile.revision ? { revision: profile.revision } : {}),
      ...(profile.note ? { note: profile.note } : {}),
    },
    checks,
  }
}

function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.trim() ? v.trim() : undefined
}

function num(v: unknown, field: string): number | undefined {
  if (v === undefined || v === null || v === '') return undefined
  const n = Number(v)
  if (!Number.isFinite(n)) throw new Error(`'${field}' is not a number`)
  return n
}

export interface ParsedProfile {
  profile: CriteriaProfileMeta
  cfg: HealthConfig
  criteria: Record<CheckKey, CriterionEntry>
  /** Check keys the file names that this build does not have. */
  unknown: string[]
}

/**
 * Validate a profile file and merge it over the defaults. Throws with a message meant for
 * the person importing; a bad file changes nothing.
 */
export function parseProfileFile(text: string): ParsedProfile {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new Error('this is not valid JSON')
  }
  if (!raw || typeof raw !== 'object') throw new Error('the file does not contain a profile')
  const file = raw as Partial<CriteriaFile>
  if (file.schema !== CRITERIA_SCHEMA) {
    throw new Error(`not a XERlock criteria profile (expected schema '${CRITERIA_SCHEMA}', found '${String(file.schema ?? 'none')}')`)
  }
  if (typeof file.checks !== 'object' || file.checks === null) throw new Error('the profile has no checks')

  const cfg = defaultConfig()
  const criteria = normaliseCriteria(undefined)
  const known = new Set<string>(CHECK_DEFS.map(d => d.key))
  const unknown = Object.keys(file.checks).filter(k => !known.has(k))
  for (const key of Object.keys(file.checks) as CheckKey[]) {
    if (!known.has(key)) continue
    const saved = file.checks[key]
    if (!saved || typeof saved !== 'object') continue
    if (typeof saved.enabled === 'boolean') cfg[key].enabled = saved.enabled
    const target = num(saved.target, `${key}.target`)
    if (target !== undefined) cfg[key].target = target
    const weight = num(saved.weight, `${key}.weight`)
    if (weight !== undefined) cfg[key].weight = Math.max(0, weight)
    const param = num(saved.param, `${key}.param`)
    if (param !== undefined && cfg[key].param !== undefined) cfg[key].param = Math.max(0, param)
    const severity = str(saved.severity)
    if (severity && severity in SEVERITY_WEIGHTS) criteria[key].severity = severity as CriterionSeverity
    const clause = str(saved.clause)
    if (clause) criteria[key].clause = clause
    const evidence = str(saved.evidence)
    if (evidence) criteria[key].evidence = evidence
  }

  const m = (file.meta ?? {}) as Partial<CriteriaProfileMeta>
  const profile: CriteriaProfileMeta = {
    name: str(m.name) ?? '',
    client: str(m.client) ?? '',
    contract: str(m.contract) ?? '',
    revision: str(m.revision) ?? '',
    note: str(m.note) ?? '',
  }
  return { profile, cfg, criteria, unknown }
}

/** "Client · Contract · rev 2", or the profile's name alone. */
export function profileSummary(p: CriteriaProfileMeta): string {
  const parts = [p.client, p.contract, p.revision ? `rev ${p.revision}` : ''].filter(Boolean)
  return parts.length ? parts.join(' · ') : (p.name || '')
}
