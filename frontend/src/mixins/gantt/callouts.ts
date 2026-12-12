// The note callouts on the Gantt and the slip arrows: which are open on a page, opening and closing one
// from its dot, and dragging one to where it reads best (the card itself is drawn by the chart; its
// leader line by GanttFrontLayer, which is why the drag state lives here).
// `CalloutsHost` is what these methods need from the chart.

import { defineComponent } from 'vue'
import { type Callout, type CalloutDrag, type SlipArrow, callouts, slipArrows } from '../../utils/ganttOverlays'
import { type Annotations, type CalloutOffset, DEFAULT_CALLOUT } from '../../utils/annotations'
import type { Activity } from '../../types/schedule'
import { ROW_HEIGHT, type GridPage } from '../../utils/ganttLayout'

export interface CalloutsHost {
  $emit: (event: string, ...args: any[]) => void
  annotations: Annotations
  baselineByCode: Map<string, Activity> | null
  calloutDrag: CalloutDrag | null
  dateToX: (dateStr: string | null | undefined) => number | null
  showSlip: boolean
  showSlipArrows: boolean
  shownNotes: Annotations
  startDrag(e: MouseEvent, onMove: (dx: number, dy: number) => void, onEnd: () => void): void
}

export default defineComponent({
  methods: {
    slipArrowsOf(this: CalloutsHost, pg: GridPage): SlipArrow[] {
      if (!this.showSlip || !this.showSlipArrows || !this.baselineByCode) return []
      return slipArrows(pg.rows, this.baselineByCode, this.dateToX, ROW_HEIGHT)
    },
    // Callouts are screen-only: on paper a note is a numbered marker (printNotes).
    calloutsOf(this: CalloutsHost, pg: GridPage): Callout[] {
      return pg.screen ? callouts(pg.rows, this.shownNotes, this.calloutDrag, ROW_HEIGHT) : []
    },
    toggleCallout(this: CalloutsHost, taskId: number) {
      const open = !!this.annotations[taskId]?.callout
      this.$emit('callout', taskId, open ? null : { ...DEFAULT_CALLOUT })
    },
    onCalloutDragStart(this: CalloutsHost, e: MouseEvent, c: Callout) {
      if (e.button !== 0) return
      e.preventDefault()
      this.calloutDrag = { id: c.id, dx0: c.dx, dy0: c.dy, dx: c.dx, dy: c.dy }
      const d = this.calloutDrag
      this.startDrag(e, (mx, my) => {
        d.dx = d.dx0 + mx
        d.dy = d.dy0 + my
      }, () => {
        if (d.dx !== d.dx0 || d.dy !== d.dy0) {
          const moved: CalloutOffset = { dx: d.dx, dy: d.dy }
          this.$emit('callout', d.id, moved)
        }
        this.calloutDrag = null
      })
    },
  },
})
