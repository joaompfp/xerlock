import { describe, expect, it } from 'vitest'
import type { CalendarInfo } from '../types/schedule'
import { workDay } from './resourceCalendar'
import { evaluateCapacity } from './resourceCapacity'
import type { Resource, ResourceAssignment } from './resources'
import { dailyRemainingDemand, phaseResourceLoading } from './resourceLoading'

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
    expect(result.worst).toMatchObject({ day: monday + 1, demand: 16, capacity: 0, excess: 16, zeroCause: 'calendar', source: 'XER' })
    expect(result.breaches).toHaveLength(2)
    expect(result.breaches.find(b => b.day === monday)).toMatchObject({ demand: 36, capacity: 32, excess: 4 })
    expect(result.unknown.map(r => r.id)).toEqual(['b', 'c'])
  })

  it('keeps an equipment resource assessed when the People view filters charts', () => {
    const plant: Resource = { ...resources[0], id: 'plant', code: 'PLANT', name: 'Plant', type: 'Equipment' }
    const result = evaluateCapacity(new Map([[monday, new Map([['plant', 10]])]]), [plant],
      new Map([['plant', { calendarId: 'res', limits: [] }]]), calendars, new Map(), 'week').get(monday)!
    expect(result).toMatchObject({ daysOver: 0, assessedDays: 0 })
    expect(result.unknown.map(r => r.id)).toEqual(['plant'])
  })

  it('phases demand and capacity over the same partial data-date shift', () => {
    const dataDate = '2026-04-06 15:00'
    const forecast: ResourceAssignment = {
      resource: resources[0], calendarId: 'res', complete: false,
      quantities: { planned: null, actual: null, remaining: 30 },
      windows: { planned: [null, null], actual: [null, null], remaining: ['2026-04-06 08:00', '2026-04-08 12:00'] },
    }
    const day = dailyRemainingDemand(phaseResourceLoading([forecast], calendars, dataDate))!
    // Only 15:00-17:00 of Monday's shift remains; the window closes on Wednesday morning.
    expect(day.get(monday)?.get('a')).toBe(6)
    expect(day.has(monday + 1)).toBe(false)
    const datedLimits = new Map([['a', { calendarId: 'res', limits: [
      { effective: '2026-01-01', maximum: 3 }, { effective: '2026-04-08', maximum: 6 },
    ] }]])
    const result = evaluateCapacity(day, resources, datedLimits, calendars, new Map(), 'week', dataDate).get(monday)!
    expect(result).toMatchObject({ daysOver: 0, assessedDays: 2 })
  })

  it('only credits the shifts still available after the data-date time', () => {
    const todaysRemaining = new Map([[monday, new Map([['a', 9]])]])
    const result = evaluateCapacity(todaysRemaining, resources, limits, calendars, new Map(), 'week', '2026-04-06 16:00').get(monday)!
    expect(result.worst).toMatchObject({ day: monday, demand: 9, capacity: 5, excess: 4 })
  })

  it('uses the override rate on the resource calendar and keeps an explicit zero limit', () => {
    const overridden = evaluateCapacity(daily, resources, limits, calendars, new Map([['a', 0], ['b', 2]]), 'week').get(monday)!
    expect(overridden.worst).toMatchObject({ day: monday, demand: 36, capacity: 0, excess: 36, zeroCause: 'limit', source: 'Manual' })
    expect(overridden.daysOver).toBe(3)
    expect(overridden.unknown.map(r => r.id)).toEqual(['c'])
  })

  it('names why a breached day has zero capacity: calendar closure or a zero limit', () => {
    const holiday: CalendarInfo = { ...calendars[0], clndr_id: 'hol', clndr_name: 'Holiday pool',
      exceptions: [{ date: '2026-04-06', periods: [] }] }
    const closed = evaluateCapacity(new Map([[monday, new Map([['a', 6]])]]), resources,
      new Map([['a', { calendarId: 'hol', limits: [{ effective: '2026-01-01', maximum: 3 }] }]]), [holiday], new Map(), 'week').get(monday)!
    expect(closed.worst).toMatchObject({ day: monday, demand: 6, capacity: 0, excess: 6, zeroCause: 'calendar' })
    const nothingAllowed = evaluateCapacity(new Map([[monday, new Map([['a', 6]])]]), resources,
      new Map([['a', { calendarId: 'res', limits: [{ effective: '2026-01-01', maximum: 0 }] }]]), calendars, new Map(), 'week').get(monday)!
    expect(nothingAllowed.worst).toMatchObject({ day: monday, demand: 6, capacity: 0, excess: 6, zeroCause: 'limit' })
    const ordinary = evaluateCapacity(new Map([[monday, new Map([['a', 40]])]]), resources, limits, calendars, new Map(), 'week').get(monday)!
    expect(ordinary.worst).toMatchObject({ day: monday, demand: 40, capacity: 32, excess: 8 })
    expect(ordinary.worst?.zeroCause).toBeUndefined()
  })

  it('treats a weekday with unreadable shift times as unknown, not as a closed day', () => {
    const broken: CalendarInfo = { ...calendars[0], clndr_id: 'broken', clndr_name: 'Unreadable shifts',
      weekdays: { '2': [{ start: '8am', finish: '12:00' }] }, exceptions: [] }
    const result = evaluateCapacity(new Map([[monday, new Map([['a', 5]])]]), resources,
      new Map([['a', { calendarId: 'broken', limits: [{ effective: '2026-01-01', maximum: 3 }] }]]), [broken], new Map(), 'week').get(monday)!
    expect(result).toMatchObject({ daysOver: 0, assessedDays: 0 })
    expect(result.unknown.map(r => r.id)).toEqual(['a'])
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
