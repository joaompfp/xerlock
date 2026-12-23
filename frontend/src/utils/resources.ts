import type { InjectionKey } from 'vue'
import type { RawTable, Schedule } from '../types/schedule'

export const MEASURES = ['planned', 'actual', 'remaining'] as const
export type ResourceMeasure = typeof MEASURES[number]
export type Quantities = Record<ResourceMeasure, number | null>
type DateWindow = [string | null, string | null]

export interface Resource {
  id: string
  code: string
  name: string
  type: string
  unit: string | null
  hourly: boolean
}

export interface ResourceAssignment {
  resource: Resource
  calendarId: string
  complete: boolean
  quantities: Quantities
  windows: Record<ResourceMeasure, DateWindow>
}

export const resourceAssignmentsKey: InjectionKey<(taskId: number) => ResourceAssignment[]> = Symbol('resourceAssignments')

export interface ResourceSummary {
  resource: Resource
  assignments: ResourceAssignment[]
  total: Quantities
  status: 'Unassigned' | 'Assigned, no load' | 'Quantities unavailable' | 'Loaded'
}

export interface ResourceLimit { effective: string; maximum: number | null }
export interface ResourceCapacityDefinition { calendarId: string; limits: ResourceLimit[] }

export interface ResourceData {
  projectCalendarId: string
  capacity: Map<string, ResourceCapacityDefinition>
  capacityPartial: boolean
  resources: ResourceSummary[]
  byTask: Map<number, ResourceAssignment[]>
  partial: boolean
  unmatched: number
  invalidQuantities: number
  unavailable: 'format' | 'omitted' | null
}

type Cell = (field: string) => string
function* records(table?: RawTable): Generator<Cell> {
  if (!table) return
  const cols = new Map(table.fields.map((name, i) => [name, i]))
  for (const row of table.rows) yield field => row[cols.get(field) ?? -1]?.trim() ?? ''
}

const resourceTypes = new Map([['RT_Labor', 'Labour'], ['RT_Equip', 'Equipment'], ['RT_Nonlabor', 'Non-labour'], ['RT_Mat', 'Material']])
function resource(id: string, code: string, name: string, kind: string, unit: string | null): Resource {
  const timeType = kind === 'RT_Labor' || kind === 'RT_Equip' || kind === 'RT_Nonlabor'
  const unitKey = unit?.replace(/[\s._-]/g, '')
  const hourly = timeType && (!unitKey || /^(h|hrs?|hours?|mhs?|manhours?|personhours?)$/i.test(unitKey))
  return { id, code, name, type: resourceTypes.get(kind) ?? (kind || 'Unknown'), unit: hourly ? 'h' : unit, hourly }
}

export const isLabour = (r: Resource): boolean => r.hourly && r.type === 'Labour'

function xerNumber(value: string): number | null {
  const n = Number(value)
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) && Math.abs(n) <= Number.MAX_SAFE_INTEGER ? n : null
}

function summarize(r: Resource, assignments: ResourceAssignment[]): ResourceSummary {
  const total: Quantities = { planned: null, actual: null, remaining: null }
  let loaded = false
  for (const a of assignments) for (const key of MEASURES) {
    const n = a.quantities[key]
    if (n == null) continue
    total[key] = (total[key] ?? 0) + n
    if (n !== 0) loaded = true
  }
  const status = !assignments.length ? 'Unassigned' : loaded ? 'Loaded'
    : MEASURES.every(k => total[k] == null) ? 'Quantities unavailable' : 'Assigned, no load'
  return { resource: r, assignments, total, status }
}

/** Join the stored XER tables to the selected project's activities. RSRC is a catalogue:
 * resources with no work in this project stay visible, with no quantities inferred. */
export function readResources(data: Schedule & { raw_tables_omitted?: boolean }): ResourceData {
  const result: ResourceData = {
    resources: [], byTask: new Map(), projectCalendarId: '', capacity: new Map(), capacityPartial: false,
    partial: false, unmatched: 0, invalidQuantities: 0,
    unavailable: data.project.source_format && data.project.source_format !== 'xer' ? 'format'
      : data.raw_tables_omitted ? 'omitted' : null,
  }
  if (result.unavailable) return result
  const raw = data.raw_tables ?? {}
  result.partial = ['TASK', 'TASKRSRC', 'RSRC', 'UMEASURE', 'CALENDAR'].some(t => !!raw[t]?.truncated)
  const proj = data.project.proj_id == null ? '' : String(data.project.proj_id)
  let defaultCal = ''
  for (const row of records(raw.PROJECT)) {
    if (row('proj_id') === proj) { defaultCal = row('clndr_id'); break }
  }

  result.projectCalendarId = defaultCal
  result.capacityPartial = !!raw.RSRCRATE?.truncated

  const units = new Map(Array.from(records(raw.UMEASURE), r => [r('unit_id'), r('unit_abbrev') || r('unit_name')]))
  const catalogue = new Map<string, Resource>()
  for (const r of records(raw.RSRC)) {
    const id = r('rsrc_id')
    if (!id) continue
    const code = r('rsrc_short_name') || id
    catalogue.set(id, resource(id, code, r('rsrc_name') || code, r('rsrc_type'), units.get(r('unit_id')) || null))
    result.capacity.set(id, { calendarId: r('clndr_id'), limits: [] })
  }
  // A truncated rate table could hide an effective change. Keep manual limits available, but don't infer a file basis.
  if (!result.capacityPartial) for (const row of records(raw.RSRCRATE)) {
    const definition = result.capacity.get(row('rsrc_id'))
    if (!definition) continue
    const n = xerNumber(row('max_qty_per_hr'))
    definition.limits.push({ effective: row('start_date'), maximum: !row('shift_period_id') && n != null && n >= 0 ? n : null })
  }
  for (const definition of result.capacity.values()) definition.limits.sort((a, b) => a.effective.localeCompare(b.effective))

  const byResource = new Map<string, ResourceAssignment[]>()
  const activities = new Map(data.activities.map(a => [a.task_id, a]))
  const taskDates = new Map<number, Cell>()
  if (raw.TASKRSRC?.rows.length) for (const row of records(raw.TASK)) {
    if (row('proj_id') === proj || !proj) taskDates.set(Number(row('task_id')), row)
  }
  function quantity(value: string): number | null {
    if (!value) return null
    const n = xerNumber(value)
    if (n == null) result.invalidQuantities++
    return n
  }
  for (const row of records(raw.TASKRSRC)) {
    const project = row('proj_id')
    if (project && proj && project !== proj) continue
    const tid = row('task_id') ? Number(row('task_id')) : NaN
    const a = activities.get(tid)
    if (!a) {
      if (project || (data.project.projects_in_file?.length ?? 0) <= 1) result.unmatched++
      continue
    }
    const rid = row('rsrc_id'), role = row('role_id')
    const id = rid || (role ? `role:${role}` : 'unspecified')
    let r = catalogue.get(id)
    if (!r) {
      r = resource(id, rid || role || 'Unspecified', rid ? `Resource ${rid}` : role ? `Role ${role}` : 'Unspecified resource', row('rsrc_type'), null)
      catalogue.set(id, r)
    }
    const act = row('act_reg_qty'), ot = row('act_ot_qty')
    const regular = quantity(act), overtime = quantity(ot)
    const actual = (act && regular == null) || (ot && overtime == null) || (regular == null && overtime == null)
      ? null : (regular ?? 0) + (overtime ?? 0)
    const task = taskDates.get(tid)
    const assignment: ResourceAssignment = {
      resource: r, calendarId: a.clndr_id || defaultCal, complete: a.status === 'TK_Complete',
      quantities: { planned: quantity(row('target_qty')), actual, remaining: quantity(row('remain_qty')) },
      windows: {
        planned: [row('target_start_date') || a.target_start, row('target_end_date') || a.target_end],
        actual: [row('act_start_date') || a.act_start, row('act_end_date') || a.act_end],
        remaining: [row('restart_date') || task?.('restart_date') || a.resume_date || a.early_start,
          row('reend_date') || task?.('reend_date') || a.early_end],
      },
    }
    if (!byResource.has(id)) byResource.set(id, [])
    byResource.get(id)!.push(assignment)
    if (!result.byTask.has(tid)) result.byTask.set(tid, [])
    result.byTask.get(tid)!.push(assignment)
  }
  result.resources = [...catalogue.values()].map(r => summarize(r, byResource.get(r.id) ?? []))
    .sort((a, b) => a.resource.code.localeCompare(b.resource.code) || a.resource.id.localeCompare(b.resource.id))
  return result
}

const quantityFormat = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 })
export function formatQuantity(value: number | null | undefined): string {
  return value == null ? '--' : quantityFormat.format(value)
}
