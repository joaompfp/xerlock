// The Gantt's saved views: what a view captures from the chart, how one is put back, and the list of
// named views (stepping, saving, renaming, removing). A view is the zoom, scroll, expanded WBS,
// filters, chain trace, overlays and highlights, so the chart can be returned to a state like a slide.
// The preferences remembered between sessions (persistView) are saved here too.
//
// `ViewsHost` is what these methods need from the chart; the chart satisfies it, and TypeScript checks
// that it does.

import { defineComponent } from 'vue'
import type { Activity, Schedule } from '../../types/schedule'
import type { GanttFilter } from '../../utils/ganttFilter'
import type { Zoom } from '../../utils/ganttGeometry'
import { ROW_HEIGHT, isNarrow, loadSavedView, saveView, type LinksScope } from '../../utils/ganttLayout'
import type { CriticalBasis, Row, WbsKey } from '../../utils/ganttRows'
import { newMarkId, type Markup } from '../../utils/markup'
import {
  saveViews, completeState, stepView, filterToView, filterFromView, saveProjectZoom,
  type SavedView as NamedView, type ViewState,
} from '../../utils/views'

export interface ViewsHost {
  $refs: Record<string, unknown>
  $nextTick: (fn: () => void) => Promise<void>
  data: Schedule
  rangeStart: Date
  dayWidth: number
  dayWidthOverride: number | null
  zoom: Zoom
  criticalBasis: CriticalBasis
  showLinks: boolean
  linksScope: LinksScope
  showProgressLine: boolean
  showBaseline: boolean
  showMarkup: boolean
  showSlipArrows: boolean
  filter: GanttFilter
  isolatedIds: Set<number> | null
  expandedWbs: Set<WbsKey>
  filterCollapsed: Set<WbsKey>
  markup: Markup
  rows: Row[]
  actLookup: Map<number, Activity>
  views: NamedView[]
  currentViewId: string | null
  printing: boolean
  labelColWidth: number
  printPaperSize: string
  setMarkup(m: Markup): void
  dateToX(date: string): number | null
  captureView(): ViewState
  applyView(id: string): void
  setViews(views: NamedView[]): void
}

export default defineComponent({
  methods: {
    captureView(this: ViewsHost): ViewState  {
      const el = this.$refs.scrollEl as HTMLElement | undefined
      const left = el ? el.scrollLeft : 0
      const leftDay = new Date(this.rangeStart.getTime() + (left / this.dayWidth) * 86400000)
      const top = el ? Math.floor(el.scrollTop / ROW_HEIGHT) : 0
      const codeOf = (id: number) => this.actLookup.get(id)?.task_code
      return {
        zoom: this.zoom, dayWidthOverride: this.dayWidthOverride, criticalBasis: this.criticalBasis,
        showLinks: this.showLinks, linksScope: this.linksScope, showProgressLine: this.showProgressLine,
        showBaseline: this.showBaseline, showMarkup: this.showMarkup, showSlipArrows: this.showSlipArrows,
        ...filterToView(this.filter),
        isolatedCodes: this.isolatedIds ? [...this.isolatedIds].map(codeOf).filter((c): c is string => !!c) : null,
        expandedWbs: [...this.expandedWbs], filterCollapsed: [...this.filterCollapsed],
        groupsOn: this.markup.groups.filter(g => g.on).map(g => g.id),
        leftDate: leftDay.toISOString(),
        topRowKey: this.rows[top]?.key ?? null,
      }
    },
    applyView(this: ViewsHost, id: string) {
      const v = this.views.find(x => x.id === id)
      if (!v) return
      const s = completeState(v.state, this.captureView())
      this.zoom = s.zoom as Zoom
      this.dayWidthOverride = s.dayWidthOverride
      this.criticalBasis = s.criticalBasis as CriticalBasis
      this.showLinks = s.showLinks
      this.linksScope = s.linksScope as LinksScope
      this.showProgressLine = s.showProgressLine
      this.showBaseline = s.showBaseline
      this.showMarkup = s.showMarkup
      this.showSlipArrows = s.showSlipArrows
      this.filter = filterFromView(s, this.data.project.activity_code_types)
      if (s.isolatedCodes) {
        const want = new Set(s.isolatedCodes)
        this.isolatedIds = new Set(this.data.activities.filter(a => want.has(a.task_code)).map(a => a.task_id))
      } else {
        this.isolatedIds = null
      }
      this.expandedWbs = new Set(s.expandedWbs)
      this.filterCollapsed = new Set(s.filterCollapsed)
      if (this.markup.groups.some(g => g.on !== s.groupsOn.includes(g.id))) {
        this.setMarkup({ ...this.markup, groups: this.markup.groups.map(g => ({ ...g, on: s.groupsOn.includes(g.id) })) })
      }
      this.currentViewId = id
      // Scroll once the new zoom and rows have rendered.
      this.$nextTick(() => requestAnimationFrame(() => {
        const el = this.$refs.scrollEl as HTMLElement | undefined
        if (!el) return
        const x = s.leftDate ? this.dateToX(s.leftDate) : null
        if (x !== null) el.scrollLeft = Math.max(0, x)
        const i = s.topRowKey ? this.rows.findIndex(r => r.key === s.topRowKey) : -1
        el.scrollTop = i > 0 ? i * ROW_HEIGHT : 0
      }))
    },
    stepViews(this: ViewsHost, dir: 1 | -1) {
      const v = stepView(this.views, this.currentViewId, dir)
      if (v) this.applyView(v.id)
    },
    setViews(this: ViewsHost, views: NamedView[]) {
      this.views = views
      saveViews(this.data.project.proj_short_name, views)
    },
    saveNamedView(this: ViewsHost, name: string) {
      const v: NamedView = { id: newMarkId(), name, savedAt: Date.now(), state: this.captureView() }
      this.setViews([...this.views, v])
      this.currentViewId = v.id
    },
    updateView(this: ViewsHost, id: string) {
      this.setViews(this.views.map(v => (v.id === id ? { ...v, savedAt: Date.now(), state: this.captureView() } : v)))
      this.currentViewId = id
    },
    renameView(this: ViewsHost, id: string, name: string) {
      if (!name.trim()) return
      this.setViews(this.views.map(v => (v.id === id ? { ...v, name: name.trim() } : v)))
    },
    removeView(this: ViewsHost, id: string) {
      this.setViews(this.views.filter(v => v.id !== id))
      if (this.currentViewId === id) this.currentViewId = null
    },
    persistView(this: ViewsHost) {
      if (!this.printing) {
        saveProjectZoom(this.data.project.proj_short_name, { zoom: this.zoom, dayWidthOverride: this.dayWidthOverride })
      }
      saveView({
        zoom: this.zoom,
        criticalBasis: this.criticalBasis,
        showLinks: this.showLinks,
        linksScope: this.linksScope,
        showProgressLine: this.showProgressLine,
        showMarkup: this.showMarkup,
        showSlipArrows: this.showSlipArrows,
        // The phone width is the screen's, not a preference: keep the one saved before.
        labelColWidth: isNarrow() ? loadSavedView().labelColWidth : this.labelColWidth,
        dayWidthOverride: this.dayWidthOverride,
        printPaperSize: this.printPaperSize,
      })
    },
  },
})
