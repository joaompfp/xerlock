import type { WorkingCalendar } from './resourceCalendar'
import { periodStart, type Grain, type ResourcePeriod, type ResourcePoint } from './resourceLoading'

export const DEFAULT_SHIFT_HOURS = 8
export const MIN_SHIFT_HOURS = 0.5
export const MAX_SHIFT_HOURS = 24
export const validShiftHours = (n: number): boolean => n >= MIN_SHIFT_HOURS && n <= MAX_SHIFT_HOURS
export function shiftHours(value: string | number): number {
  const n = Number(value)
  return validShiftHours(n) ? n : DEFAULT_SHIFT_HOURS
}

/** Every series in a stack uses one reporting calendar and the same period denominator. */
export function crewHistogram(periods: ResourcePeriod[], calendar: WorkingCalendar | null, hoursPerPerson: number) {
  const converted: ResourcePeriod[] = [], workdays = new Map<number, number>()
  let omitted = 0
  for (const p of periods) {
    const days = calendar?.count(p.start, p.end - 1) ?? 0
    workdays.set(p.start, days)
    if (!days && [...p.remaining.values()].some(q => q !== 0)) {
      omitted++
      converted.push({ ...p, remaining: new Map() })
    } else converted.push({ ...p,
      remaining: new Map([...p.remaining].map(([id, qty]) => [id, days ? qty / (days * hoursPerPerson) : 0])),
    })
  }
  return { periods: calendar ? converted : [], workdays, omitted }
}

export function personDayCurve(curve: { planned: ResourcePoint[]; actual: ResourcePoint[] }, hoursPerPerson: number) {
  const convert = (points: ResourcePoint[]) => points.map(p => ({ day: p.day, value: p.value / hoursPerPerson }))
  return { planned: convert(curve.planned), actual: convert(curve.actual) }
}

export function peakDemandByPeriod(daily: Map<number, Map<string, number>>, grain: Grain, pools?: ReadonlySet<string>) {
  const peaks = new Map<number, { day: number; hours: number }>()
  for (const [day, quantities] of daily) {
    let hours = 0
    for (const [id, qty] of quantities) if (!pools || pools.has(id)) hours += qty
    if (hours <= 0) continue
    const bucket = periodStart(day, grain), current = peaks.get(bucket)
    if (!current || hours > current.hours || (hours === current.hours && day < current.day)) peaks.set(bucket, { day, hours })
  }
  return peaks
}
