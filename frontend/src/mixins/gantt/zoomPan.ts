// The Gantt's zoom and pointer handling: the scale presets and the continuous day width, fitting the
// timeline to the window, the wheel, panning by dragging, resizing the label column, and following one
// drag at a time. `ZoomHost` is what these methods need from the chart.

import { defineComponent } from 'vue'
import { clampDayWidth, type Zoom } from '../../utils/ganttGeometry'
import { labelColMin, labelColMax } from '../../utils/ganttLayout'
import { trackDrag } from '../../utils/drag'
import { drag } from './dragState'

export interface ZoomHost {
  $el: HTMLElement
  $nextTick: (fn: () => void) => Promise<void>
  $refs: Record<string, unknown>
  zoom: Zoom
  dayWidth: number
  dayWidthOverride: number | null
  labelColWidth: number
  panning: boolean
  resizing: boolean
  scrollLeftPx: number
  scrollTopPx: number
  rangeStart: Date
  rangeEnd: Date
  todayX: number | null
  persistView(): void
  setDayWidth(v: number): void
  deferredScrollTo(el: HTMLElement, opts: ScrollToOptions): void
  startDrag(e: MouseEvent, onMove: (dx: number, dy: number) => void, onEnd: () => void): void
}

export default defineComponent({
  methods: {
    // ── Zoom (presets + continuous) ──────────────────────────────────────
    selectZoomPreset(this: ZoomHost, z: Zoom) {
      this.zoom = z
      this.dayWidthOverride = null
    },
    setDayWidth(this: ZoomHost, v: number) {
      this.dayWidthOverride = clampDayWidth(v)
    },
    zoomIn(this: ZoomHost) {
      this.setDayWidth(this.dayWidth * 1.3)
    },
    zoomOut(this: ZoomHost) {
      this.setDayWidth(this.dayWidth / 1.3)
    },
    fitToWidth(this: ZoomHost) {
      const el = this.$refs.scrollEl as HTMLElement | undefined
      // Hidden (another tab is open): no width to fit to.
      if (!el || !el.clientWidth) return
      const availableWidth = Math.max(100, el.clientWidth - this.labelColWidth)
      const totalDays = Math.max(1, (this.rangeEnd.getTime() - this.rangeStart.getTime()) / 86400000)
      this.setDayWidth(availableWidth / totalDays)
      drag(this)._fittedDayWidth = this.dayWidth
    },
    onWheel(this: ZoomHost, e: WheelEvent) {
      if (!e.ctrlKey && !e.metaKey) return
      e.preventDefault()
      const el = this.$refs.scrollEl as HTMLElement | undefined
      if (!el) return
      const rect = el.getBoundingClientRect()
      const viewportX = e.clientX - rect.left
      const contentXOld = el.scrollLeft + viewportX - this.labelColWidth
      const dateDays = contentXOld / this.dayWidth
      const factor = Math.exp(-e.deltaY * 0.0015)
      this.setDayWidth(this.dayWidth * factor)
      // Chromium can leave position:sticky elements mis-computed if scrollLeft is
      // reassigned in the same tick as the content-width change that just happened
      // (grid-template-columns resize from the new dayWidth). Deferring past two
      // animation frames guarantees a real layout+paint has settled first.
      this.$nextTick(() => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            const contentXNew = dateDays * this.dayWidth
            el.scrollLeft = Math.max(0, contentXNew - viewportX + this.labelColWidth)
          })
        })
      })
    },
    // ── Pan (drag on the timeline; native scrollbars still work too) ────
    onScroll(this: ZoomHost, e: Event) {
      const target = e.target as HTMLElement
      this.scrollLeftPx = target.scrollLeft
      this.scrollTopPx = target.scrollTop
    },
    onPanStart(this: ZoomHost, e: MouseEvent) {
      if (e.button !== 0) return
      const target = e.target as Element
      if (target.closest('.g-label') || target.closest('.g-resize-handle')) return
      this.panning = true
      // The handler is bound on the scroll element itself, so the ref is mounted.
      const el = this.$refs.scrollEl as HTMLElement
      const left0 = el.scrollLeft
      const top0 = el.scrollTop
      this.startDrag(e, (dx, dy) => {
        el.scrollLeft = left0 - dx
        el.scrollTop = top0 - dy
      }, () => { this.panning = false })
    },
    // ── Resizable label column ───────────────────────────────────────────
    onResizeStart(this: ZoomHost, e: MouseEvent) {
      e.preventDefault()
      this.resizing = true
      const w0 = this.labelColWidth
      this.startDrag(e, dx => {
        this.labelColWidth = Math.min(labelColMax(), Math.max(labelColMin(), w0 + dx))
      }, () => {
        this.resizing = false
        this.persistView()
      })
    },
    // Double-click on the column edge: widen (or narrow) it to the longest name on screen.
    fitLabelColumn(this: ZoomHost) {
      const names = (this.$el as HTMLElement).querySelectorAll<HTMLElement>('.g-label .g-act-name, .g-label .g-wbs-name')
      if (!names.length) return
      // Measure the text itself: an element that already fits reports no overflow, and the
      // fit must be able to narrow the column as well as widen it.
      const ctx = document.createElement('canvas').getContext('2d')
      if (!ctx) return
      let slack = -Infinity
      for (const n of names) {
        ctx.font = getComputedStyle(n).font
        slack = Math.max(slack, Math.ceil(ctx.measureText(n.textContent || '').width) - n.clientWidth)
      }
      this.labelColWidth = Math.min(labelColMax(), Math.max(labelColMin(), this.labelColWidth + slack + 2))
      this.persistView()
    },
    // One drag at a time, followed on the window until release (utils/drag).
    startDrag(this: ZoomHost, e: MouseEvent, onMove: (dx: number, dy: number) => void, onEnd: () => void) {
      drag(this)._stopDrag?.()
      drag(this)._stopDrag = trackDrag(e, onMove, () => {
        drag(this)._stopDrag = null
        onEnd()
      })
    },
    scrollToToday(this: ZoomHost) {
      const el = this.$refs.scrollEl as HTMLElement | undefined
      if (this.todayX === null || !el) return
      this.deferredScrollTo(el, { left: Math.max(0, this.todayX - el.clientWidth / 2), behavior: 'smooth' })
    },
  },
})
