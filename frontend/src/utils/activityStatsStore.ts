import { markRaw, reactive, toRaw } from 'vue'
import type { Schedule } from '../types/schedule'
import type { ActivityStatsResult } from './scenario'

/** The latest per-activity statistics, kept so the activity table can show them as columns. They belong to the one
 *  loaded schedule they were computed on, by identity: another file, an updated export of the same project (the same
 *  ids with other durations, logic or progress), or the other side of Recalculate mode is a different schedule object,
 *  and its rows would not match the numbers beside them. */
const state = reactive({ result: null as ActivityStatsResult | null, schedule: null as Schedule | null })

export function setActivityStats(data: Schedule, result: ActivityStatsResult): void {
  state.result = result
  state.schedule = markRaw(toRaw(data))
}

/** The stored result when it was computed on exactly this schedule, else null. */
export function activityStatsFor(data: Schedule): ActivityStatsResult | null {
  return state.result && state.schedule !== null && toRaw(state.schedule) === toRaw(data) ? state.result : null
}
