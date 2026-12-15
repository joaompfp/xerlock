import { statusLabel, formatDate, formatFloat } from './format'
import { SEVERITY_LABELS } from './annotations'
import { relTypeLabel, displayStart, displayEnd } from './p6'
import { provenanceText, type Annotation, type Annotations, type UnmatchedNote } from './annotations'
import type { Activity, Schedule, WbsNode } from '../types/schedule'
import type { WhatIfResult } from './scenario'
import { provenanceStatement } from './recalcMode'
import type { Workbook, Worksheet, Column } from 'exceljs'

type WbsLevelsMap = Map<number, string[]>

const REPORT_SEVERITY_ORDER: readonly string[] = ['logic', 'risk', 'query']
const SEVERITY_FILL: Record<string, string> = { logic: 'FFF8E3E1', risk: 'FFF6ECD2', query: 'FFDCE6F0' }
const CLOSED_FILL = 'FFE1EBE4'

/** Report order: open notes first, worst severity first; closed notes last; then by activity code. */
export function reportRowOrder(a: { ann: Annotation; code: string }, b: { ann: Annotation; code: string }): number {
  const closed = Number(a.ann.status === 'closed') - Number(b.ann.status === 'closed')
  if (closed) return closed
  const oa = REPORT_SEVERITY_ORDER.indexOf(a.ann.severity ?? '')
  const ob = REPORT_SEVERITY_ORDER.indexOf(b.ann.severity ?? '')
  if (oa !== ob) return (oa === -1 ? 99 : oa) - (ob === -1 ? 99 : ob)
  return a.code.localeCompare(b.code)
}

const HEADER_FILL = 'FF2F5496'
const CRITICAL_FONT = 'FFC0392B'

const RELATIONSHIP_COLUMNS: Partial<Column>[] = [
  { header: 'Predecessor ID', key: 'pred_code', width: 14 },
  { header: 'Predecessor Name', key: 'pred_name', width: 38 },
  { header: 'Type', key: 'type', width: 8 },
  { header: 'Lag (d)', key: 'lag_d', width: 8 },
  { header: 'Successor ID', key: 'succ_code', width: 14 },
  { header: 'Successor Name', key: 'succ_name', width: 38 },
]

function round1(n: number | null | undefined): number {
  if (n == null) return 0
  return Math.round(n * 10) / 10
}

// total_float_hrs is null when P6 didn't compute a float (typically completed
// activities) — must not export as "0", which reads as zero float / critical.
function floatDays(hrs: number | null | undefined, hrsPerDay = 8): number | '' {
  return hrs == null ? '' : round1(hrs / (hrsPerDay || 8))
}

/**
 * XER timestamps are wall-clock strings ("2026-08-09 08:00") with no timezone. Parsing
 * them with `new Date(str)` interprets them in the browser's LOCAL zone, and ExcelJS then
 * serializes via UTC — so any date on the other side of a DST change from "now" shifts by
 * an hour (and a midnight timestamp shifts to the previous day). Building the Date from
 * UTC components keeps the wall-clock time intact end-to-end.
 */
function toDate(d: string | null | undefined): Date | null {
  if (!d) return null
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(d)
  if (m) return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]))
  const dt = new Date(d)
  return isNaN(dt.getTime()) ? null : dt
}

function slug(s: string | null | undefined): string {
  return (s || 'schedule').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '')
}

/**
 * wbs_id -> [level1Label, level2Label, ...], built from the nested wbs_tree.
 * The root node (the project itself) is excluded since it's identical for every
 * activity and just adds noise; it still gets its own fallback entry (its own
 * label as a single-element array) in case an activity is assigned directly to it.
 */
function buildWbsLevelsMap(wbsTree: WbsNode[] | null | undefined): WbsLevelsMap {
  const map: WbsLevelsMap = new Map()
  function walk(node: WbsNode, trail: string[], isRoot: boolean): void {
    const label = node.wbs_short_name ? `${node.wbs_short_name} ${node.wbs_name}` : node.wbs_name
    const levels = isRoot ? [] : [...trail, label]
    map.set(node.wbs_id, levels.length ? levels : [label])
    for (const child of node.children || []) walk(child, levels, false)
  }
  for (const root of wbsTree || []) walk(root, [], true)
  return map
}

function maxWbsDepth(wbsLevelsMap: WbsLevelsMap): number {
  let max = 1
  for (const levels of wbsLevelsMap.values()) {
    if (levels.length > max) max = levels.length
  }
  return max
}

function wbsLevelColumns(maxDepth: number, widthPerLevel = 22): Partial<Column>[] {
  return Array.from({ length: maxDepth }, (_, i) => ({
    header: `WBS Level ${i + 1}`,
    key: `wbs_l${i + 1}`,
    width: widthPerLevel,
  }))
}

function wbsLevelValues(wbsLevelsMap: WbsLevelsMap, wbsId: number, maxDepth: number): Record<string, string> {
  const levels = wbsLevelsMap.get(wbsId) || []
  const out: Record<string, string> = {}
  for (let i = 0; i < maxDepth; i++) out[`wbs_l${i + 1}`] = levels[i] || ''
  return out
}

function styleHeaderRow(ws: Worksheet): void {
  const row = ws.getRow(1)
  row.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } }
    cell.alignment = { vertical: 'middle' }
  })
  ws.views = [{ state: 'frozen', ySplit: 1 }]
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: ws.columns.length } }
}

/** A sheet that says, in words, whose values the workbook holds: present only when they are XERlock's. */
function addProvenanceSheet(wb: Workbook, data: Schedule): void {
  const lines = provenanceStatement(data.project)
  if (!lines.length) return
  const ws = wb.addWorksheet('Provenance')
  ws.columns = [{ header: 'Where these values come from', key: 'line', width: 120 }]
  lines.forEach(l => ws.addRow({ line: l }))
  styleHeaderRow(ws)
}

function addActivitiesSheet(
  wb: Workbook,
  activities: Activity[],
  wbsLevelsMap: WbsLevelsMap,
  maxDepth: number,
  sheetName: string,
): Worksheet {
  const ws = wb.addWorksheet(sheetName)
  const recalculated = activities.some(a => a.recalc)
  ws.columns = [
    { header: 'Activity ID', key: 'task_code', width: 14 },
    { header: 'Activity Name', key: 'task_name', width: 44 },
    ...wbsLevelColumns(maxDepth),
    { header: 'Status', key: 'status_label', width: 12 },
    // Value is already 0-100 (not a 0-1 fraction), so a literal "%" suffix reads
    // correctly at a glance without Excel's percent format re-scaling it.
    { header: '% Complete', key: 'pct_complete', width: 10, style: { numFmt: '0"%"' } },
    { header: 'Orig. Duration (d)', key: 'duration_d', width: 10 },
    { header: 'Start', key: 'early_start', width: 12, style: { numFmt: 'dd-mmm-yy' } },
    { header: 'Finish', key: 'early_end', width: 12, style: { numFmt: 'dd-mmm-yy' } },
    { header: 'Total Float (d)', key: 'total_float_d', width: 11 },
    { header: 'Free Float (d)', key: 'free_float_d', width: 11 },
    { header: 'Calendar', key: 'calendar', width: 16 },
    { header: 'Critical', key: 'critical_label', width: 9 },
    ...(recalculated ? [{ header: 'Dates from', key: 'source', width: 34 }] : []),
  ]
  activities.forEach(a => {
    ws.addRow({
      task_code: a.task_code,
      task_name: a.task_name,
      ...wbsLevelValues(wbsLevelsMap, a.wbs_id, maxDepth),
      status_label: statusLabel(a.status),
      pct_complete: a.pct_complete,
      duration_d: round1(a.duration_hrs / (a.calendar_hrs_per_day || 8)),
      early_start: toDate(displayStart(a)),
      early_end: toDate(displayEnd(a)),
      total_float_d: floatDays(a.total_float_hrs, a.calendar_hrs_per_day),
      free_float_d: round1(a.free_float_hrs / (a.calendar_hrs_per_day || 8)),
      calendar: a.calendar || '',
      critical_label: a.is_critical ? 'Yes' : '',
      source: a.recalc ? 'Recalculated by XERlock, not P6' : 'The file',
    })
  })
  styleHeaderRow(ws)
  activities.forEach((a, i) => {
    if (!a.is_critical) return
    ws.getRow(i + 2).eachCell(cell => {
      cell.font = { ...(cell.font || {}), color: { argb: CRITICAL_FONT } }
    })
  })
  return ws
}

function addRelationshipsSheet(wb: Workbook, activities: Activity[], actLookup: Map<number, Activity>, sheetName: string): Worksheet {
  const ws = wb.addWorksheet(sheetName)
  ws.columns = RELATIONSHIP_COLUMNS
  const seen = new Set<string>()
  activities.forEach(a => {
    ;(a.predecessors || []).forEach(p => {
      const key = `${p.task_id}->${a.task_id}:${p.type}`
      if (seen.has(key)) return
      seen.add(key)
      const pa = actLookup.get(p.task_id)
      ws.addRow({
        pred_code: pa ? pa.task_code : String(p.task_id),
        pred_name: pa ? pa.task_name : '',
        type: relTypeLabel(p.type),
        lag_d: round1(p.lag_hrs / (a.calendar_hrs_per_day || 8)),
        succ_code: a.task_code,
        succ_name: a.task_name,
      })
    })
  })
  styleHeaderRow(ws)
  return ws
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** A JSON file (the criteria profile, the review document), indented so it diffs. */
export function downloadJson(value: unknown, filename: string): void {
  triggerDownload(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }), filename)
}

async function downloadWorkbook(wb: Workbook, filename: string): Promise<void> {
  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
  triggerDownload(blob, filename)
}

async function newWorkbook(): Promise<Workbook> {
  // Lazy-loaded: ExcelJS is only needed when an .xlsx export is actually triggered,
  // so it shouldn't bloat the initial page bundle.
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  wb.creator = 'XERlock'
  wb.created = new Date()
  return wb
}

/**
 * Single P6-style workbook: Activities (all), Critical Path (subset), Relationships (all).
 * One file covers both the full programme and the critical-path view, since a critical
 * path is just a filtered slice of the same activity/relationship data.
 */
export async function exportWorkbook(data: Schedule): Promise<void> {
  const wb = await newWorkbook()
  const wbsLevelsMap = buildWbsLevelsMap(data.wbs_tree)
  const maxDepth = maxWbsDepth(wbsLevelsMap)
  const actLookup = new Map(data.activities.map(a => [a.task_id, a]))
  const critical = data.activities.filter(a => a.is_critical)

  addActivitiesSheet(wb, data.activities, wbsLevelsMap, maxDepth, 'Activities')
  addActivitiesSheet(wb, critical, wbsLevelsMap, maxDepth, 'Critical Path')
  addRelationshipsSheet(wb, data.activities, actLookup, 'Relationships')
  addProvenanceSheet(wb, data)

  await downloadWorkbook(wb, `${slug(data.project.proj_short_name)}-schedule.xlsx`)
}

/**
 * A reviewer's working notes — every annotated activity, grouped by severity
 * (open notes first, Logic Issue / Risk / Query, closed notes last), with the underlying
 * schedule data (dates, float, WBS) alongside the note so the report stands
 * on its own without needing the app open.
 */
export async function exportReviewReport(data: Schedule, annotations: Annotations, unmatched: UnmatchedNote[] = []): Promise<void> {
  const wb = await newWorkbook()
  const actLookup = new Map(data.activities.map(a => [a.task_id, a]))
  const wbsLevelsMap = buildWbsLevelsMap(data.wbs_tree)
  const recalculated = !!data.project.recalculated_by

  const ws = wb.addWorksheet('Review Report')
  ws.columns = [
    { header: 'Severity', key: 'severity', width: 13 },
    { header: 'Activity ID', key: 'task_code', width: 14 },
    { header: 'Activity Name', key: 'task_name', width: 42 },
    { header: 'WBS Path', key: 'wbs_path', width: 40 },
    { header: 'Start', key: 'early_start', width: 12, style: { numFmt: 'dd-mmm-yy' } },
    { header: 'Finish', key: 'early_end', width: 12, style: { numFmt: 'dd-mmm-yy' } },
    { header: 'Float (d)', key: 'float_d', width: 9 },
    // wrapText so a long note breaks across lines instead of clipping against the
    // adjacent "Last updated" column, which always has content next to it.
    { header: 'Note', key: 'note', width: 60, style: { alignment: { wrapText: true, vertical: 'top' } } },
    { header: 'Last updated', key: 'updated', width: 16, style: { numFmt: 'dd-mmm-yy hh:mm' } },
    // Added in 1.17: appended, so every column a macro or lookup already relies on keeps its position.
    { header: 'Status', key: 'status', width: 9 },
    { header: 'Raised / closed in', key: 'provenance', width: 44 },
    ...(recalculated ? [{ header: 'Dates from', key: 'source', width: 34 }] : []),
  ]

  ws.mergeCells('A1:K1')
  ws.getCell('A1').value = `Review Report — ${data.project.proj_short_name}`
  ws.getCell('A1').font = { bold: true, size: 14 }
  ws.mergeCells('A2:K2')
  ws.getCell('A2').value =
    `${data.project.total_activities} activities · data date ${data.project.data_date ? formatDate(data.project.data_date) : 'unknown'} · ` +
    `${Object.keys(annotations).length} annotated activities (${Object.values(annotations).filter(a => a.status === 'open').length} open), ${unmatched.length} unmatched notes, generated ${new Date().toLocaleString('en-GB')}`
  ws.getCell('A2').font = { italic: true, color: { argb: 'FF6B7280' } }
  ws.addRow([])
  if (recalculated) {
    ws.mergeCells('A3:K3')
    ws.getCell('A3').value = provenanceStatement(data.project).slice(0, 2).join(' ')
    ws.getCell('A3').font = { bold: true, color: { argb: 'FF1D4ED8' } }
  }

  const headerRowNum = 4
  ws.spliceRows(headerRowNum, 0, ws.columns.map(c => c.header))
  const headerRow = ws.getRow(headerRowNum)
  headerRow.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } }
  })
  ws.views = [{ state: 'frozen', ySplit: headerRowNum }]

  const entries = Object.entries(annotations)
    .map(([taskId, ann]) => ({ activity: actLookup.get(Number(taskId)), ann }))
    .filter((e): e is { activity: Activity; ann: Annotation } => !!e.activity)
    .sort((a, b) => reportRowOrder({ ann: a.ann, code: a.activity.task_code }, { ann: b.ann, code: b.activity.task_code }))

  entries.forEach(({ activity: a, ann }) => {
    const row = ws.addRow({
      severity: SEVERITY_LABELS[ann.severity ?? ''] || '—',
      status: ann.status === 'closed' ? 'Closed' : 'Open',
      provenance: provenanceText(ann),
      task_code: a.task_code,
      task_name: a.task_name,
      wbs_path: a.wbs_path || (wbsLevelsMap.get(a.wbs_id) || []).join(' / '),
      early_start: toDate(displayStart(a)),
      early_end: toDate(displayEnd(a)),
      float_d: floatDays(a.total_float_hrs, a.calendar_hrs_per_day),
      note: ann.note || '',
      updated: ann.updatedAt ? new Date(ann.updatedAt) : null,
      source: a.recalc ? 'Recalculated by XERlock, not P6' : 'The file',
    })
    const fill = ann.status === 'closed' ? CLOSED_FILL : SEVERITY_FILL[ann.severity ?? '']
    if (fill) {
      row.getCell('severity').fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } }
    }
  })
  ws.autoFilter = { from: { row: headerRowNum, column: 1 }, to: { row: headerRowNum, column: ws.columns.length } }

  if (unmatched.length) {
    const us = wb.addWorksheet('Unmatched notes')
    us.columns = [
      { header: 'Activity ID (not in this file)', key: 'code', width: 28 },
      { header: 'Severity', key: 'severity', width: 13 },
      { header: 'Status', key: 'status', width: 9 },
      { header: 'Note', key: 'note', width: 60, style: { alignment: { wrapText: true, vertical: 'top' } } },
      { header: 'Raised / closed in', key: 'provenance', width: 44 },
    ]
    us.getRow(1).font = { bold: true }
    for (const u of unmatched) {
      us.addRow({ code: u.code, severity: SEVERITY_LABELS[u.severity ?? ''] || '—', status: u.status === 'closed' ? 'Closed' : 'Open', note: u.note, provenance: provenanceText(u) })
    }
  }

  await downloadWorkbook(wb, `${slug(data.project.proj_short_name)}-review-report.xlsx`)
}

/**
 * Plain-text rendering of a single activity's review note — the shareable unit when a
 * reviewer wants to paste or send one finding, rather than the whole Review Report.
 */
function formatNoteText(projectName: string | null | undefined, activity: Activity, annotation: Annotation): string {
  const lines = [
    'XERlock — Review Note',
    projectName ? `Project: ${projectName}` : null,
    `Activity: ${activity.task_code} — ${activity.task_name}`,
    activity.wbs_path ? `WBS: ${activity.wbs_path}` : null,
    `Severity: ${SEVERITY_LABELS[annotation.severity ?? ''] || '—'}`,
    `Status: ${annotation.status === 'closed' ? 'Closed' : 'Open'} (${provenanceText(annotation)})`,
    `Dates: ${formatDate(displayStart(activity))} → ${formatDate(displayEnd(activity))} · Float: ${formatFloat(activity.total_float_hrs, activity.calendar_hrs_per_day)}`,
    annotation.updatedAt ? `Logged: ${new Date(annotation.updatedAt).toLocaleString('en-GB')}` : null,
    '',
    annotation.note || '(no note text — severity flag only)',
  ]
  return lines.filter(l => l !== null).join('\n')
}

/** Copies one activity's note to the clipboard as plain text. Resolves false if the
 * Clipboard API is unavailable or blocked (e.g. insecure context) — caller shows an
 * error rather than silently failing. */
export async function copyNoteToClipboard(
  projectName: string | null | undefined,
  activity: Activity,
  annotation: Annotation,
): Promise<boolean> {
  const text = formatNoteText(projectName, activity, annotation)
  if (!navigator.clipboard) return false
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

/** Downloads one activity's note as a standalone .txt file. */
export function exportNoteTxt(projectName: string | null | undefined, activity: Activity, annotation: Annotation): void {
  const text = formatNoteText(projectName, activity, annotation)
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8;' })
  triggerDownload(blob, `${slug(activity.task_code)}-note.txt`)
}

function csvEscape(v: unknown): string {
  const s = String(v ?? '')
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"'
  return s
}

function downloadCsv(rows: unknown[][], filename: string): void {
  const csv = rows.map(r => r.map(csvEscape).join(',')).join('\r\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' })
  triggerDownload(blob, filename)
}

/** CSV export of an activity list (used for both "all activities" and any filtered view). */
/** The columns that say where an activity's dates came from, and what the file stored where they were replaced. */
function provenanceCells(a: Activity, version: string): (string | number)[] {
  if (!a.recalc) return ['The file', '', '', '']
  const st = a.recalc.stored
  return [`Recalculated by XERlock v${version}, not by P6`, st.early_start?.slice(0, 10) ?? '', st.early_end?.slice(0, 10) ?? '', floatDays(st.total_float_hrs, a.calendar_hrs_per_day)]
}

export function exportActivitiesCsv(data: Schedule, activities: Activity[], filename?: string): void {
  const wbsLevelsMap = buildWbsLevelsMap(data.wbs_tree)
  const maxDepth = maxWbsDepth(wbsLevelsMap)
  const wbsHeaders = Array.from({ length: maxDepth }, (_, i) => `WBS Level ${i + 1}`)
  const headers = [
    'Activity ID', 'Activity Name', ...wbsHeaders, 'Status', '% Complete',
    'Orig. Duration (d)', 'Start', 'Finish', 'Total Float (d)', 'Free Float (d)',
    'Calendar', 'Critical',
  ]
  // A report must never present XERlock's recalculated dates as if they were the file's.
  const by = data.project.recalculated_by
  if (by) headers.push('Dates from', "File's Start", "File's Finish", "File's Total Float (d)")
  const rows = activities.map(a => {
    const levels = wbsLevelsMap.get(a.wbs_id) || []
    const wbsCells = Array.from({ length: maxDepth }, (_, i) => levels[i] || '')
    return [
      a.task_code,
      a.task_name,
      ...wbsCells,
      statusLabel(a.status),
      a.pct_complete,
      round1(a.duration_hrs / (a.calendar_hrs_per_day || 8)),
      displayStart(a)?.slice(0, 10) ?? '',
      displayEnd(a)?.slice(0, 10) ?? '',
      floatDays(a.total_float_hrs, a.calendar_hrs_per_day),
      round1(a.free_float_hrs / (a.calendar_hrs_per_day || 8)),
      a.calendar || '',
      a.is_critical ? 'Yes' : '',
      ...(by ? provenanceCells(a, by.engine_version) : []),
    ]
  })
  downloadCsv([headers, ...rows], filename || `${slug(data.project.proj_short_name)}-activities.csv`)
}

/**
 * The what-if comparison: the two finishes and every activity the proposed changes
 * moved, as a workbook. This is the export the read-only promise allows — a delta
 * against the file, never a schedule anyone could mistake for the programme.
 */
export async function exportWhatIfComparison(data: Schedule, result: WhatIfResult): Promise<void> {
  const wb = await newWorkbook()
  const byId = new Map(data.activities.map(a => [a.task_id, a]))
  const perDay = (taskId: number) => byId.get(taskId)?.calendar_hrs_per_day || 8
  const days = (hrs: number | null, taskId: number | null): number | '' =>
    hrs == null || taskId == null ? '' : round1(hrs / perDay(taskId))

  const ws = wb.addWorksheet('What-if')
  ws.columns = [
    { header: 'Item', key: 'item', width: 34 },
    { header: 'Value', key: 'value', width: 78, style: { alignment: { wrapText: true, vertical: 'top' } } },
  ]
  ws.addRow({ item: 'Project', value: data.project.proj_short_name })
  ws.addRow({ item: 'Data date', value: toDate(data.project.data_date) })
  ws.addRow({ item: 'Baseline finish', value: toDate(result.baseline.finish) })
  ws.addRow({ item: 'Scenario finish', value: toDate(result.scenario.finish) })
  ws.addRow({ item: 'Finish delta (working days)', value: result.finish_delta_days ?? '' })
  ws.addRow({ item: 'Critical activities', value: `${result.baseline.critical_count} -> ${result.scenario.critical_count} (${result.scenario.critical_basis})` })
  ws.addRow({ item: 'Newly critical', value: result.newly_critical.join(', ') || '—' })
  ws.addRow({ item: 'No longer critical', value: result.left_critical.join(', ') || '—' })
  ws.addRow({ item: 'Changes applied on the copy', value: result.applied.map(a => `${a.task_code}: ${a.detail}`).join('\n') })
  ws.addRow({ item: 'Activities changed', value: result.changed_count })
  ws.addRow({ item: 'Baseline', value: result.basis === 'recalculated' ? "XERlock's recalculation of the file, not P6's stored dates (nothing was checked against them)" : "The file's own dates, reproduced by the rebuild" })
  provenanceStatement(data.project).forEach((line, i) => ws.addRow({ item: i === 0 ? 'Provenance' : '', value: line }))
  ws.addRow({ item: 'Rebuild check', value: result.basis === 'recalculated' ? 'not applicable: the baseline is a recalculation' : `${result.self_check.compared} unstarted activities' stored dates reproduced` })
  ws.addRow({ item: 'Generated', value: new Date() })
  ws.getRow(1).eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_FILL } }
  })
  ws.getRow(3).getCell(2).numFmt = 'dd-mmm-yy'
  ws.getRow(4).getCell(2).numFmt = 'dd-mmm-yy'
  ws.getRow(ws.rowCount).getCell(2).numFmt = 'dd-mmm-yy hh:mm'

  const cs = wb.addWorksheet('Changed activities')
  cs.columns = [
    { header: 'Activity ID', key: 'task_code', width: 14 },
    { header: 'Activity Name', key: 'task_name', width: 42 },
    { header: 'Start before', key: 'es_before', width: 12, style: { numFmt: 'dd-mmm-yy' } },
    { header: 'Start after', key: 'es_after', width: 12, style: { numFmt: 'dd-mmm-yy' } },
    { header: 'Finish before', key: 'ef_before', width: 12, style: { numFmt: 'dd-mmm-yy' } },
    { header: 'Finish after', key: 'ef_after', width: 12, style: { numFmt: 'dd-mmm-yy' } },
    { header: 'Float before (d)', key: 'tf_before', width: 11 },
    { header: 'Float after (d)', key: 'tf_after', width: 11 },
    { header: 'Delta start (d)', key: 'es_delta', width: 11 },
    { header: 'Critical change', key: 'critical', width: 16 },
  ]
  for (const c of result.changed) {
    cs.addRow({
      task_code: c.task_code,
      task_name: c.task_name,
      es_before: toDate(c.es_before),
      es_after: toDate(c.es_after),
      ef_before: toDate(c.ef_before),
      ef_after: toDate(c.ef_after),
      tf_before: floatDays(c.tf_before, perDay(c.task_id)),
      tf_after: floatDays(c.tf_after, perDay(c.task_id)),
      es_delta: days(c.es_delta_hrs, c.task_id),
      critical: c.newly_critical ? 'Newly critical' : c.left_critical ? 'No longer critical' : '',
    })
  }
  styleHeaderRow(cs)

  if (result.added?.length) {
    // The proposed activities are not in the file: their own sheet, so no row of "Changed activities" can be mistaken for one.
    const defaultPerDay = data.calendars.find(c => c.default_flag)?.day_hr_cnt || 8
    const ps = wb.addWorksheet('Proposed activities')
    ps.columns = [
      { header: 'Activity ID', key: 'task_code', width: 14 },
      { header: 'Activity Name', key: 'task_name', width: 42 },
      { header: 'Start', key: 'es', width: 12, style: { numFmt: 'dd-mmm-yy' } },
      { header: 'Finish', key: 'ef', width: 12, style: { numFmt: 'dd-mmm-yy' } },
      { header: 'Float (d)', key: 'tf', width: 11 },
      { header: 'Critical', key: 'critical', width: 10 },
      { header: 'Basis', key: 'basis', width: 70, style: { alignment: { wrapText: true, vertical: 'top' } } },
    ]
    for (const a of result.added) {
      ps.addRow({
        task_code: a.task_code, task_name: a.task_name, es: toDate(a.es), ef: toDate(a.ef),
        tf: floatDays(a.tf, defaultPerDay), critical: a.critical ? 'yes' : '',
        basis: 'Proposed: not in the file. Scheduled by the engine on the project default calendar, with no constraint, resource or progress.',
      })
    }
    styleHeaderRow(ps)
  }

  await downloadWorkbook(wb, `${slug(data.project.proj_short_name)}-what-if.xlsx`)
}
