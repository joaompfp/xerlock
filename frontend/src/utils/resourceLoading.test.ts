import { describe, expect, it } from 'vitest'
import type { CalendarInfo } from '../types/schedule'
import { workDay, workDayLabel, resourceLoading, cumulativeResourcePoints, phaseResourceLoading, dailyRemainingDemand } from './resourceLoading'
import type { ResourceAssignment } from './resources'

const shift = [{ start: '08:00', finish: '16:00' }]
const weekdays = Object.fromEntries([2, 3, 4, 5, 6].map(d => [String(d), shift]))
const calendar: CalendarInfo = {
  clndr_id: 'p', clndr_name: 'Project', clndr_type: 'CA_Project', default_flag: true,
  day_hr_cnt: 8, week_hr_cnt: 40, assigned_count: 2, weekdays,
  exceptions: [{ date: '2026-03-30', periods: [] }, { date: '2026-04-04', periods: shift }],
}
function assignment(patch: Partial<ResourceAssignment> = {}): ResourceAssignment {
  return {
    resource: { id: 'm', name: 'MEP', code: 'MEP', type: 'Labour', unit: 'h', hourly: true },
    calendarId: 'p', complete: false,
    quantities: { planned: 84, actual: 14, remaining: 70 },
    windows: { planned: ['2026-03-27', '2026-04-06'], actual: ['2026-03-27', null], remaining: ['2026-03-27', '2026-04-06'] },
    ...patch,
  }
}

const monthly = (a: ResourceAssignment[], dd = null as string | null) => resourceLoading(a, [calendar], dd, 'month')
const iso = (day: number) => workDayLabel(day)
/** Quantities split across dates keep full float precision; comparing two exact literals is brittle. */
const within = (n: number) => expect.closeTo(n, 6)

describe('linear resource loading', () => {
  it('uses the activity calendar across month boundaries, including a holiday and a working Saturday', () => {
    const result = monthly([assignment()])
    expect(result.periods.map(p => [iso(p.start), p.remaining.get('m')])).toEqual([['2026-03-01', 20], ['2026-04-01', 50]])
    expect(result.periods.map(p => p.planned)).toEqual([24, 60])
  })

  it('starts weekly buckets on Monday across a DST change and reconciles to the same quantity', () => {
    const result = resourceLoading([assignment()], [calendar], null, 'week')
    expect(result.periods.map(p => [iso(p.start), p.remaining.get('m')])).toEqual([
      ['2026-03-23', 10], ['2026-03-30', 50], ['2026-04-06', 10],
    ])
  })

  it('leaves remaining work scheduled entirely before the data date unphased', () => {
    const past = assignment({ quantities: { planned: null, actual: null, remaining: 40 },
      windows: { planned: [null, null], actual: [null, null], remaining: ['2026-03-02', '2026-03-06'] } })
    const result = monthly([past], '2026-03-31 16:00')
    expect(result.periods.every(p => p.remaining.size === 0)).toBe(true)
    expect(result.unphased.remaining).toEqual({ count: 1, quantity: 40 })
  })

  it('puts all recorded actual on or before the data date and all forecast on or after it', () => {
    const result = monthly([assignment()], '2026-03-31 16:00')
    expect(result.periods.map(p => [p.actual, p.remaining.get('m')])).toEqual([[14, undefined], [0, 70]])
    // A window spanning a mid-shift data date spreads remaining work from the data date on,
    // sharing the data-date day with the shift time still available after it.
    const started = monthly([assignment()], '2026-03-31 12:00')
    expect(started.periods.map(p => p.remaining.get('m'))).toEqual([within(70 * 0.5 / 5.5), within(70 - 70 * 0.5 / 5.5)])
    // A restart after the data-date time keeps even less of that day; one at midnight keeps the whole day.
    const restart = monthly([assignment({ quantities: { planned: null, actual: null, remaining: 70 },
    windows: { planned: [null, null], actual: [null, null], remaining: ['2026-03-31 14:00', '2026-04-06'] } })], '2026-03-31 12:00')
    expect(restart.periods.map(p => p.remaining.get('m'))).toEqual([within(70 * 0.25 / 5.25), within(70 - 70 * 0.25 / 5.25)])
    const midnight = monthly([assignment()], '2026-03-31 00:00')
    expect(midnight.periods.map(p => p.remaining.get('m'))).toEqual([within(70 / 6), within(70 - 70 / 6)])
    const curve = cumulativeResourcePoints(result)
    expect(curve.planned.at(-1)?.value).toBe(84)
    expect(curve.actual.at(-1)).toEqual({ day: workDay('2026-04-01'), value: 14 })
    expect(result.unphased.actual.count).toBe(0)
  })

  it('uses the same working dates and data-date cutoff in daily demand as in the bars', () => {
    const phased = phaseResourceLoading([assignment()], [calendar], '2026-03-31 16:00')
    const daily = dailyRemainingDemand(phased)
    expect([...daily!].map(([day, byResource]) => [iso(day), byResource.get('m')])).toEqual([
      ['2026-04-01', 14], ['2026-04-02', 14], ['2026-04-03', 14], ['2026-04-04', 14], ['2026-04-06', 14],
    ])
    expect(dailyRemainingDemand(phased, 5)).toBeNull()
  })

  it('sums overlapping assignments to the same pool without losing anything across calendars', () => {
    const additionalCalendar = { ...calendar, clndr_id: 'p2', exceptions: [{ date: '2026-04-02', periods: [] }] }
    const a = assignment({ calendarId: 'p2', quantities: { planned: null, actual: null, remaining: 12 }, windows: {
      planned: [null, null], actual: [null, null], remaining: ['2026-04-01', '2026-04-03'],
    } })
    const daily = dailyRemainingDemand(phaseResourceLoading([assignment(), a], [calendar, additionalCalendar], '2026-03-31 16:00'))!
    expect(daily.get(workDay('2026-04-01')!)?.get('m')).toBe(20)
    expect(daily.get(workDay('2026-04-02')!)?.get('m')).toBe(14)
    expect([...daily.values()].reduce((sum, day) => sum + day.get('m')!, 0)).toBe(82)
  })

  it('excludes the following day when an assignment finishes at midnight', () => {
    const result = monthly([assignment({
      quantities: { planned: null, actual: null, remaining: 8 },
      windows: { planned: [null, null], actual: [null, null], remaining: ['2026-03-31 08:00', '2026-04-01 00:00'] },
    })])
    expect(result.periods.map(p => p.remaining.get('m'))).toEqual([8])
  })

  it('distinguishes undatable work from remaining quantities recorded against completed activities', () => {
    const onHoliday = assignment({ windows: { planned: [null, null], actual: [null, null], remaining: ['2026-03-30', '2026-03-30'] } })
    const result = monthly([onHoliday, assignment({ calendarId: 'absent' }), assignment({ complete: true })])
    expect(result.unphased.remaining).toEqual({ count: 2, quantity: 140 })
    expect(result.completedRemaining).toEqual({ count: 1, quantity: 70 })
    expect(result.unphased.actual).toEqual({ count: 3, quantity: 42 })
    expect(result.unphased.planned).toEqual({ count: 2, quantity: 168 })
    expect(result.periods.every(p => p.remaining.size === 0)).toBe(true)
  })

  it('retains the gap between distant assignments and keeps resource series distinct', () => {
    const a = assignment({
      quantities: { planned: null, actual: null, remaining: 12 },
      windows: { planned: [null, null], actual: [null, null], remaining: ['2026-03-31', '2026-03-31'] },
    })
    const b = assignment({ ...a, resource: { ...a.resource, id: 'c', code: 'CSA' }, windows: { ...a.windows, remaining: ['2026-05-04', '2026-05-04'] } })
    const result = monthly([a, b])
    expect(result.periods.map(p => [...p.remaining])).toEqual([[['m', 12]], [], [['c', 12]]])
  })

  it('does not chart unknown actual as zero, but shows an explicit recorded zero up to the data date', () => {
    const noActual = assignment({ quantities: { planned: 84, actual: null, remaining: null } })
    expect(cumulativeResourcePoints(monthly([noActual], '2026-03-31 00:00')).actual).toEqual([])
    const zeroActual = assignment({ ...noActual, quantities: { ...noActual.quantities, actual: 0 } })
    expect(cumulativeResourcePoints(monthly([zeroActual], '2026-03-31 00:00')).actual.at(-1)).toEqual({ day: workDay('2026-04-01'), value: 0 })
  })

  it('includes actuals recorded on the data-date day when P6 stores the date at midnight', () => {
    const a = assignment({
      quantities: { planned: null, actual: 1.6, remaining: null },
      windows: { planned: [null, null], actual: ['2026-03-31 08:00', null], remaining: [null, null] },
    })
    const loading = monthly([a], '2026-03-31 00:00')
    expect(loading.unphased.actual.count).toBe(0)
    expect(cumulativeResourcePoints(loading).actual.at(-1)).toEqual({ day: workDay('2026-04-01'), value: 1.6 })
  })
})
