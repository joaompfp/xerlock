import type { CalendarInfo } from '../types/schedule'
import { MEASURES, type ResourceAssignment, type ResourceMeasure } from './resources'

export type Grain = 'month' | 'week'
const DAY = 86_400_000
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

// P6 dates name civil days on the schedule, not instants in the browser's timezone.
// Using UTC ordinals for day arithmetic prevents DST from changing the bucket or the workday.
export function workDay(value: string | null | undefined): number | null {
  const text = value?.trim().slice(0, 10)
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null
  const n = Date.parse(text + 'T00:00:00Z') / DAY
  return Number.isFinite(n) && workDayLabel(n) === text ? n : null
}

export function workDayLabel(day: number): string {
  return new Date(day * DAY).toISOString().slice(0, 10)
}

const utcDate = (day: number) => new Date(day * DAY)
const weekday = (day: number) => ((day + 4) % 7 + 7) % 7 // the epoch is a Thursday
const atMidnight = (s: string) => /[T ]00:00(?::00(?:\.0+)?)?(?:Z|[+-]\d\d:\d\d)?$/.test(s)

const DAY_MINUTES = 24 * 60
function wallMinute(value: string | null | undefined): number | null {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?/.exec(value ?? '')
  if (!match) return null
  const [, h, m, s] = match
  const hour = Number(h), minute = Number(m), second = Number(s ?? 0)
  if (minute >= 60 || second >= 60 || hour > 24 || (hour === 24 && (minute || second))) return null
  return hour * 60 + minute + second / 60
}

function periodStart(day: number, grain: Grain): number {
  if (grain === 'week') return day - (weekday(day) + 6) % 7
  const date = utcDate(day)
  return day - date.getUTCDate() + 1
}

function nextPeriod(day: number, grain: Grain): number {
  if (grain === 'week') return day + 7
  const date = utcDate(day)
  date.setUTCMonth(date.getUTCMonth() + 1)
  return date.getTime() / DAY
}

type WorkCount = (start: number, end: number) => number
function workingCalendar(calendar: CalendarInfo) {
  const pattern = Array.from({ length: 7 }, (_, i) => Number(!!calendar.weekdays[String(i + 1)]?.length))
  const perWeek = pattern.reduce((a, b) => a + b, 0)
  const exceptions = new Map<number, CalendarInfo['exceptions'][number]['periods']>()
  for (const e of calendar.exceptions) {
    const day = workDay(e.date)
    if (day != null) exceptions.set(day, e.periods)
  }
  const days = [...exceptions.keys()].sort((a, b) => a - b)
  const prefix = [0]
  for (const d of days) prefix.push(prefix.at(-1)! + Number(!!exceptions.get(d)?.length) - pattern[weekday(d)])
  function correctionsBefore(day: number): number {
    let lo = 0, hi = days.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (days[mid] < day) lo = mid + 1
      else hi = mid
    }
    return prefix[lo]
  }
  return {
    count(start: number, end: number): number {
      if (end < start) return 0
      const span = end - start + 1
      let count = Math.floor(span / 7) * perWeek
      for (let i = 0; i < span % 7; i++) count += pattern[weekday(start + i)]
      return count + correctionsBefore(end + 1) - correctionsBefore(start)
    },
    hasWork(day: number, from: number, to: number): boolean {
      const periods = exceptions.get(day) ?? calendar.weekdays[String(weekday(day) + 1)] ?? []
      return periods.some(p => {
        const start = wallMinute(p.start), finish = wallMinute(p.finish)
        if (start == null || finish == null) return false
        return Math.max(start, from) < Math.min(finish === 0 ? DAY_MINUTES : finish, to)
      })
    },
  }
}

function windowDays(a: ResourceAssignment, measure: ResourceMeasure, cal: ReturnType<typeof workingCalendar>,
  dd: number | null, ddMinute: number, cutoff: number | null) {
  const [from, to] = a.windows[measure]
  let start = workDay(from), end = workDay(to)
  if (start == null) return null
  if (end != null && end > start && to && atMidnight(to)) end--
  if (measure === 'actual') {
    // An open actual window runs through the status date. Completed work must have a finish.
    if (end == null && !to && !a.complete && cutoff != null) end = cutoff - 1
    if (end != null && cutoff != null) end = Math.min(end, cutoff - 1)
  } else if (measure === 'remaining' && dd != null && start <= dd) {
    const fromMinute = start === dd ? wallMinute(from?.slice(11)) ?? 0 : 0
    const toMinute = end === dd ? wallMinute(to?.slice(11)) ?? DAY_MINUTES : DAY_MINUTES
    // A restart may be on the data-date day. Count it only if the shift still has working time.
    start = dd + Number(ddMinute > 0 && !cal.hasWork(dd, Math.max(ddMinute, fromMinute), toMinute))
  }
  return end != null && end >= start ? { start, end } : null
}

/** Spread known quantities evenly over working days, with no rounding before aggregation.
 * Unknown windows stay in the catalogue totals and are disclosed separately from the plot. */
export function resourceLoading(
  assignments: ResourceAssignment[], calendars: CalendarInfo[], dataDate: string | null, grain: Grain,
): ResourceLoading {
  const dataDay = workDay(dataDate)
  const dataMinute = wallMinute(dataDate?.slice(11)) ?? 0
  // An export can stamp the data date at midnight yet record actuals on that day.
  const cutoff = dataDay == null ? null : dataDay + 1
  const result: ResourceLoading = {
    periods: [], dataDay, actualThrough: null, hasPlanned: false, rangeTooWide: false,
    completedRemaining: { count: 0, quantity: 0 },
    unphased: { planned: { count: 0, quantity: 0 }, actual: { count: 0, quantity: 0 }, remaining: { count: 0, quantity: 0 } },
  }
  const work = new Map(calendars.map(c => [c.clndr_id, workingCalendar(c)]))
  const spreads: { id: string; key: ResourceMeasure; qty: number; start: number; end: number; workDays: WorkCount; days: number }[] = []
  let earliest = Infinity, latest = -Infinity, lastActual = -Infinity, actualZero = false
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
    spreads.push({ id: a.resource.id, key, qty, workDays: cal.count, days, ...window })
    earliest = Math.min(earliest, window.start)
    latest = Math.max(latest, window.end)
    if (key === 'planned') result.hasPlanned = true
    if (key === 'actual') lastActual = Math.max(lastActual, window.end)
  }
  if (!spreads.length) return result
  if (Number.isFinite(lastActual)) result.actualThrough = cutoff ?? lastActual + 1
  else if (actualZero && !result.unphased.actual.count) result.actualThrough = cutoff

  const byStart = new Map<number, ResourcePeriod>()
  for (let start = periodStart(earliest, grain); start <= latest; start = nextPeriod(start, grain)) {
    if (byStart.size === MAX_PERIODS[grain]) { result.rangeTooWide = true; return result }
    byStart.set(start, { start, end: nextPeriod(start, grain), actual: 0, planned: 0, remaining: new Map() })
  }
  for (const s of spreads) {
    let applied = 0, elapsed = 0
    for (let start = periodStart(s.start, grain); start <= s.end; start = nextPeriod(start, grain)) {
      const p = byStart.get(start)!
      const n = s.workDays(Math.max(p.start, s.start), Math.min(p.end - 1, s.end))
      if (!n) continue
      elapsed += n
      const qty = elapsed === s.days ? s.qty - applied : s.qty * (n / s.days)
      applied += qty
      if (s.key === 'remaining') p.remaining.set(s.id, (p.remaining.get(s.id) ?? 0) + qty)
      else p[s.key] += qty
    }
  }
  result.periods = [...byStart.values()]
  return result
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
