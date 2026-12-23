import { describe, expect, it } from 'vitest'
import type { RawTable, Schedule } from '../types/schedule'
import { makeActivity, makeProject } from '../testing/factories'
import { isLabour, readResources } from './resources'

function table(fields: string, ...rows: string[][]): RawTable {
  return { fields: fields.split(' '), rows, row_count: rows.length, truncated: false }
}

function schedule(): Schedule {
  return {
    project: makeProject({ proj_id: 1 }),
    activities: [makeActivity({ task_id: 10, status: 'TK_Active', act_start: '2026-02-25', early_end: '2026-03-10' })],
    wbs_tree: [], warnings: [], calendars: [], ermhdr: {},
    raw_tables: {
      PROJECT: table('proj_id clndr_id', ['1', '22']),
      TASK: table('proj_id task_id restart_date reend_date', ['1', '10', '2026-03-03', '2026-03-09']),
      RSRC: table('rsrc_id rsrc_short_name rsrc_name rsrc_type unit_id',
        ['7', 'CREW', 'Crew', 'RT_Labor', ''], ['8', 'PLANT', 'Plant', 'RT_Equip', ''],
        ['9', 'PIPE', 'Pipe', 'RT_Mat', '15'], ['11', 'OTHER', 'Other project only', 'RT_Labor', '']),
      UMEASURE: table('unit_id unit_abbrev unit_name', ['15', 'm', 'metres']),
      TASKRSRC: table('proj_id task_id rsrc_id target_qty act_reg_qty act_ot_qty remain_qty target_start_date target_end_date',
        ['1', '10', '7', '28', '10', '2', '16', '2026-02-25', '2026-03-08'],
        ['1', '10', '7', '4', '0', '0', '4'], ['1', '10', '8', '0', '0', '0', '0'],
        ['1', '10', '9', '5', '0', '0', '5'], ['2', '10', '11', '200', '0', '0', '200'],
        ['2', '90', '11', '200', '0', '0', '200'], ['1', '91', '7', '80', '0', '0', '80']),
    },
  }
}

describe('XER resource inventory', () => {
  it('counts source assignments in the selected project and adds regular and overtime actuals', () => {
    const result = readResources(schedule())
    expect(result.byTask.get(10)).toHaveLength(4)
    expect(result.resources.find(r => r.resource.id === '7')).toMatchObject({
      total: { planned: 32, actual: 12, remaining: 20 }, status: 'Loaded',
    })
    expect(result.resources.find(r => r.resource.id === '11')).toMatchObject({ status: 'Unassigned' })
    expect(result.unmatched).toBe(1)
  })

  it('keeps zero-quantity assignments and labels native material units separately from hours', () => {
    const result = readResources(schedule())
    expect(result.resources.find(r => r.resource.id === '8')).toMatchObject({
      resource: { type: 'Equipment', unit: 'h', hourly: true },
      status: 'Assigned, no load', total: { planned: 0, actual: 0, remaining: 0 },
    })
    expect(result.resources.find(r => r.resource.id === '9')?.resource).toMatchObject({ type: 'Material', unit: 'm', hourly: false })
  })

  it('uses the assignment plan and the activity restart window when assignment dates are absent', () => {
    const a = readResources(schedule()).byTask.get(10)?.[0]
    expect(a?.windows).toEqual({ planned: ['2026-02-25', '2026-03-08'], actual: ['2026-02-25', null], remaining: ['2026-03-03', '2026-03-09'] })
  })

  it('distinguishes a missing or invalid quantity from zero and warns on truncated resource tables', () => {
    const data = schedule()
    data.raw_tables.TASKRSRC = table('proj_id task_id rsrc_id remain_qty', ['1', '10', '7', 'NaN'])
    data.raw_tables.TASKRSRC.truncated = true
    expect(readResources(data)).toMatchObject({ partial: true, invalidQuantities: 1 })
    expect(readResources(data).resources.find(r => r.resource.id === '7')).toMatchObject({
      total: { planned: null, actual: null, remaining: null }, status: 'Quantities unavailable',
    })
  })

  it('does not chart numeric tokens that P6 does not export or magnitudes too large to sum reliably', () => {
    const data = schedule()
    data.raw_tables.TASKRSRC = table('proj_id task_id rsrc_id remain_qty', ['1', '10', '7', '0x20'], ['1', '10', '7', '1e308'])
    const model = readResources(data)
    expect(model.invalidQuantities).toBe(2)
    expect(model.resources.find(r => r.resource.id === '7')?.total.remaining).toBeNull()
  })

  it('keeps the activity reporting calendar and dated resource capacity separate', () => {
    const data = schedule()
    data.raw_tables.RSRC = table('rsrc_id rsrc_short_name rsrc_type clndr_id def_qty_per_hr',
      ['7', 'CREW', 'RT_Labor', '45', '99'], ['8', 'PLANT', 'RT_Equip', '45', '10'])
    data.raw_tables.RSRCRATE = table('rsrc_id start_date max_qty_per_hr shift_period_id',
      ['7', '2026-03-06', '0', ''], ['7', '2026-03-01 13:30', '32', ''],
      ['7', '2026-03-09', '64', '77'], ['7', '2026-03-12', '', ''])
    const model = readResources(data)
    expect(model.projectCalendarId).toBe('22')
    expect(model.capacity.get('7')).toEqual({ calendarId: '45', limits: [
      { effective: '2026-03-01 13:30', maximum: 32 }, { effective: '2026-03-06', maximum: 0 },
      { effective: '2026-03-09', maximum: null }, { effective: '2026-03-12', maximum: null },
    ] })
    expect(model.capacity.get('8')).toEqual({ calendarId: '45', limits: [] })
  })

  it('does not count equipment or an explicitly non-hour resource as people', () => {
    const data = schedule()
    data.raw_tables.RSRC = table('rsrc_id rsrc_short_name rsrc_type unit_id',
      ['7', 'CREW', 'RT_Labor', '20'], ['8', 'PLANT', 'RT_Equip', ''], ['9', 'ODD', 'RT_Labor', '15'])
    data.raw_tables.UMEASURE = table('unit_id unit_abbrev', ['15', 'm'], ['20', 'Man-hours'])
    const model = readResources(data)
    expect(model.resources.filter(r => isLabour(r.resource)).map(r => r.resource.id)).toEqual(['7'])
    expect(model.resources.find(r => r.resource.id === '9')?.resource).toMatchObject({ unit: 'm', hourly: false })
  })

  it('retains the type-based hour default when an optional unit definition is not exported', () => {
    const data = schedule()
    data.raw_tables.RSRC = table('rsrc_id rsrc_short_name rsrc_type unit_id', ['7', 'CREW', 'RT_Labor', '9999'])
    const r = readResources(data).resources.find(r => r.resource.id === '7')?.resource
    expect(r).toMatchObject({ hourly: true, unit: 'h' })
  })

  it('keeps role-only assignments and assignments whose resource row was not exported', () => {
    const data = schedule()
    data.raw_tables.TASKRSRC = table('proj_id task_id rsrc_id role_id rsrc_type remain_qty',
      ['1', '10', '', '42', 'RT_Labor', '12'], ['1', '10', '50', '', 'RT_Equip', '8'])
    expect(readResources(data).byTask.get(10)?.map(a => a.resource)).toEqual([
      expect.objectContaining({ code: '42', name: 'Role 42', unit: 'h' }),
      expect.objectContaining({ id: '50', code: '50', name: 'Resource 50', unit: 'h' }),
    ])
  })
})
