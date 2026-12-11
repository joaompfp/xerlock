import { describe, it, expect } from 'vitest'
import fixture from './fixtures/sample-schedule.json'
import { activityByCode, defaultIterations, estimateSeconds, scenarioSupport } from './scenario'
import type { Schedule, ScheduleCore } from '../types/schedule'

const sample = fixture as unknown as ScheduleCore
const asSchedule = (over: Partial<Schedule['project']>): Schedule => ({
  ...(fixture as unknown as Schedule),
  project: { ...(fixture as unknown as Schedule).project, ...over },
})

describe('scenario support', () => {
  it('allows the sample: a P6 file the engine reproduces', () => {
    expect(scenarioSupport(asSchedule({})).ok).toBe(true)
  })

  it('refuses a Microsoft Project file and says why', () => {
    const r = scenarioSupport(asSchedule({ source_format: 'mspdi' }))
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('Primavera P6')
  })

  it('refuses a file the recalculation could not run on', () => {
    const r = scenarioSupport(asSchedule({ recalculation: { supported: false, reason: 'resource-dependent activities', compared: 0, excluded: { complete: 0, wbs_summary: 0 }, differing: 0, by_field: {}, differences: [], truncated: false, options: { lag_calendar: '', delay_days: 600 } } }))
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('resource-dependent')
  })

  it('refuses a file whose recalculation differs', () => {
    const r = scenarioSupport(asSchedule({ recalculation: { supported: true, reason: null, compared: 20, excluded: { complete: 0, wbs_summary: 0 }, differing: 3, by_field: {}, differences: [], truncated: false, options: { lag_calendar: '', delay_days: 600 } } }))
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('3')
  })
})

describe('scenario settings', () => {
  it('scales the default sample size down as the programme grows', () => {
    expect(defaultIterations(24)).toBe(200)
    expect(defaultIterations(400)).toBe(200)
    expect(defaultIterations(1000)).toBe(100)
    expect(defaultIterations(5000)).toBe(50)
  })

  it('estimates a cost that grows with both size and iterations', () => {
    expect(estimateSeconds(1000, 200)).toBeGreaterThan(estimateSeconds(1000, 100))
    expect(estimateSeconds(2000, 100)).toBeGreaterThan(estimateSeconds(1000, 100))
  })
})

describe('activity lookup', () => {
  it('finds an activity by code, case-insensitively', () => {
    expect(activityByCode(sample as Schedule, 'mep-020')?.task_code).toBe('MEP-020')
    expect(activityByCode(sample as Schedule, '  MEP-020 ')?.task_code).toBe('MEP-020')
    expect(activityByCode(sample as Schedule, 'nope')).toBeNull()
    expect(activityByCode(sample as Schedule, '')).toBeNull()
  })
})
