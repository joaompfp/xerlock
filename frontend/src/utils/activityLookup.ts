// Looking an activity up by task id in a list that names activities by id (a relationship, a test
// result). An id that is not in the file is shown as "?id", never as nothing.

import type { Activity } from '../types/schedule'

export type ActivitiesById = ReadonlyMap<number, Activity>

export function activityOf(byId: ActivitiesById, taskId: number): Activity | null {
  return byId.get(taskId) || null
}

export function codeOf(byId: ActivitiesById, taskId: number): string {
  const a = byId.get(taskId)
  return a ? a.task_code : '?' + taskId
}
