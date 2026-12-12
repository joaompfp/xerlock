// Choosing an activity on the Gantt and getting to it: selecting by click or by the arrow keys,
// revealing one that is tucked under a collapsed branch or hidden by a filter, scrolling to it, the
// chain trace around the selection, and what each key means (utils/ganttKeys decides; this carries it
// out). `SelectionHost` is what these methods need from the chart.

import { defineComponent } from 'vue'
import type { WbsKey } from '../../utils/ganttRows'
import type { Activity, Schedule } from '../../types/schedule'
import { type GanttFilter, emptyFilter } from '../../utils/ganttFilter'
import { type Row } from '../../utils/ganttRows'
import { ROW_HEIGHT } from '../../utils/ganttLayout'
import { nextActivityId, keyAction } from '../../utils/ganttKeys'

export interface SelectionHost {
  $el: HTMLElement
  $nextTick: (fn: () => void) => Promise<void>
  $refs: Record<string, unknown>
  actLookup: Map<number, Activity>
  clearFilters: () => void
  data: Schedule
  deferredScrollTo: (el: HTMLElement, opts: ScrollToOptions) => void
  exitIsolation: () => void
  expandedWbs: Set<WbsKey>
  filter: GanttFilter
  filterCollapsed: Set<WbsKey>
  isFilterActive: boolean
  isolatedIds: Set<number> | null
  isolationActive: boolean
  labelColWidth: number
  moveSelection: (dir: number) => void
  revealAndSelect: (taskId: number) => void
  rowIndexByTaskId: Map<number, number>
  rows: Row[]
  scrollToActivity: (taskId: number | null) => void
  selectedTaskId: number | null
  wbsParentOf: Map<number, number>
  zoomIn(): void
  zoomOut(): void
}

export default defineComponent({
  methods: {
    selectActivity(this: SelectionHost, a: Activity) {
      const wasSelected = this.selectedTaskId === a.task_id
      this.selectedTaskId = wasSelected ? null : a.task_id
      if (!wasSelected) {
        this.$nextTick(() => this.scrollToActivity(a.task_id))
      }
    },
    // Defers a scrollTo past two animation frames. Chromium can leave
    // position:sticky elements mis-computed if scrollLeft/scrollTop are set
    // right alongside a reactive DOM mutation (e.g. the .selected class toggle
    // that triggers this scroll) — two rAFs guarantee a real layout+paint has
    // settled first. Cheap enough that it's used for every programmatic scroll.
    deferredScrollTo(this: SelectionHost, el: HTMLElement, opts: ScrollToOptions) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          el.scrollTo(opts)
        })
      })
    },
    scrollToActivity(this: SelectionHost, taskId: number | null) {
      const idx = taskId == null ? undefined : this.rowIndexByTaskId.get(taskId)
      const el = this.$refs.scrollEl as HTMLElement | undefined
      if (idx === undefined || !el) return
      const row = this.rows[idx]
      const top = Math.max(0, idx * ROW_HEIGHT - el.clientHeight / 2)
      let left = el.scrollLeft
      if (row && row.type === 'activity') {
        left = Math.max(0, row.x - el.clientWidth / 2 + this.labelColWidth)
      }
      this.deferredScrollTo(el, { top, left, behavior: 'smooth' })
    },
    // Selects a predecessor/successor from the detail panel: expands every WBS
    // ancestor so the row actually renders (it may be tucked under a collapsed
    // branch, or hidden by an active filter), then scrolls to it.
    revealAndSelect(this: SelectionHost, taskId: number) {
      const a = this.actLookup.get(taskId)
      if (!a) return
      if (this.isolationActive) {
        // Chain tracing: clicking a predecessor/successor ADDS it to the traced set and
        // walks the selection onto it, growing the chain one link at a time.
        const next = new Set(this.isolatedIds)
        next.add(taskId)
        this.isolatedIds = next
        this.selectedTaskId = taskId
        this.$nextTick(() => this.scrollToActivity(taskId))
        return
      }
      if (this.isFilterActive) this.clearFilters()
      const toExpand = new Set(this.expandedWbs)
      let cur: number | null = a.wbs_id
      while (cur != null) {
        toExpand.add(cur)
        cur = this.wbsParentOf.get(cur) ?? null
      }
      this.expandedWbs = toExpand
      this.selectedTaskId = taskId
      this.$nextTick(() => this.scrollToActivity(taskId))
    },
    // What a key means is utils/ganttKeys; this carries the action out.
    onKeydown(this: SelectionHost, e: KeyboardEvent) {
      // Only when this tab is actually on screen (tabs stay mounted via v-show).
      if (!this.$el || this.$el.offsetParent === null) return
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')
      const action = keyAction(e, { typing, hasSelection: this.selectedTaskId != null, isolating: this.isolationActive })
      if (!action) return
      // Escape only gives way to the chart's own state; every other key is the chart's, so the page
      // must not also act on it (scroll, type a slash, zoom the browser).
      if (action.type !== 'deselect' && action.type !== 'exit-isolation') e.preventDefault()
      switch (action.type) {
        case 'deselect': this.selectedTaskId = null; break
        case 'exit-isolation': this.exitIsolation(); break
        case 'focus-filter': (this.$el.querySelector('.filter-input') as HTMLElement | null)?.focus(); break
        case 'move': this.moveSelection(action.dir); break
        case 'pan': {
          const el = this.$refs.scrollEl as HTMLElement | undefined
          if (el) el.scrollLeft += action.fraction * el.clientWidth
          break
        }
        case 'zoom': action.dir > 0 ? this.zoomIn() : this.zoomOut(); break
      }
    },
    // ↑/↓ walk the visible activity rows (skipping WBS headers); the drawer follows.
    moveSelection(this: SelectionHost, dir: number) {
      const next = nextActivityId(this.rows, this.selectedTaskId, dir)
      if (next === null) return
      this.selectedTaskId = next
      this.$nextTick(() => this.scrollToActivity(next))
    },
    clearFilters(this: SelectionHost) {
      this.filterCollapsed = new Set()
      // Reseeds one '' entry per code category — an undefined v-model renders the select blank.
      this.filter = emptyFilter(this.data.project.activity_code_types)
      this.isolatedIds = null
    },
    isolateSelected(this: SelectionHost) {
      if (this.selectedTaskId == null) return
      this.isolatedIds = new Set([this.selectedTaskId])
      this.$nextTick(() => this.scrollToActivity(this.selectedTaskId))
    },
    exitIsolation(this: SelectionHost) {
      const keep = this.selectedTaskId
      this.isolatedIds = null
      // Re-reveal the activity we were parked on so the exit doesn't strand the
      // selection under a collapsed WBS branch.
      if (keep != null) this.revealAndSelect(keep)
    },
  },
})
