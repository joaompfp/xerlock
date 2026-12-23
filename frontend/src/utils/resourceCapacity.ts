import type { CalendarInfo } from '../types/schedule'
import { DAY_MINUTES, workDay, wallMinute, workingCalendar, type WorkingCalendar } from './resourceCalendar'
import { periodStart, type Grain } from './resourceLoading'
import type { Resource, ResourceCapacityDefinition, ResourceLimit } from './resources'

/** Why a breached day has zero capacity: no working time on the resource calendar, or a zero limit. */
export type ZeroCapacityCause = 'calendar' | 'limit'

export interface CapacityBreach {
  day: number
  resource: Resource
  demand: number
  capacity: number
  excess: number
  /** Present when capacity is 0: the calendar gives no working time that day, or the limit in force is 0. */
  zeroCause?: ZeroCapacityCause
  source: 'XER' | 'Manual'
}

export interface PeriodCapacity {
  assessedDays: number
  daysOver: number
  breaches: CapacityBreach[]
  worst: CapacityBreach | null
  unknown: Resource[]
}

interface Limit { minute: number; maximum: number | null }
function effectiveLimits(rows: ResourceLimit[]): Limit[] {
  const limits = new Map<number, number | null>()
  for (const { effective, maximum } of rows) {
    const day = workDay(effective)
    const time = effective.length === 10 ? 0 : wallMinute(effective.slice(11))
    // A row whose effective date did not read could supersede any other row in the export.
    if (day == null || time == null) return []
    const minute = day * DAY_MINUTES + time
    limits.set(minute, limits.has(minute) && limits.get(minute) !== maximum ? null : maximum)
  }
  return [...limits].sort(([a], [b]) => a - b).map(([minute, maximum]) => ({ minute, maximum }))
}

function limitIndex(limits: Limit[], minute: number): number {
  let low = 0, high = limits.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (limits[mid].minute <= minute) low = mid + 1
    else high = mid
  }
  return low - 1
}

interface Capacity { hours: number; minutes: number }
function capacityHours(day: number, calendar: WorkingCalendar, limits: Limit[], override: number | undefined, earliestMinute: number): Capacity | null {
  if (!calendar.hasWorkingTime || (override == null && !limits.length)) return null
  const shifts = calendar.shifts(day)
  if (!shifts) return null
  const minutes = shifts.reduce((sum, [from, to]) => sum + Math.max(0, to - Math.max(from, earliestMinute)), 0)
  if (override != null) return { hours: minutes * override / 60, minutes }

  const base = day * DAY_MINUTES
  let available = 0
  for (const [from, to] of shifts) {
    let cursor = base + Math.max(from, earliestMinute)
    let i = limitIndex(limits, cursor)
    const finish = base + to
    while (cursor < finish) {
      const limit = limits[i]?.maximum
      if (limit == null) return null
      const end = Math.min(finish, limits[i + 1]?.minute ?? finish)
      available += (end - cursor) * limit / 60
      cursor = end
      i++
    }
  }
  return { hours: available, minutes }
}

/** Compare remaining hours with capacity before applying any display units. Count days, not pool-day pairs. */
export function evaluateCapacity(
  daily: Map<number, Map<string, number>>, resources: Resource[], definitions: Map<string, ResourceCapacityDefinition>,
  calendars: CalendarInfo[], overrides: ReadonlyMap<string, number>, grain: Grain, dataDate: string | null = null,
): Map<number, PeriodCapacity> {
  const dataDay = workDay(dataDate)
  const dataMinute = wallMinute(dataDate?.slice(11)) ?? 0
  const supported = new Map(resources.filter(r => r.hourly).map(r => [r.id, r]))
  const work = new Map(calendars.map(c => [c.clndr_id, workingCalendar(c)]))
  const resolved = new Map<string, { calendar: WorkingCalendar | undefined; limits: Limit[]; override: number | undefined }>()
  for (const [id] of supported) {
    const def = definitions.get(id)
    const override = overrides.get(id)
    resolved.set(id, { calendar: work.get(def?.calendarId ?? ''), limits: effectiveLimits(def?.limits ?? []),
      override: override != null && Number.isFinite(override) && override >= 0 ? override : undefined })
  }
  const periods = new Map<number, PeriodCapacity & { unknownIds: Set<string> }>()
  for (const [day, quantities] of daily) {
    const bucket = periodStart(day, grain)
    let period = periods.get(bucket)
    if (!period) periods.set(bucket, period = { assessedDays: 0, daysOver: 0, breaches: [], worst: null, unknown: [], unknownIds: new Set() })
    let assessed = false, exceeds = false
    for (const [id, demand] of quantities) {
      if (!(demand > 0)) continue
      const resource = supported.get(id), model = resolved.get(id)
      if (!resource || !model) continue
      const room = model.calendar ? capacityHours(day, model.calendar, model.limits, model.override, day === dataDay ? dataMinute : 0) : null
      if (room == null) {
        period.unknownIds.add(id)
        continue
      }
      assessed = true
      const { hours: capacity } = room
      const excess = demand - capacity
      if (excess <= Math.max(1e-8, Math.abs(capacity) * Number.EPSILON * 16)) continue
      exceeds = true
      const breach: CapacityBreach = { day, resource, demand, capacity, excess,
        ...(capacity === 0 ? { zeroCause: room.minutes === 0 ? 'calendar' : 'limit' } : {}),
        source: model.override != null ? 'Manual' : 'XER' }
      period.breaches.push(breach)
    }
    period.assessedDays += Number(assessed)
    period.daysOver += Number(exceeds)
  }
  const result = new Map<number, PeriodCapacity>()
  for (const [start, { unknownIds, ...p }] of periods) {
    p.breaches.sort((a, b) => b.excess - a.excess || a.day - b.day || a.resource.code.localeCompare(b.resource.code))
    p.worst = p.breaches[0] ?? null
    p.unknown = [...unknownIds].map(id => supported.get(id)!).sort((a, b) => a.code.localeCompare(b.code))
    result.set(start, p)
  }
  return result
}
