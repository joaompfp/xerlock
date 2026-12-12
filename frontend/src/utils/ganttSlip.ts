// How a slip against the compared schedule reads in the Gantt's Slip column.

import type { Activity } from '../types/schedule'
import type { WbsRow } from './ganttRows'
import { displayEnd } from './p6'
import { formatDateShort } from './format'
import { dateSlipDays, finishSlipDays } from './compareChecks'

export interface SlipCell { text: string; cls: string; title: string }

export const NO_SLIP: SlipCell = { text: '', cls: '', title: '' }

export function slipCellOf(d: number, was: string, what: string): SlipCell {
  return {
    text: (d > 0 ? '+' : '') + d + 'd',
    cls: d > 0 ? 'slip-late' : d < 0 ? 'slip-early' : '',
    title: d === 0 ? `${what} unchanged (${was})` : `${what} ${d > 0 ? 'later' : 'earlier'} by ${Math.abs(d)} calendar day${Math.abs(d) === 1 ? '' : 's'} (was ${was})`,
  }
}


/** An activity's cell: its finish against the compared schedule's, "new" when that has no such activity. */
export function activitySlip(a: Activity, baselineByCode: Map<string, Activity> | null): SlipCell {
  const b = baselineByCode?.get(a.task_code)
  if (!b) return { text: 'new', cls: 'slip-new', title: 'Not in the compared schedule' }
  const d = finishSlipDays(a, b)
  return d === null ? NO_SLIP : slipCellOf(d, formatDateShort(displayEnd(b)), 'Finish')
}

/** A WBS row's finish is the latest finish under it, as shown in its Finish cell; it is measured
 *  against the latest compared finish of the same activities. */
export function wbsSlip(row: WbsRow): SlipCell {
  if (!row.finish) return NO_SLIP
  if (!row.baseFinish) return { text: 'new', cls: 'slip-new', title: 'None of these activities is in the compared schedule' }
  return slipCellOf(dateSlipDays(row.finish, row.baseFinish), formatDateShort(row.baseFinish.toISOString()), 'Latest finish')
}
