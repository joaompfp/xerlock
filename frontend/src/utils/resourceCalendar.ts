import type { CalendarInfo, WorkPeriod } from '../types/schedule'

export const DAY_MS = 86_400_000
export const DAY_MINUTES = 24 * 60

// P6 dates name civil days on the schedule. UTC ordinals keep calendar arithmetic independent of DST.
export function workDay(value: string | null | undefined): number | null {
  const text = value?.trim().slice(0, 10)
  if (!text || !/^\d{4}-\d{2}-\d{2}$/.test(text)) return null
  const n = Date.parse(text + 'T00:00:00Z') / DAY_MS
  return Number.isFinite(n) && workDayLabel(n) === text ? n : null
}

export function workDayLabel(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10)
}

export const weekday = (day: number) => ((day + 4) % 7 + 7) % 7 // Thursday was day zero

export function wallMinute(value: string | null | undefined): number | null {
  const match = /^(\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?(?:Z|[+-]\d\d:\d\d)?$/.exec(value ?? '')
  if (!match) return null
  const [, h, m, s, fraction] = match
  const hour = Number(h), minute = Number(m), second = Number(s ?? 0) + Number(fraction ?? 0)
  if (minute >= 60 || second >= 60 || hour > 24 || (hour === 24 && (minute || second))) return null
  return hour * 60 + minute + second / 60
}

type Interval = [fromMinute: number, toMinute: number]
function readShifts(periods: WorkPeriod[]): Interval[] | null {
  const intervals = [] as Interval[]
  for (const p of periods) {
    const from = wallMinute(p.start), finish = wallMinute(p.finish)
    if (from == null || finish == null) return null
    const to = finish === 0 ? DAY_MINUTES : finish
    if (to <= from) return null
    intervals.push([from, to])
  }
  intervals.sort((a, b) => a[0] - b[0])
  const joined: Interval[] = []
  for (const [from, to] of intervals) {
    const previous = joined.at(-1)
    if (previous && from <= previous[1]) previous[1] = Math.max(previous[1], to)
    else joined.push([from, to])
  }
  return joined
}

export function workingCalendar(calendar: CalendarInfo) {
  const dayPattern = (periods: WorkPeriod[]) => ({ working: periods.length > 0, shifts: readShifts(periods) })
  const week = Array.from({ length: 7 }, (_, i) => dayPattern(calendar.weekdays[String(i + 1)] ?? []))
  const pattern = week.map(day => Number(day.working))
  const perWeek = pattern.reduce((a, b) => a + b, 0)
  const exceptions = new Map<number, ReturnType<typeof dayPattern>>()
  for (const e of calendar.exceptions) {
    const day = workDay(e.date)
    if (day != null) exceptions.set(day, dayPattern(e.periods))
  }
  const days = [...exceptions.keys()].sort((a, b) => a - b)
  const prefix = [0]
  for (const d of days) prefix.push(prefix.at(-1)! + Number(exceptions.get(d)!.working) - pattern[weekday(d)])
  function correctionsBefore(day: number): number {
    let lo = 0, hi = days.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (days[mid] < day) lo = mid + 1
      else hi = mid
    }
    return prefix[lo]
  }
  const get = (day: number) => exceptions.get(day) ?? week[weekday(day)]
  return {
    name: calendar.clndr_name,
    // The parser also returns an empty pattern for a missing blob. It cannot certify closure by itself.
    hasWorkingTime: perWeek > 0 || [...exceptions.values()].some(day => day.working),
    shifts: (day: number) => get(day).shifts,
    workingDay: (day: number) => get(day).working,
    count(start: number, end: number): number {
      if (end < start) return 0
      const span = end - start + 1
      let count = Math.floor(span / 7) * perWeek
      for (let i = 0; i < span % 7; i++) count += pattern[weekday(start + i)]
      return count + correctionsBefore(end + 1) - correctionsBefore(start)
    },
    minutes(day: number, from = 0, to = DAY_MINUTES): number | null {
      return get(day).shifts?.reduce((sum, [start, finish]) => sum + Math.max(0, Math.min(finish, to) - Math.max(start, from)), 0) ?? null
    },
  }
}

export type WorkingCalendar = ReturnType<typeof workingCalendar>
