import { dateFormat, formatDate } from './format'
import { workDayLabel, type Grain, type ResourcePeriod } from './resourceLoading'

const fmtMonth = dateFormat({ month: 'short', year: 'numeric' })
const fmtTick = dateFormat({ month: 'short', year: '2-digit' })

export function periodLabel(period: ResourcePeriod, grain: Grain): string {
  const start = workDayLabel(period.start)
  return grain === 'month' ? fmtMonth(start) : `${formatDate(start)} to ${formatDate(workDayLabel(period.end - 1))}`
}

export function periodTick(day: number, grain: Grain): string {
  const label = workDayLabel(day)
  return grain === 'month' ? fmtTick(label) : formatDate(label)
}

export function remainingTotal(period: ResourcePeriod): number {
  let total = 0
  for (const qty of period.remaining.values()) total += qty
  return total
}

// Resource categories use the neutral markup palette, separate from float and status colours.
const colors = ['--mk-teal', '--accent', '--mk-violet', '--mk-amber', '--mk-rose', '--mk-slate', '--ink-3']
export const resourceColor = (index: number) => `var(${colors[index % colors.length]})`
