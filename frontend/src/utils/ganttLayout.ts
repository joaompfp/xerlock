// Sizes and preferences of the Gantt chart, shared by the chart and the parts that carry out its
// actions (utils/ganttViews, the mixins under mixins/gantt).

import { usableWidthPx } from './paper'
import type { Zoom } from './ganttGeometry'
import type { CriticalBasis, Row } from './ganttRows'

export const LABEL_COL_WIDTH_DEFAULT = 428
// On a phone the activity column holds code and name only (the date and float cells are
// hidden), at about two fifths of the width, so the timeline beside it is visible.
export const NARROW_MAX = 700
export const isNarrow = () => window.innerWidth <= NARROW_MAX
export const LABEL_COL_MIN = 200
export const labelColMin = () => (isNarrow() ? 110 : LABEL_COL_MIN)
// Long activity names need room; the cap leaves a fifth of the window for the bars.
export const labelColMax = () => Math.max(700, Math.floor(window.innerWidth * 0.8))
export const HEADER_BASE = 56
export const LANE_HEIGHT = 17
export const ROW_HEIGHT = 26
// The data-date badge in the header ("02 Mar · data date"): its width, to keep month labels clear of it.
export const DD_CHIP_WIDTH = 124
// 15px safety buffer: tuned against this chart's printed output (see utils/paper.ts).
export const PRINT_BUFFER_PX = 15
// The title line above each printed sheet's grid: its height plus margin (see .print-title).
export const PRINT_TITLE_HEIGHT = 24
export function paperUsableWidthPx(key: string): number {
  return usableWidthPx(key, PRINT_BUFFER_PX)
}
export const VIEW_STORAGE_KEY = 'schedule-app:gantt-view'

export type LinksScope = 'critical' | 'all'

/** View settings persisted to localStorage. */
export interface SavedView {
  zoom?: Zoom
  criticalBasis?: CriticalBasis
  showLinks?: boolean
  linksScope?: LinksScope
  showProgressLine?: boolean
  showMarkup?: boolean
  showSlipArrows?: boolean
  labelColWidth?: number
  dayWidthOverride?: number | null
  printPaperSize?: string
}

export interface GridPage {
  screen: boolean
  /** Index of the page's first row in `rows`: row positions on the page count from it. */
  start: number
  /** The rows drawn, `rows[from..to)`: the sheet's rows when printing; on screen, those
   *  in view plus a margin, so a long schedule draws a few dozen rows, not thousands. */
  from: number
  to: number
  rows: Row[]
  bodyHeight: number
  /** Where the frozen header and label column sit (the scroll offsets on screen). */
  top: number
  left: number
}

export function loadSavedView(): SavedView {
  try {
    const raw = localStorage.getItem(VIEW_STORAGE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

export function saveView(view: SavedView): void {
  try {
    localStorage.setItem(VIEW_STORAGE_KEY, JSON.stringify(view))
  } catch {
    // localStorage unavailable (private browsing, quota) — view just won't persist.
  }
}

