import { describe, expect, it } from 'vitest'
import type { CalendarInfo } from '../types/schedule'
import { workDay } from './resourceCalendar'
import { evaluateCapacity } from './resourceCapacity'
import type { Resource } from './resources'

const monday = workDay('2026-04-06')!
const limits = new Map([
  ['a', { calendarId: 'res', limits: [{ effective: '2026-03-01', maximum: 3 }, { effective: '2026-04-06 13:00', maximum: 5 }] }],
  ['b', { calendarId: 'res', limits: [] }],
])
const shifts = [{ start: '08:00', finish: '12:00' }, { start: '13:00', finish: '17:00' }]
const calendars: CalendarInfo[] = [{
  clndr_id: 'res', clndr_name: 'Resource capacity', clndr_type: 'CA_Base', default_flag: true,
  day_hr_cnt: 8, week_hr_cnt: 40, assigned_count: 2,
  weekdays: Object.fromEntries([2, 3, 4, 5, 6].map(d => [String(d), shifts])),
  exceptions: [{ date: '2026-04-07', periods: [] }, { date: '2026-04-08', periods: [{ start: '08:00', finish: '12:00' }] }],
}]
const resources: Resource[] = ['a', 'b', 'c'].map(id => ({ id, name: id, code: id, type: 'Labour', unit: 'h', hourly: true }))
const daily = new Map([
  [monday, new Map([['a', 36], ['b', 10]])], [monday + 1, new Map([['a', 16]])],
  [monday + 2, new Map([['a', 20], ['c', 4]])],
])

describe('capacity screening', () => {
  it('integrates effective rates through a day and honours resource-calendar closures and shorter shifts', () => {
    const result = evaluateCapacity(daily, resources, limits, calendars, new Map(), 'week').get(monday)!
    expect(result.daysOver).toBe(2)
    expect(result.worst).toMatchObject({ day: monday + 1, demand: 16, capacity: 0, excess: 16, source: 'XER' })
    expect(result.breaches).toHaveLength(2)
    expect(result.breaches.find(b => b.day === monday)).toMatchObject({ demand: 36, capacity: 32, excess: 4 })
    expect(result.unknown.map(r => r.id)).toEqual(['b', 'c'])
  })

  it('uses the override rate on the resource calendar and keeps an explicit zero limit', () => {
    const overridden = evaluateCapacity(daily, resources, limits, calendars, new Map([['a', 0], ['b', 2]]), 'week').get(monday)!
    expect(overridden.worst).toMatchObject({ day: monday, demand: 36, capacity: 0, excess: 36, source: 'Manual' })
    expect(overridden.daysOver).toBe(3)
    expect(overridden.unknown.map(r => r.id)).toEqual(['c'])
  })

  it('leaves load unassessed before the first dated limit or when the resource calendar is missing', () => {
    const limited = new Map([
      ['a', { calendarId: 'res', limits: [{ effective: '2026-04-06 13:00', maximum: 5 }] }],
      ['b', { calendarId: 'missing', limits: [{ effective: '2026-04-01', maximum: 2 }] }],
    ])
    const result = evaluateCapacity(new Map([[monday, daily.get(monday)!]]), resources, limited, calendars, new Map(), 'week').get(monday)!
    expect(result).toMatchObject({ daysOver: 0, assessedDays: 0 })
    expect(result.unknown.map(r => r.id)).toEqual(['a', 'b'])
  })
})
