// Laying the critical-path network out on a canvas: activities in columns by rank (their depth along
// the logic), the columns wrapped into rows like a snake so a long chain reads in a window, same-rank
// activities stacked, and each relationship a curve from the side a row reads towards to the side the
// next reads in from. Pure: the view hands in what is visible and how wide the canvas is.

import type { Activity } from '../types/schedule'
import { formatDate, formatDateRange, formatDateShort, formatHours, formatLag, isMilestone } from './format'
import { displayEnd, displayStart, relTypeLabel } from './p6'
import { valueIsRecalculated } from './recalcMode'

/** A visible activity's column along the logic, and its place within that column. */
export interface RankedNode { id: number; a: Activity; rank: number; order: number }

export const NODE_WIDTH = 236
export const NODE_HEIGHT = 56
export const RANK_GAP_X = 50 // column gap in our own wrapped grid
export const STACK_GAP_Y = 14 // gap between same-rank siblings stacked in one column
export const ROW_GAP_Y = 46 // gap between wrapped rows
export const CANVAS_PADDING = 30

export interface Point { x: number; y: number }

export interface GraphNode {
  id: number
  x: number
  y: number
  row: number
  dir: number // 1 = row reads left-to-right, -1 = right-to-left
  width: number
  height: number
  code: string
  name: string
  milestone: boolean
  critical: boolean
  nearCritical: boolean
  negativeFloat: boolean
  /** The dates and float are XERlock's recalculation, not the file's (utils/recalcMode.ts). */
  recalculated: boolean
  /** ...and the file's stored value was wrong. */
  recalcDiffers: boolean
  floatHrs: number | null
  durationLabel: string
  rank: number | null
  floatDaysLabel: string
  dateRangeLabel: string
  /** The two ends of the range apart, each with whether it is the recalculation's (an actual date is the file's); the end is empty when the range is one day. */
  startLabel: string
  endLabel: string
  startRecalc: boolean
  endRecalc: boolean
  fullRangeLabel: string
  hiddenCount: number
}

export interface EdgeMeta {
  id: string
  from: number
  to: number
  type: string
  lagHrs: number
}

export interface GraphEdge extends EdgeMeta {
  path: string
  /** Bounding box of the curve (its ends and control points), to tell if it is in view. */
  x0: number
  x1: number
  y0: number
  y1: number
  mx: number
  my: number
  label: string
  criticalEdge: boolean
}

export interface GraphLayout {
  nodes: GraphNode[]
  edges: GraphEdge[]
  width: number
  height: number
}

export interface LayoutInput {
  /** The visible activities with their column and place in it. */
  raw: RankedNode[]
  edgeMeta: EdgeMeta[]
  critical: ReadonlySet<number>
  visible: ReadonlySet<number>
  /** The ids on the chart before any were expanded by hand (what "near-critical" is judged against). */
  baseVisible: ReadonlySet<number>
  /** The activity's position in the longest-path ranking, if it is on it. */
  rankById: ReadonlyMap<number, number>
  canvasWidth: number
}

export function layoutGraph(input: LayoutInput): GraphLayout {
  const { raw, edgeMeta, critical: crit, visible, baseVisible, rankById, canvasWidth } = input
  if (raw.length === 0) return { nodes: [], edges: [], width: 400, height: 300 }

  const rankGroups = new Map<number, RankedNode[]>()
  for (const r of raw) {
    if (!rankGroups.has(r.rank)) rankGroups.set(r.rank, [])
    rankGroups.get(r.rank)!.push(r)
  }
  for (const group of rankGroups.values()) group.sort((x, y) => x.order - y.order)

  const maxRank = Math.max(...rankGroups.keys())
  const ranksPerRow = Math.max(
    1,
    Math.floor((canvasWidth - CANVAS_PADDING * 2 + RANK_GAP_X) / (NODE_WIDTH + RANK_GAP_X))
  )
  const rowOf = (rk: number) => Math.floor(rk / ranksPerRow)
  const numRows = rowOf(maxRank) + 1

  const rowStackCount: number[] = new Array(numRows).fill(1)
  for (const [rk, group] of rankGroups) {
    const row = rowOf(rk)
    rowStackCount[row] = Math.max(rowStackCount[row], group.length)
  }
  const rowY: number[] = new Array(numRows).fill(0)
  for (let i = 1; i < numRows; i++) {
    rowY[i] = rowY[i - 1] + rowStackCount[i - 1] * (NODE_HEIGHT + STACK_GAP_Y) + ROW_GAP_Y
  }

  const posById = new Map<number, { x: number; y: number; row: number; dir: number }>()
  for (const [rk, group] of rankGroups) {
    const row = rowOf(rk)
    const dir = row % 2 === 0 ? 1 : -1
    const colInRow = rk - row * ranksPerRow
    const colPos = dir === 1 ? colInRow : ranksPerRow - 1 - colInRow
    const x = CANVAS_PADDING + colPos * (NODE_WIDTH + RANK_GAP_X) + NODE_WIDTH / 2
    group.forEach((r, stackIdx) => {
      const y = rowY[row] + stackIdx * (NODE_HEIGHT + STACK_GAP_Y) + NODE_HEIGHT / 2
      posById.set(r.id, { x, y, row, dir })
    })
  }

  const nodes: GraphNode[] = []
  let maxX = 0
  let maxY = 0
  for (const r of raw) {
    const pos = posById.get(r.id)! // every raw entry was placed in a rank group above
    const a = r.a
    const hiddenCount =
      a.predecessors.filter(p => !visible.has(p.task_id)).length +
      a.successors.filter(s => !visible.has(s.task_id)).length
    nodes.push({
      id: r.id,
      x: pos.x,
      y: pos.y,
      row: pos.row,
      dir: pos.dir,
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      code: a.task_code,
      name: a.task_name,
      milestone: isMilestone(a),
      critical: crit.has(r.id),
      nearCritical: !crit.has(r.id) && baseVisible.has(r.id),
      negativeFloat: a.is_negative_float,
      recalculated: !!a.recalc,
      recalcDiffers: !!a.recalc && a.recalc.differs.length > 0,
      floatHrs: a.total_float_hrs,
      durationLabel: formatHours(a.duration_hrs, a.calendar_hrs_per_day),
      // total_float_hrs is null when P6 didn't compute a float (typically completed
      // activities); a naive "> 0 ? ... : '0d float'" ternary would also silently
      // show negative float as "0d", hiding exactly the activities that most need
      // flagging — so every case (positive, zero, negative, null) is handled explicitly.
      rank: rankById.get(r.id) || null,
      floatDaysLabel: a.total_float_hrs == null ? '— float' : `${Math.round(a.total_float_hrs / (a.calendar_hrs_per_day || 8))}d float`,
      dateRangeLabel: formatDateRange(displayStart(a), displayEnd(a)),
      startLabel: displayStart(a) ? formatDateShort(displayStart(a)) : '—',
      endLabel: displayStart(a) && displayEnd(a) && displayStart(a) !== displayEnd(a) ? formatDateShort(displayEnd(a)) : '',
      startRecalc: valueIsRecalculated(a, 'es'),
      endRecalc: valueIsRecalculated(a, 'ef'),
      fullRangeLabel: `${formatDate(displayStart(a))} → ${formatDate(displayEnd(a))}`,
      hiddenCount,
    })
    maxX = Math.max(maxX, pos.x + NODE_WIDTH / 2)
    maxY = Math.max(maxY, pos.y + NODE_HEIGHT / 2)
  }

  const nodeById = new Map(nodes.map(n => [n.id, n]))
  // "forward" = the side a node's row is reading towards; "backward" = where it reads in from.
  // Anchoring every edge this way means a same-row hop is a gentle sideways curve, and a
  // row-wrap hop becomes a hairpin turn on the correct edge — like a snake game or a
  // wrapped paragraph, always readable without special-casing the two situations.
  const forwardAnchor = (n: GraphNode): Point => ({ x: n.x + (n.dir === 1 ? n.width / 2 : -n.width / 2), y: n.y })
  const backwardAnchor = (n: GraphNode): Point => ({ x: n.x + (n.dir === 1 ? -n.width / 2 : n.width / 2), y: n.y })
  const edges: GraphEdge[] = edgeMeta.map(em => {
    // Both ends are nodes: edges join visible activities only, and the backend drops
    // relationships to task_ids outside the file, so every endpoint is in actLookup.
    const a = nodeById.get(em.from)!
    const b = nodeById.get(em.to)!
    const start = forwardAnchor(a)
    const end = backwardAnchor(b)
    const dx = Math.max(40, Math.abs(end.x - start.x) * 0.5)
    const c1x = start.x + (a.dir === 1 ? dx : -dx)
    const c2x = end.x + (b.dir === 1 ? -dx : dx)
    const path = `M ${start.x} ${start.y} C ${c1x} ${start.y}, ${c2x} ${end.y}, ${end.x} ${end.y}`
    // Point at t=0.5 on the cubic: (P0 + 3·P1 + 3·P2 + P3) / 8
    const mx = (start.x + 3 * c1x + 3 * c2x + end.x) / 8
    const my = (start.y + end.y) / 2
    const lagLabel = em.lagHrs ? ` ${formatLag(em.lagHrs)}` : ''
    return { ...em, path, mx, my, label: relTypeLabel(em.type) + lagLabel,
             x0: Math.min(start.x, c1x, c2x, end.x), x1: Math.max(start.x, c1x, c2x, end.x),
             y0: Math.min(start.y, end.y), y1: Math.max(start.y, end.y),
             criticalEdge: crit.has(em.from) && crit.has(em.to) }
  })

  return { nodes, edges, width: maxX + CANVAS_PADDING, height: maxY + CANVAS_PADDING }
}
