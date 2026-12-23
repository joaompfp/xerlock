import type { CalendarInfo } from '../types/schedule'
import { MEASURES, type ResourceAssignment, type ResourceMeasure } from './resources'
import { DAY_MS, DAY_MINUTES, workDay, weekday, wallMinute, workingCalendar, type WorkingCalendar } from './resourceCalendar'
export { workDay, workDayLabel } from './resourceCalendar'

export type Grain = 'month' | 'week'
// Like Progress, allow up to 600 months (about 2,610 weeks) without silently clipping.
const MAX_PERIODS: Record<Grain, number> = { month: 600, week: 2610 }

export interface ResourcePeriod {
  start: number
  end: number // exclusive
  remaining: Map<string, number>
  planned: number
  actual: number
}

export interface ResourceLoading {
  periods: ResourcePeriod[]
  unphased: Record<ResourceMeasure, { count: number; quantity: number }>
  completedRemaining: { count: number; quantity: number }
  hasPlanned: boolean
  actualThrough: number | null // exclusive, at civil-day resolution
  dataDay: number | null
  rangeTooWide: boolean
}

const atMidnight = (s: string) => /[T ]00:00(?::00(?:\.0+)?)?(?:Z|[+-]\d\d:\d\d)?$/.test(s)

export function periodStart(day: number, grain: Grain): number {
  if (grain === 'week') return day - (weekday(day) + 6) % 7
  const date = new Date(day * DAY_MS)
  return day - date.getUTCDate() + 1
}

function nextPeriod(day: number, grain: Grain): number {
  if (grain === 'week') return day + 7
  const date = new Date(day * DAY_MS)
  date.setUTCMonth(date.getUTCMonth() + 1)
  return date.getTime() / DAY_MS
}

interface ResourceSpread {
  id: string
  key: ResourceMeasure
  qty: number
  start: number
  end: number
  calendar: WorkingCalendar
  days: number
  firstDayWeight: number
  totalWeight: number
}

export interface ResourcePhasing extends Omit<ResourceLoading, 'periods' | 'rangeTooWide'> {
  earliest: number
  latest: number
  spreads: ResourceSpread[]
}

function windowDays(a: ResourceAssignment, measure: ResourceMeasure, cal: WorkingCalendar,
  dd: number | null, ddMinute: number, cutoff: number | null) {
  const [from, to] = a.windows[measure]
  let start = workDay(from), end = workDay(to), firstDayWeight = 1
  if (start == null) return null
  if (end != null && end > start && to && atMidnight(to)) end--
  if (measure === 'actual') {
    // An open actual window runs through the status date. Completed work must have a finish.
    if (end == null && !to && !a.complete && cutoff != null) end = cutoff - 1
    if (end != null && cutoff != null) end = Math.min(end, cutoff - 1)
} else if (measure === 'remaining' && dd != null && start <= dd) {
  // Remaining work cannot precede the data date: the spread starts there, even when the
  // stored window is stale. A window that ends before the data date then reads as undatable.
  const fromMinute = start === dd ? wallMinute(from?.slice(11)) ?? 0 : 0
  const toMinute = end === dd ? wallMinute(to?.slice(11)) ?? DAY_MINUTES : DAY_MINUTES
  start = dd
  if (ddMinute > 0 && end != null && end > dd) {
    // The data-date day shares its load with the shift time still available after the data date.
    const full = cal.minutes(dd), left = cal.minutes(dd, Math.max(ddMinute, fromMinute), toMinute)
    if (full != null && (left ?? 0) > 0) firstDayWeight = (left ?? 0) / full
    else start++
  }
}
  return end != null && end >= start ? { start, end, firstDayWeight } : null
}

/** Spread quantities over activity workdays, including a partial forecast day at the data date.
 * Unknown windows stay in the catalogue totals and are disclosed separately from the plot. */
export function phaseResourceLoading(
  assignments: ResourceAssignment[], calendars: CalendarInfo[], dataDate: string | null,
): ResourcePhasing {
  const dataDay = workDay(dataDate)
  const dataMinute = wallMinute(dataDate?.slice(11)) ?? 0
  // An export can stamp the data date at midnight yet record actuals on that day.
  const cutoff = dataDay == null ? null : dataDay + 1
  const result: ResourcePhasing = {
    spreads: [], earliest: Infinity, latest: -Infinity, dataDay, actualThrough: null, hasPlanned: false,
    completedRemaining: { count: 0, quantity: 0 },
    unphased: { planned: { count: 0, quantity: 0 }, actual: { count: 0, quantity: 0 }, remaining: { count: 0, quantity: 0 } },
  }
  const work = new Map(calendars.map(c => [c.clndr_id, workingCalendar(c)]))
  let lastActual = -Infinity, actualZero = false
  for (const a of assignments) for (const key of MEASURES) {
    const qty = a.quantities[key]
    if (qty == null) continue
    if (qty === 0) {
      if (key === 'actual') actualZero = true
      continue
    }
    if (key === 'remaining' && a.complete) {
      result.completedRemaining.count++
      result.completedRemaining.quantity += qty
      continue
    }
    const cal = work.get(a.calendarId)
    const window = cal && windowDays(a, key, cal, dataDay, dataMinute, cutoff)
    const days = window && cal?.count(window.start, window.end)
    if (!window || !cal || !days) {
      result.unphased[key].count++
      result.unphased[key].quantity += qty
      continue
    }
    result.spreads.push({ id: a.resource.id, key, qty, calendar: cal, days, totalWeight: days - 1 + window.firstDayWeight, ...window })
    result.earliest = Math.min(result.earliest, window.start)
    result.latest = Math.max(result.latest, window.end)
    if (key === 'planned') result.hasPlanned = true
    if (key === 'actual') lastActual = Math.max(lastActual, window.end)
  }
  if (!result.spreads.length) return result
  if (Number.isFinite(lastActual)) result.actualThrough = cutoff ?? lastActual + 1
  else if (actualZero && !result.unphased.actual.count) result.actualThrough = cutoff

  return result
}

export function bucketResourceLoading(phasing: ResourcePhasing, grain: Grain): ResourceLoading {
  const { earliest, latest, spreads, ...stats } = phasing
  const result = { ...stats, periods: [] as ResourcePeriod[], rangeTooWide: false }
  if (!spreads.length) return result
  const byStart = new Map<number, ResourcePeriod>()
  for (let start = periodStart(earliest, grain); start <= latest; start = nextPeriod(start, grain)) {
    if (byStart.size === MAX_PERIODS[grain]) { result.rangeTooWide = true; return result }
    byStart.set(start, { start, end: nextPeriod(start, grain), actual: 0, planned: 0, remaining: new Map() })
  }
  for (const s of spreads) {
    let applied = 0, elapsed = 0
    for (let start = periodStart(s.start, grain); start <= s.end; start = nextPeriod(start, grain)) {
      const p = byStart.get(start)!
      const n = s.calendar.count(Math.max(p.start, s.start), Math.min(p.end - 1, s.end))
      if (!n) continue
      const weight = elapsed === 0 ? n - 1 + s.firstDayWeight : n
      elapsed += n
      const qty = elapsed === s.days ? s.qty - applied : s.qty * (weight / s.totalWeight)
      applied += qty
      if (s.key === 'remaining') p.remaining.set(s.id, (p.remaining.get(s.id) ?? 0) + qty)
      else p[s.key] += qty
    }
  }
  result.periods = [...byStart.values()]
  return result
}

export function resourceLoading(
  assignments: ResourceAssignment[], calendars: CalendarInfo[], dataDate: string | null, grain: Grain,
): ResourceLoading {
  return bucketResourceLoading(phaseResourceLoading(assignments, calendars, dataDate), grain)
}

/** Daily forecast, from the same phasing as the period totals. Null means the selection is too large to inspect daily. */
export function dailyRemainingDemand(phasing: ResourcePhasing, limit = 2_000_000): Map<number, Map<string, number>> | null {
  const spreads = phasing.spreads.filter(s => s.key === 'remaining')
  if (spreads.reduce((n, s) => n + s.end - s.start + 1, 0) > limit) return null
  const daily = new Map<number, Map<string, number>>()
  for (const s of spreads) {
    const each = s.qty / s.totalWeight
    let elapsed = 0, applied = 0
    for (let day = s.start; day <= s.end; day++) {
      if (!s.calendar.workingDay(day)) continue
      const weight = elapsed === 0 ? s.firstDayWeight : 1
      const qty = ++elapsed === s.days ? s.qty - applied : each * weight
      applied += qty
      let row = daily.get(day)
      if (!row) daily.set(day, row = new Map())
      row.set(s.id, (row.get(s.id) ?? 0) + qty)
    }
  }
  return daily
}

export interface ResourcePoint { day: number; value: number }
export function cumulativeResourcePoints(loading: ResourceLoading): { planned: ResourcePoint[]; actual: ResourcePoint[] } {
  const planned: ResourcePoint[] = [], actual: ResourcePoint[] = []
  const start = loading.periods[0]?.start
  if (start == null) return { planned, actual }
  let p = 0, a = 0
  if (loading.hasPlanned) planned.push({ day: start, value: 0 })
  const until = loading.actualThrough
  if (until != null && start < until) actual.push({ day: start, value: 0 })
  for (const b of loading.periods) {
    if (loading.hasPlanned) planned.push({ day: b.end, value: p += b.planned })
    if (until != null && b.start < until) actual.push({ day: Math.min(b.end, until), value: a += b.actual })
  }
  return { planned, actual }
}