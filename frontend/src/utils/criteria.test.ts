import { describe, it, expect } from 'vitest'
import { CHECK_DEFS, defaultConfig, type HealthConfig } from './healthChecks'
import {
  CRITERIA_SCHEMA, buildProfileFile, emptyProfile, normaliseCriteria, parseProfileFile, profileSummary, severityWeight,
  type CriteriaFile, type CriterionEntry,
} from './criteria'

const cfgWithChanges = (): HealthConfig => {
  const cfg = defaultConfig()
  cfg.openends.target = 10
  cfg.openends.weight = 3
  cfg.highfloat.param = 30
  cfg.lags.enabled = false
  return cfg
}

describe('criteria profiles', () => {
  it('round-trips targets, weights, the threshold and the metadata', () => {
    const cfg = cfgWithChanges()
    const criteria = normaliseCriteria({
      highfloat: { clause: 'NEC4 31.2', severity: 'major', evidence: 'Float histogram' },
      openends: { severity: 'critical' },
    })
    const profile = { name: 'DC package', client: 'DLR', contract: 'Schedule requirements', revision: '3', note: '' }

    const file = buildProfileFile(cfg, profile, criteria)
    expect(file.schema).toBe(CRITERIA_SCHEMA)
    const parsed = parseProfileFile(JSON.stringify(file))

    expect(parsed.cfg.openends.target).toBe(10)
    expect(parsed.cfg.openends.weight).toBe(3)
    expect(parsed.cfg.highfloat.param).toBe(30)
    expect(parsed.cfg.lags.enabled).toBe(false)
    expect(parsed.criteria.highfloat).toEqual({ clause: 'NEC4 31.2', severity: 'major', evidence: 'Float histogram' })
    expect(parsed.criteria.openends.severity).toBe('critical')
    expect(parsed.profile).toEqual(profile)
    expect(parsed.unknown).toEqual([])
  })

  it('fills every check, so the configuration table can bind to any row', () => {
    const criteria = normaliseCriteria({ negfloat: { clause: 'A1' } })
    for (const d of CHECK_DEFS) expect(criteria[d.key]).toBeTypeOf('object')
    expect(criteria.openends).toEqual({})
  })

  it('refuses a file from another schema and changes nothing', () => {
    const wrong = JSON.stringify({ schema: 'other.tool/1', checks: {} })
    expect(() => parseProfileFile(wrong)).toThrow(/not a XERlock criteria profile/)
    expect(() => parseProfileFile('not json at all')).toThrow(/valid JSON/)
  })

  it('reports checks this build does not have and skips them', () => {
    const file = {
      schema: CRITERIA_SCHEMA,
      meta: { name: 'future' },
      checks: { openends: { target: 4 }, quantum_entanglement: { target: 1 } },
    }
    const parsed = parseProfileFile(JSON.stringify(file))
    expect(parsed.unknown).toEqual(['quantum_entanglement'])
    expect(parsed.cfg.openends.target).toBe(4)
  })

  it('rejects a non-numeric target', () => {
    const file: Partial<CriteriaFile> = { schema: CRITERIA_SCHEMA, meta: { name: 'x' }, checks: { openends: { enabled: true, target: 'lots' as unknown as number, weight: 1 } } }
    expect(() => parseProfileFile(JSON.stringify(file))).toThrow(/not a number/)
  })

  it('maps severity to the weight it implies', () => {
    expect(severityWeight('critical')).toBe(3)
    expect(severityWeight('major')).toBe(2)
    expect(severityWeight('minor')).toBe(1)
    expect(severityWeight('')).toBeNull()
    expect(severityWeight(undefined)).toBeNull()
  })

  it('summarises the profile for a report header', () => {
    expect(profileSummary({ name: 'DC', client: 'DLR', contract: 'Req 4', revision: '2' })).toBe('DLR · Req 4 · rev 2')
    expect(profileSummary({ name: 'DC' })).toBe('DC')
    expect(profileSummary(emptyProfile())).toBe('')
  })

  it('keeps a profile with missing fields valid, filling defaults', () => {
    const parsed = parseProfileFile(JSON.stringify({ schema: CRITERIA_SCHEMA, checks: { cpt: { enabled: false } } }))
    expect(parsed.cfg.cpt.enabled).toBe(false)
    expect(parsed.cfg.cpt.target).toBe(defaultConfig().cpt.target)
    expect(parsed.profile.name).toBe('')
  })

  it('accepts a hand-written entry without metadata', () => {
    const criteria: Record<string, CriterionEntry> = {}
    expect(criteria).toEqual({})
    expect(() => parseProfileFile(JSON.stringify({ schema: CRITERIA_SCHEMA, meta: {}, checks: {} }))).not.toThrow()
  })
})
