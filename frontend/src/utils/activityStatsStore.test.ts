import { describe, expect, it } from 'vitest'
import type { Schedule } from '../types/schedule'
import type { ActivityStatsResult } from './scenario'
import { activityStatsFor, setActivityStats } from './activityStatsStore'

const sched = (id: string, ids: number[], recalculated = false) => ({
  project: { proj_id: id, ...(recalculated ? { recalculated_by: {} } : {}) },
  activities: ids.map(task_id => ({ task_id })),
}) as unknown as Schedule
const result = { schema: 'xerlock.activitystats/1', activities: [] } as unknown as ActivityStatsResult

describe('the stored per-activity statistics', () => {
  it('are returned for the schedule they were computed on', () => {
    const d = sched('P1', [1, 2, 3])
    setActivityStats(d, result)
    expect(activityStatsFor(d)?.schema).toBe('xerlock.activitystats/1')
  })
  it('are not shown for another file, nor for an updated export of the same project with the same ids', () => {
    setActivityStats(sched('P1', [1, 2, 3]), result)
    expect(activityStatsFor(sched('P2', [1, 2, 3]))).toBeNull()
    expect(activityStatsFor(sched('P1', [1, 2, 3]))).toBeNull()      // same project, same ids, a different load
  })
  it('are not shown on the other basis: the file\'s dates and the recalculation\'s are different schedule objects', () => {
    const stored = sched('P1', [1, 2, 3])
    setActivityStats(stored, result)
    expect(activityStatsFor(sched('P1', [1, 2, 3], true))).toBeNull()
  })
})
