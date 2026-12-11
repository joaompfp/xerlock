// Where the Gantt's overlays land: the reviewer's key dates, periods and text boxes,
// the slip arrows against a compared schedule, and the note callouts. Pure functions of
// the rows and a date→x mapping, so the component only draws what these return.

import type { Activity } from '../types/schedule'
import type { Annotations, NoteStatus, Severity } from './annotations'
import { periodSpan, type Markup, type MarkColor, type TextBox } from './markup'
import { displayEnd } from './p6'
import { finishSlipDays } from './compareChecks'
import { formatDate } from './format'
import type { ActivityRow, Row, ToX } from './ganttRows'

export interface KeyDateMark { id: string; x: number; label: string; color: MarkColor; title: string }
export interface PeriodBand { id: string; x: number; w: number; label: string; color: MarkColor; title: string }

// Days are local midnights: a key date's line sits at the start of its day, and a
// period's band runs to the end of its last day.
const day = (d: string) => d + 'T00:00:00'

/** Key dates inside the drawn timeline. */
export function keyDateMarks(markup: Markup, toX: ToX, totalWidth: number): KeyDateMark[] {
  const out = []
  for (const k of markup.keyDates) {
    const x = toX(day(k.date))
    if (x === null || x < 0 || x > totalWidth) continue
    out.push({ id: k.id, x, label: k.label, color: k.color, title: `${k.label || 'Key date'} — ${formatDate(day(k.date))}` })
  }
  return out
}

/** Periods clipped to the drawn timeline; one entirely outside it is left out. */
export function periodBands(markup: Markup, toX: ToX, dayWidth: number, totalWidth: number): PeriodBand[] {
  const out = []
  for (const p of markup.periods) {
    const { from, to } = periodSpan(p)
    const x0 = toX(day(from))
    const xTo = toX(day(to))
    if (x0 === null || xTo === null) continue
    const x1 = xTo + dayWidth
    const x = Math.max(0, x0)
    const w = Math.min(totalWidth, x1) - x
    if (w <= 0) continue
    out.push({ id: p.id, x, w, label: p.label, color: p.color,
      title: `${p.label || 'Period'} — ${formatDate(day(from))} to ${formatDate(day(to))}` })
  }
  return out
}

/** A text box being dragged: its live position until the drop saves it. */
export interface TextDrag { id: string; x0: number; y0: number; x: number; y: number }

export function placedTextBoxes(texts: TextBox[], toX: ToX, drag: TextDrag | null): (TextBox & { x: number })[] {
  const out = []
  for (const t of texts) {
    const live = drag?.id === t.id ? drag : null
    const x = live ? live.x : toX(t.at)
    if (x === null) continue
    out.push({ ...t, x, y: live ? live.y : t.y })
  }
  return out
}

/** Where a note attaches to its row: the bar's finish end, or the milestone. */
export function calloutAnchorX(row: ActivityRow): number {
  return row.milestone ? row.x + 7 : row.x + row.w
}

export interface SlipArrow { id: number; x1: number; x2: number; y: number; late: boolean }

/** Finish movement against the compared schedule, drawn just under the bar. Only rows
 *  that moved by at least a calendar day, so a steady programme draws nothing. */
export function slipArrows(rows: Row[], baselineByCode: Map<string, Activity>, toX: ToX, rowHeight: number): SlipArrow[] {
  const out = []
  for (const row of rows) {
    if (row.type !== 'activity') continue
    const b = baselineByCode.get(row.activity.task_code)
    const d = b ? finishSlipDays(row.activity, b) : null
    if (!b || !d) continue
    const x1 = toX(displayEnd(b))
    const x2 = toX(displayEnd(row.activity))
    if (x1 === null || x2 === null) continue
    out.push({ id: row.activity.task_id, x1, x2, y: row.index * rowHeight + rowHeight - 2, late: d > 0 })
  }
  return out
}

export interface Callout {
  id: number
  code: string
  note: string
  severity: Severity | null
  status: NoteStatus
  /** The bar's finish end, in timeline coordinates (row centre). */
  ax: number
  ay: number
  dx: number
  dy: number
}

/** A callout being dragged: its offset live until the drop saves it. */
export interface CalloutDrag { id: number; dx0: number; dy0: number; dx: number; dy: number }

/** The open note callouts on these rows. */
export function callouts(rows: Row[], annotations: Annotations, drag: CalloutDrag | null, rowHeight: number): Callout[] {
  const out: Callout[] = []
  for (const row of rows) {
    if (row.type !== 'activity') continue
    const a = annotations[row.activity.task_id]
    if (!a?.callout) continue
    const live = drag?.id === row.activity.task_id ? drag : a.callout
    out.push({
      id: row.activity.task_id, code: row.activity.task_code, note: a.note, severity: a.severity, status: a.status,
      ax: calloutAnchorX(row) + 7, ay: row.index * rowHeight + rowHeight / 2,
      dx: live.dx, dy: live.dy,
    })
  }
  return out
}

/** One label competing for the header's room. */
export interface HeaderLabel { id: string; left: number; width: number }
export interface PlacedLabel { left: number; maxWidth: number; lane: number }

const LABEL_GAP = 4
/** More lanes than this and the header would eat the chart; the rest keep their line and tooltip. */
export const MAX_LABEL_LANES = 3

/** Lays labels out in lanes (rows of labels) so none covers another. `fixed` labels (the
 *  year and month names, the data-date badge) sit in the first lane and never move; each
 *  `movable` one (key dates, periods) starts at its own position in the first lane that is
 *  free there. One that fits in none of MAX_LABEL_LANES is dropped, so a crowded stretch
 *  loses a name (still in the tooltip) rather than showing a smear. */
export function layoutHeaderLabels(fixed: HeaderLabel[], movable: HeaderLabel[]): { placed: Map<string, PlacedLabel>; lanes: number } {
  const lanes: [number, number][][] = Array.from({ length: MAX_LABEL_LANES }, () => [])
  for (const f of fixed) lanes[0].push([f.left, f.left + f.width])
  const clear = (lane: [number, number][], a: number, b: number) =>
    lane.every(([x, y]) => b + LABEL_GAP <= x || a >= y + LABEL_GAP)
  const placed = new Map<string, PlacedLabel>()
  let used = 1
  for (const l of [...movable].sort((a, b) => a.left - b.left)) {
    const lane = lanes.findIndex(ln => clear(ln, l.left, l.left + l.width))
    if (lane < 0) continue
    lanes[lane].push([l.left, l.left + l.width])
    placed.set(l.id, { left: l.left, maxWidth: l.width, lane })
    used = Math.max(used, lane + 1)
  }
  return { placed, lanes: used }
}

/** Rough drawn width of a 10px bold label plus its padding, capped like the CSS. */
export const labelWidth = (text: string) => Math.min(160, text.length * 6.4 + 14)
