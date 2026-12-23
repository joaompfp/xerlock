import { describe, expect, it } from 'vitest'
import { crewHistogram, personDayCurve, shiftHours, peakDemandByPeriod } from './resourcePeople'
import { workDay, workingCalendar } from './resourceCalendar'
import type { ResourcePeriod } from './resourceLoading'

const monday = workDay('2026-04-06')!
const shifts = [{ start: '08:00', finish: '16:00' }]
const c = workingCalendar({
  clndr_id: 'report', clndr_name: 'Reporting calendar', clndr_type: 'CA_Base', default_flag: true,
  day_hr_cnt: 8, week_hr_cnt: 40, assigned_count: 3, weekdays: Object.fromEntries([2, 3, 4, 5, 6].map(d => [String(d), shifts])),
  exceptions: [{ date: '2026-04-07', periods: [] }],
})
const period: ResourcePeriod = { start: monday, end: monday + 7, planned: 200, actual: 80, remaining: new Map([['a', 96], ['b', 64]]) }
const rawCurve = { planned: [{ day: monday, value: 0 }, { day: monday + 7, value: 200 }], actual: [{ day: monday + 1, value: 80 }] }

describe('people display', () => {
  it('converts the stack on a common workday denominator that excludes reporting holidays', () => {
    const result = crewHistogram([period], c, 8)
    expect(result.workdays.get(monday)).toBe(4)
    expect([...result.periods[0].remaining.values()]).toEqual([3, 2])
    expect([...crewHistogram([period], c, 10).periods[0].remaining.values()]).toEqual([2.4, 1.6])
    expect([...period.remaining.values()]).toEqual([96, 64])
  })

  it('does not display zero people when the reference working calendar is unavailable', () => {
    expect(crewHistogram([period], null, 8)).toMatchObject({ periods: [], omitted: 1 })
  })

  it('keeps curves cumulative in person-days and the same points in time', () => {
    expect(personDayCurve(rawCurve, 8)).toEqual({
      planned: [{ day: monday, value: 0 }, { day: monday + 7, value: 25 }], actual: [{ day: monday + 1, value: 10 }],
    })
    expect(personDayCurve(rawCurve, 10).planned.at(-1)?.value).toBe(20)
    expect(rawCurve.actual[0].value).toBe(80)
  })

  it('finds concurrent daily demand rather than adding peaks from separate days', () => {
    const demand = new Map([[monday + 1, new Map([['a', 12], ['b', 30]])], [monday, new Map([['a', 36], ['b', 4]])]])
    expect(peakDemandByPeriod(demand, 'week').get(monday)).toEqual({ day: monday + 1, hours: 42 })
    expect(peakDemandByPeriod(demand, 'week', new Set(['a'])).get(monday)).toEqual({ day: monday, hours: 36 })
    expect(peakDemandByPeriod(demand, 'week', new Set(['b'])).get(monday)).toEqual({ day: monday + 1, hours: 30 })
  })

  it('keeps a safe display basis while the shift input is invalid', () => {
    expect([shiftHours(10), shiftHours('7.5'), shiftHours(''), shiftHours(-2), shiftHours(25)]).toEqual([10, 7.5, 8, 8, 8])
  })
})
