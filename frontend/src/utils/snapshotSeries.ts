// The updates of one programme the browser holds: the file on screen and every snapshot saved for the same project name,
// oldest first. Health over time and the half-step across updates both read the programme this way, so a series means the
// same thing in each.

import type { Schedule } from '../types/schedule'
import { fingerprint, inOrder, type HistoryInput } from './healthHistory'
import { getSnapshotData, listSnapshots } from './snapshots'

export interface ProgrammeUpdate extends HistoryInput {
  data: Schedule
}

/**
 * `base` (the file on screen, as the file stored it: a snapshot holds the file's own values, so every row stays on one
 * basis) and the saved snapshots of its project, oldest first by data date. A snapshot that is the same parse as `base`
 * is that file saved and is left out; one that merely shares its data date and activity count is another submission and
 * stays. Ties go to the earlier-saved snapshot, and the file on screen is the newest submission of its date.
 */
export async function programmeUpdates(base: Schedule, label: string): Promise<ProgrammeUpdate[]> {
  const here = base.project
  const mine = fingerprint(base)
  const updates: ProgrammeUpdate[] = [{ label, dataDate: here.data_date, data: base, order: Number.MAX_SAFE_INTEGER }]
  for (const m of await listSnapshots()) {
    if (m.proj !== here.proj_short_name) continue
    const d = await getSnapshotData(m.id)
    if (!d) continue
    if (fingerprint(d) === mine) continue
    updates.push({ label: m.filename, dataDate: m.dataDate, data: d, order: m.savedAt })
  }
  return inOrder(updates)
}
