import { describe, it, expect } from 'vitest'
import fixture from './fixtures/sample-schedule.json'
import { defaultConfig, runChecks, weightedScore, type HealthState } from './healthChecks'
import { normaliseCriteria } from './criteria'
import { buildReviewDocument, REVIEW_SCHEMA } from './reviewDocument'
import type { Annotations } from './annotations'
import type { ScheduleCore } from '../types/schedule'

// The frontend fixture is the backend's parse of examples/sample-schedule.xer; the review
// document reads only the project summary and the activities, so the fixture is enough.
const sample: ScheduleCore = fixture

const state = (): HealthState => ({
  cfg: defaultConfig(),
  profile: { name: 'DC package', client: 'DLR', contract: 'Schedule requirements', revision: '2', note: '' },
  criteria: normaliseCriteria({ highfloat: { clause: 'NEC4 31.2', severity: 'major', evidence: 'Float histogram' } }),
})

const raised = { file: 'sample-schedule.xer', dataDate: '2026-03-02 08:00' }
const notes: Annotations = {
  3: { severity: 'risk', note: 'Long lag hides the real driver', status: 'open', updatedAt: 1765000000000, raisedIn: raised },
  5: { severity: 'logic', note: 'Fixed', status: 'closed', updatedAt: 1765000001000, raisedIn: raised, closedIn: raised },
}

describe('the review document', () => {
  const doc = buildReviewDocument(sample, state(), notes)

  it('carries the versioned schema and the build that made it', () => {
    expect(doc.schema).toBe(REVIEW_SCHEMA)
    expect(doc.tool.name).toBe('XERlock')
    expect(doc.tool.version).toBeTruthy()
    expect(doc.tool.license).toBe('AGPL-3.0-or-later')
  })

  it('reports the same score the Health Check computes', () => {
    const checks = runChecks(sample, state().cfg)
    expect(doc.assessment.score).toBe(weightedScore(checks.results, state().cfg))
    expect(doc.assessment.checks.length).toBe(Object.values(checks.results).filter(r => r.included).length)
    expect(doc.assessment.checks_passed).toBe(doc.assessment.checks.filter(c => c.pass).length)
  })

  it('carries the clause and severity beside the failing check', () => {
    const hf = doc.assessment.checks.find(c => c.key === 'highfloat')
    expect(hf?.clause).toBe('NEC4 31.2')
    expect(hf?.severity).toBe('major')
    expect(hf?.target).toBe(5)
    expect(hf?.param).toBe(44)
  })

  it('names the file\'s not-checkable items rather than dropping them', () => {
    expect(doc.assessment.not_checkable.length).toBeGreaterThan(0)
    for (const n of doc.assessment.not_checkable) expect(n.reason).toBeTruthy()
  })

  it('counts the notes and orders open ones first', () => {
    expect(doc.notes.annotated_activities).toBe(2)
    expect(doc.notes.open).toBe(1)
    expect(doc.notes.closed).toBe(1)
    expect(doc.notes.items[0].status).toBe('open')
    expect(doc.notes.items[0].updated_at).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })

  it('lists the project figures the report quotes', () => {
    expect(doc.project.activities).toBe(24)
    expect(doc.project.data_date).toBe('2026-03-02 08:00')
    expect(doc.project.longest_path_activities).toBeGreaterThan(0)
  })

  it('is deterministic except for the generation time', () => {
    const again = buildReviewDocument(sample, state(), notes)
    expect({ ...again, generated_at: '' }).toEqual({ ...doc, generated_at: '' })
  })

  it('does not invent a profile when none was set', () => {
    const bare = buildReviewDocument(sample, { cfg: defaultConfig(), profile: { name: '' }, criteria: normaliseCriteria({}) }, {})
    expect(bare.assessment.profile.summary).toBe('')
    expect(bare.notes.annotated_activities).toBe(0)
  })
})
