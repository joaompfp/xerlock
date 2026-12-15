import { reactive } from 'vue'
import type { Schedule } from '../types/schedule'
import type { ActivityStatsResult } from './scenario'

/** The latest per-activity statistics, kept so the activity table can show them as columns. They belong to one
 *  file on one basis: a result computed for another file, or on the file's dates when the table now shows the
 *  recalculation (or the reverse), is not shown, because its numbers would not describe the rows beside them. */
const state = reactive({ result: null as ActivityStatsResult | null, signature: '' })

export function statsSignature(data: Schedule): string {
  const a = data.activities
  return [data.project.proj_id, a.length, a[0]?.task_id, a[a.length - 1]?.task_id, data.project.recalculated_by ? 'recalculated' : 'file'].join('|')
}

export function setActivityStats(data: Schedule, result: ActivityStatsResult): void {
  state.result = result
  state.signature = statsSignature(data)
}

/** The stored result when it describes this data, else null. */
export function activityStatsFor(data: Schedule): ActivityStatsResult | null {
  return state.result && state.signature === statsSignature(data) ? state.result : null
}
