// The hover text of a bar and of a milestone on the Gantt.

import type { Activity } from '../types/schedule'
import { displayEnd, displayStart } from './p6'
import { formatDate, formatFloat, formatHours } from './format'
import { recalculatedNote } from './recalcMode'

export function barTitle(a: Activity): string {
  return `${a.task_code} — ${a.task_name}\n${formatDate(displayStart(a))} → ${formatDate(displayEnd(a))}\n` +
    `Duration: ${formatHours(a.duration_hrs, a.calendar_hrs_per_day)} · Float: ${formatFloat(a.total_float_hrs, a.calendar_hrs_per_day)} · ${a.pct_complete}% complete` +
    recalculatedNote(a)
}

export function milestoneTitle(a: Activity): string {
  return `${a.task_code} — ${a.task_name}\n${formatDate(displayStart(a))}\nFloat: ${formatFloat(a.total_float_hrs, a.calendar_hrs_per_day)}` + recalculatedNote(a)
}
