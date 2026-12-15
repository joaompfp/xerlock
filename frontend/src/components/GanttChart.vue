<template>
  <div class="gantt-wrap" :class="{ 'is-fullscreen': isFullscreen }" ref="wrapEl">
    <GanttLegend :active="active" :inline="isFullscreen" :basis="criticalBasis" :baseline="!!baseline && showBaseline" :recalculated="!!data.project.recalculated_by" :states="legendStates" />

    <!-- Phones: the two control rows fold away behind one toggle so the chart gets the screen. -->
    <button class="g-controls-toggle" :aria-expanded="controlsOpen ? 'true' : 'false'" @click="controlsOpen = !controlsOpen">
      {{ controlsOpen ? 'Hide controls' : 'Controls' }}<span v-if="filtersActive" class="g-controls-dot" title="A filter is active"></span>
    </button>

    <GanttToolbar
      :class="{ 'ctl-folded': !controlsOpen }"
      :zoom="zoom"
      :zoom-overridden="!!dayWidthOverride"
      v-model:basis="criticalBasis"
      v-model:show-links="showLinks"
      v-model:links-scope="linksScope"
      v-model:show-progress="showProgressLine"
      :has-baseline="!!baseline"
      v-model:show-baseline="showBaseline"
      v-model:show-slip-arrows="showSlipArrows"
      :markup="markup"
      v-model:show-markup="showMarkup"
      :markup-default-date="markupDefaultDate"
      :can-scroll-to-today="todayX !== null"
      :fullscreen="isFullscreen"
      v-model:paper="printPaperSize"
      @zoom-preset="selectZoomPreset"
      @zoom-in="zoomIn"
      @zoom-out="zoomOut"
      @fit="fitToWidth"
      @wbs="onWbsAction"
      @add-text="addTextBox"
      @markup="setMarkup"
      @today="scrollToToday"
      @fullscreen="toggleFullscreen"
      @print="printGantt"
    />

    <GanttFilterBar
      :class="{ 'ctl-folded': !controlsOpen }"
      v-model:filter="filter"
      :activities="data.activities"
      :annotations="annotations"
      :code-types="codeTypesAvailable"
      :data-date="data.project.data_date"
      @clear="clearFilters"
    >
      <button v-if="returnTab" class="return-chip" @click="$emit('return-to-origin')">&larr; Back to {{ returnTab }}</button>
      <span v-if="isolatedIds" class="isolation-chip">
        Chain trace &middot; {{ isolatedIds.size }} {{ isolatedIds.size === 1 ? 'activity' : 'activities' }}
        <button class="isolation-exit isolation-save" title="Keep this chain as a named highlight group" @click="saveTraceAsGroup">Save as highlight</button>
        <button class="isolation-exit" @click="exitIsolation">Show all</button>
      </span>
      <GanttViewBar
        :views="views"
        :current-id="currentViewId"
        @apply="applyView"
        @step="stepViews"
        @save="saveNamedView"
        @update="updateView"
        @rename="renameView"
        @remove="removeView"
      />
      <span v-if="matchCount !== data.activities.length" class="filter-count" title="Activities shown">{{ matchCount }} of {{ data.activities.length }}</span>
    </GanttFilterBar>

    <div class="gantt-body">
    <div
      class="gantt-scroll"
      tabindex="0"
      aria-label="Gantt chart: arrow keys pan and select, + and − zoom"
      :class="{ panning }"
      ref="scrollEl"
      @scroll="onScroll"
      @wheel="onWheel"
      @mousedown="onPanStart"
    >
      <!-- Filters can exclude everything; without this the chart is a blank
           rectangle and the user cannot tell it apart from a failure. -->
      <div v-if="rows.length === 0" class="g-empty">
        <p class="g-empty-title">No activities match the current filters.</p>
        <p class="g-empty-sub">{{ emptyFilterHint }}</p>
        <button class="btn-tiny-light" @click="clearFilters">Clear filters</button>
      </div>
      <!-- One grid per page: on screen a single page holds every row; a printout gets one
           grid per sheet, each with its own header and a slice of the rows (gridPages). -->
      <template v-for="(pg, pi) in gridPages" :key="pg.start">
      <div v-if="!pg.screen" class="print-title">
        <strong>{{ data.project.proj_short_name }}</strong>
        <span v-if="data.project.data_date">Data date {{ formatDate(data.project.data_date) }}</span>
        <span v-if="activeFilterChips.length">Filtered: {{ activeFilterChips.map(c => c.label).join(', ') }}</span>
        <span v-if="isolatedIds">Chain trace: {{ isolatedIds.size }} {{ isolatedIds.size === 1 ? 'activity' : 'activities' }}</span>
        <span v-if="showSlip">Compared with {{ baselineFilename || 'the earlier file' }}: outlined bars, Slip in calendar days</span>
        <span class="print-pageno">Page {{ pi + 1 }} of {{ gridPages.length }}</span>
      </div>
      <div
        class="gantt-grid"
        :class="{ 'gantt-print-page': !pg.screen, 'gantt-print-last': !pg.screen && pi === gridPages.length - 1 }"
        :style="{ gridTemplateRows: HEADER_HEIGHT + 'px', gridTemplateColumns: labelColWidth + 'px ' + totalWidth + 'px', width: (labelColWidth + totalWidth) + 'px', height: (HEADER_HEIGHT + pg.bodyHeight) + 'px' }"
      >
        <GanttHeader
          :pg="pg"
          :label-col-width="labelColWidth"
          :total-width="totalWidth"
          :header-height="HEADER_HEIGHT"
          :show-slip="showSlip"
          :band-ticks="bandTicksFor(pg)"
          :detail-ticks="detailTicks"
          :dd-x="ddX(pg)"
          :data-date="data.project.data_date"
          :markup-shown="markupShown"
          :markup-periods="markupPeriods"
          :markup-key-dates="markupKeyDates"
          :placed="headerLayout.placed"
          :lane-top="laneTop"
        />

        <!-- Background layer: weekend shading + gridlines — sits BELOW bars -->
        <GanttBackLayer
          :left="labelColWidth"
          :top="winTop(pg)"
          :width="totalWidth"
          :height="winHeight(pg)"
          :weekend-rects="weekendRects"
          :detail-ticks="detailTicks"
          :month-gridlines="secondaryMonthGridlines"
          :periods="markupShown ? markupPeriods : []"
        />

        <!-- Foreground layer: critical links + progress line — sits ABOVE bars, so a link never
             visually disappears behind an unrelated activity's bar. -->
        <GanttFrontLayer
          :left="labelColWidth"
          :top="winTop(pg)"
          :width="totalWidth"
          :height="winHeight(pg)"
          :row-offset="pg.from * ROW_HEIGHT"
          :links="linksIn(pg)"
          :progress-line-path="progressLinePath"
          :slip-arrows="slipArrowsOf(pg)"
          :leaders="calloutsOf(pg)"
          :progress-dots="progressDotsIn(pg)"
        />

        <GanttMarkerLines
          :screen="pg.screen"
          :today-x="todayX"
          :data-date-x="ddX(pg)"
          :data-date="data.project.data_date"
          :label-col-width="labelColWidth"
          :header-height="HEADER_HEIGHT"
          :body-height="pg.bodyHeight"
          :key-dates="markupShown ? markupKeyDates : []"
        />

        <!-- Resize handle for the label column, tracked against horizontal scroll manually
             (position:sticky inside a CSS-grid item gets unreliable with explicit track spans,
             so we just follow pg.left from the @scroll handler instead). -->
        <div
          v-if="pg.screen"
          class="g-resize-handle"
          :class="{ resizing }"
          :style="{ left: (pg.left + labelColWidth - 3) + 'px', height: (HEADER_HEIGHT + pg.bodyHeight) + 'px' }"
          @mousedown.stop="onResizeStart"
          @dblclick.stop="fitLabelColumn"
          title="Drag to resize; double-click to fit the names"
        ></div>

        <!-- Rows -->
        <template v-for="row in pg.rows" :key="row.key">
          <GanttRowLabel
            :row="row"
            :top="HEADER_HEIGHT + (row.index - pg.start) * ROW_HEIGHT"
            :left="pg.left"
            :width="labelColWidth"
            :selected="row.type === 'activity' && row.activity.task_id === selectedTaskId"
            :hl="hlClass(row)"
            :expanded="row.type === 'wbs' && (isFilterActive ? !filterCollapsed.has(row.wbsId) : expandedWbs.has(row.wbsId))"
            :show-slip="showSlip"
            :recalculated-view="!!data.project.recalculated_by"
            :slip="row.type === 'wbs' ? wbsSlipCell(row) : slipCell(row.activity)"
            :print-number="!pg.screen && row.type === 'activity' ? (noteNumbers.get(row.activity.task_id) ?? null) : null"
            :note="row.type === 'activity' ? (shownNotes[row.activity.task_id] ?? null) : null"
            @toggle-wbs="toggleWbs"
            @select="selectActivity"
            @toggle-callout="toggleCallout"
          />
          <GanttRowBar
            :row="row"
            :top="HEADER_HEIGHT + (row.index - pg.start) * ROW_HEIGHT"
            :left="labelColWidth"
            :width="totalWidth"
            :hl="hlClass(row)"
            :selected-id="selectedTaskId"
            :ghost="row.type === 'activity' ? ghostFor(row.activity) : null"
            :wbs-bar-style="row.type === 'wbs' ? wbsBarStyle(row) : null"
            :title="row.type === 'wbs' ? row.name + ' — ' + row.count + ' activities' : row.milestone ? milestoneTitle(row.activity) : barTitle(row.activity)"
            :print-number="!pg.screen && row.type === 'activity' ? (noteNumbers.get(row.activity.task_id) ?? null) : null"
            :note="row.type === 'activity' ? (shownNotes[row.activity.task_id] ?? null) : null"
            @select="selectActivity"
            @toggle-callout="toggleCallout"
          />
        </template>

        <!-- Note callouts: opened from a note dot, dragged to wherever they read best.
             Only rows on this page carry one, so a callout prints on its bar's sheet. -->
        <div
          v-for="c in calloutsOf(pg)"
          :key="'co' + c.id"
          class="g-callout"
          :class="noteClass(c.severity, c.status)"
          :style="{ left: (labelColWidth + c.ax + c.dx) + 'px', top: (HEADER_HEIGHT + c.ay + c.dy - pg.start * ROW_HEIGHT) + 'px' }"
          title="Drag to move"
          @mousedown.stop="onCalloutDragStart($event, c)"
        >
          <div class="g-callout-head">
            <span class="g-callout-code">{{ c.code }}</span>
            <span v-if="c.severity" class="g-callout-sev">{{ severityLabel(c.severity) }}</span>
            <button aria-label="Hide note" class="g-callout-x" title="Hide note" @mousedown.stop @click.stop="toggleCallout(c.id)">&times;</button>
          </div>
          <div class="g-callout-text">{{ c.note }}</div>
        </div>

        <!-- Free text boxes: pinned to a moment on the timeline and a height, screen only. -->
        <GanttTextBoxes
          v-if="pg.screen && markupShown"
          :texts="markup.texts"
          :to-x="dateToX"
          :to-iso="xToIso"
          :label-col-width="labelColWidth"
          :header-height="HEADER_HEIGHT"
          v-model:editing-id="editingTextId"
          @patch="patchText"
          @remove="removeText"
        />
      </div>
      </template>

      <GanttPrintNotes v-if="printing" :notes="printNotes" />
    </div>

    </div>
    <ActivityDetailDock
      :activity="selectedActivity"
      :lookup="actLookup"
      :annotations="annotations"
      :project-name="data.project.proj_short_name"
      @close="selectedTaskId = null"
      @select="revealAndSelect"
      @annotate="(id, patch) => $emit('annotate', id, patch)"
      @unannotate="id => $emit('unannotate', id)"
    >
      <template #actions>
        <div class="detail-actions">
          <button v-if="!isolationActive" class="btn-tiny-light btn-isolate" @click="isolateSelected" title="Clear the chart down to just this activity, then click predecessors/successors below to rebuild its chain link by link">
            Isolate &amp; trace chain
          </button>
          <span v-else class="trace-hint">Tracing — click a predecessor or successor below to add it and walk the chain.</span>
          <select v-if="selectedActivity" class="filter-select hl-pick" title="Put this activity in a highlight group, or take it out" @change="onHighlightPick">
            <option value="">Highlight…</option>
            <option v-for="g in markup.groups" :key="g.id" :value="g.id">{{ g.codes.includes(selectedActivity.task_code) ? '✓ ' : '' }}{{ g.label || 'Untitled' }}</option>
            <option value="__new">+ New highlight group</option>
          </select>
        </div>
      </template>
    </ActivityDetailDock>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Activity, Schedule } from '../types/schedule'
import { loadMarkup, markupSpan, highlightColors, nextColor, type Markup, type MarkColor, } from '../utils/markup'
import GanttToolbar, { type WbsAction } from './GanttToolbar.vue'
import GanttLegend from './GanttLegend.vue'
import GanttViewBar from './GanttViewBar.vue'
import GanttFilterBar from './GanttFilterBar.vue'
import GanttHeader from './GanttHeader.vue'
import GanttBackLayer from './GanttBackLayer.vue'
import GanttFrontLayer from './GanttFrontLayer.vue'
import GanttMarkerLines from './GanttMarkerLines.vue'
import GanttPrintNotes from './GanttPrintNotes.vue'
import {
  isExpanded as isBranchOpen, toggle as toggleBranch, expandAll as expandAllBranches, collapseAll as collapseAllBranches,
  expandOneLevel as expandLevel, collapseOneLevel as collapseLevel,
  type ExpansionState, type ExpansionPatch,
} from '../utils/ganttExpansion'
import GanttTextBoxes from './GanttTextBoxes.vue'
import GanttRowLabel from './GanttRowLabel.vue'
import GanttRowBar from './GanttRowBar.vue'
import { activitySlip, wbsSlip, type SlipCell } from '../utils/ganttSlip'
import { barTitle, milestoneTitle } from '../utils/ganttTitles'
import { vFocus } from '../utils/directives'
import viewsMixin from '../mixins/gantt/views'
import { drag } from '../mixins/gantt/dragState'
import zoomPanMixin from '../mixins/gantt/zoomPan'
import selectionMixin from '../mixins/gantt/selection'
import calloutsMixin from '../mixins/gantt/callouts'
import printMixin from '../mixins/gantt/print'
import markupMixin from '../mixins/gantt/markup'
import { loadViews, loadProjectZoom, type SavedView as NamedView, } from '../utils/views'
import { SEVERITY_LABELS, noteClass, visibleNotes, type Annotations, type NoteStatus, type Severity } from '../utils/annotations'
import { emptyFilter, isFilterSet, matchesFilter, filterChips, emptyFilterHint, type GanttFilter } from '../utils/ganttFilter'
import { formatDate, formatDateShort, formatHours, formatFloat, formatLag, statusLabel, isMilestone } from '../utils/format'

import fullscreenMixin from '../mixins/fullscreen'
import { relTypeLabel, cstrLabel, displayStart, displayEnd } from '../utils/p6'
import { usableHeightPx } from '../utils/paper'
import {
  type Zoom,
  timelineRange, unionRange, dayWidthFor, totalWidth,
  dateToX, thinTicks, yearTicks, monthTicks, monthBandTicks, weekTicks, dayTicks, weekendRects,
  rowsPerPrintPage, printPageRanges, zoomForDayWidth,
  type Tick,
} from '../utils/ganttGeometry'
import {
  type WbsKey, type CriticalBasis, type Rollup, type WbsRow, type Row,
  activitiesByWbs, computeRollups, wbsParentMap, initialExpanded,
  isBasisCritical, classifyActivity, floatClass, buildActivityRow, buildRows, rowIndexByTaskId, buildLinks, progressPoints, type Link,
} from '../utils/ganttRows'
import { } from '../utils/drag'
import { visibleRowRange } from '../utils/virtual'
import {
  keyDateMarks, periodBands, layoutHeaderLabels, labelWidth, calloutAnchorX, 
  type KeyDateMark, type PeriodBand, type CalloutDrag,
} from '../utils/ganttOverlays'
import IconChevron from './IconChevron.vue'
import {
  LABEL_COL_WIDTH_DEFAULT, isNarrow, labelColMax, HEADER_BASE, LANE_HEIGHT, ROW_HEIGHT, DD_CHIP_WIDTH,
  PRINT_BUFFER_PX, PRINT_TITLE_HEIGHT, loadSavedView, 
  type LinksScope, type GridPage,
} from '../utils/ganttLayout'
import ActivityDetailDock from './ActivityDetailDock.vue'
import { fitHeight } from '../utils/viewportFit'

export default defineComponent({
  name: 'GanttChart',
  mixins: [fullscreenMixin, viewsMixin, zoomPanMixin, selectionMixin, calloutsMixin, printMixin, markupMixin],
  components: { IconChevron, ActivityDetailDock, GanttToolbar, GanttLegend, GanttViewBar, GanttFilterBar, GanttHeader, GanttTextBoxes, GanttRowLabel, GanttRowBar, GanttBackLayer, GanttFrontLayer, GanttMarkerLines, GanttPrintNotes },
  directives: { focus: vFocus },
  props: {
    data: { type: Object as PropType<Schedule>, required: true },
    // A task id. Activities are keyed by number; a string id would silently match nothing.
    jumpTo: { type: Number as PropType<number | null>, default: null },
    annotations: { type: Object as PropType<Annotations>, default: () => ({}) },
    returnTab: { type: String, default: '' },
    // Whether the Gantt is the open view: its legend then shows in the sidebar.
    active: { type: Boolean, default: false },
    // Parsed baseline schedule (from the Compare tab's snapshot/upload). When present,
    // activities matched by code can draw a ghost bar at their baseline position.
    baseline: { type: Object as PropType<Schedule | null>, default: null },
    // Its file name, for the printout's title line.
    baselineFilename: { type: String, default: '' },
  },
  emits: ['jumped', 'annotate', 'unannotate', 'return-to-origin', 'callout'],
  data() {
    const saved = loadSavedView()

    const start = this.data.project.earliest_start ? new Date(this.data.project.earliest_start) : new Date()
    const end = this.data.project.latest_end ? new Date(this.data.project.latest_end) : new Date()
    const days = Math.max(1, (end.getTime() - start.getTime()) / 86400000)
    const autoZoom: Zoom = days > 300 ? 'month' : days > 100 ? 'week' : 'day'
    const projZoom = loadProjectZoom(this.data.project.proj_short_name)

    const expandedWbs = initialExpanded(this.data.wbs_tree || [])

    return {
      ROW_HEIGHT,
      // The zoom this project was last seen at; a project opened for the first time is
      // fitted to the width once mounted (fitOnMount), so it never opens cut off.
      zoom: (projZoom?.zoom as Zoom) || autoZoom,
      printPaperSize: saved.printPaperSize || 'a4',
      dayWidthOverride: projZoom ? projZoom.dayWidthOverride : null,
      fitOnMount: !projZoom,
      labelColWidth: isNarrow()
        ? Math.round(window.innerWidth * 0.4)
        : Math.min(saved.labelColWidth || LABEL_COL_WIDTH_DEFAULT, labelColMax()),
      criticalBasis: (saved.criticalBasis || 'tf0') as CriticalBasis,
      expandedWbs,
      // WBS ids collapsed while a filter is active. Filtering auto-expands everything so
      // matches are revealed, but a collapse click during filtering must still stick —
      // this set records those, and clears when filters clear.
      filterCollapsed: new Set<WbsKey>(),
      showBaseline: true,
      // True between Print and the end of printing: the grid is drawn as sheets (gridPages).
      printing: false,
      showLinks: saved.showLinks ?? true,
      linksScope: (saved.linksScope || 'critical') as LinksScope,
      showProgressLine: saved.showProgressLine ?? false,
      showMarkup: saved.showMarkup ?? true,
      showSlipArrows: saved.showSlipArrows ?? false,
      markup: loadMarkup(this.data.project.proj_short_name) as Markup,
      views: loadViews(this.data.project.proj_short_name) as NamedView[],
      // The view last applied or saved; the select shows it, and ‹ › step from it.
      currentViewId: null as string | null,
      editingTextId: null as string | null,
      selectedTaskId: null as number | null,
      filter: emptyFilter(this.data.project.activity_code_types) as GanttFilter,
      // Chain tracing: null = off; a Set of task_ids = show ONLY these activities.
      // Grown one activity at a time by clicking predecessors/successors in the drawer,
      // letting a reviewer reconstruct a driving chain link by link.
      isolatedIds: null as Set<number> | null,
      scrollLeftPx: 0,
      scrollTopPx: 0,
      // The scroll viewport's height, followed by a ResizeObserver: it sets how many rows are drawn.
      controlsOpen: false,
      viewportH: 900,
      panning: false,
      resizing: false,
      // The callout being dragged, with its offset live until the drop saves it.
      calloutDrag: null as CalloutDrag | null,
    }
  },
  mounted() {
    window.addEventListener('keydown', this.onKeydown as (e: KeyboardEvent) => void)
    const scrollEl = this.$refs.scrollEl as HTMLElement
    this.viewportH = scrollEl.clientHeight || this.viewportH
    // The viewport fills the window below the controls: measured, not a guessed
    // calc(), so it stays right however tall the toolbar/filter rows or shell are.
    const fill = () => {
      if (this.isFullscreen || scrollEl.offsetParent === null) { scrollEl.style.height = ''; return }
      const h = fitHeight(scrollEl, this.$el)
      if (scrollEl.style.height !== h + 'px') scrollEl.style.height = h + 'px'
    }
    drag(this)._fillViewport = fill
    fill()
    window.addEventListener('resize', fill)
    // A chart sitting at "fit" stays fitted when its width changes (the sidebar collapsing,
    // the window resizing); one the reader has zoomed to a scale of their own is left alone.
    let lastWidth = scrollEl.clientWidth
    const ro = new ResizeObserver(() => {
      fill(); this.viewportH = scrollEl.clientHeight || this.viewportH
      const w = scrollEl.clientWidth
      if (w === lastWidth) return
      lastWidth = w
      const fitted = drag(this)._fittedDayWidth
      if (w && fitted != null && Math.abs(this.dayWidth - fitted) < 0.001) this.fitToWidth()
    })
    ro.observe(scrollEl)
    // Controls above the grid change height when they wrap: refit when they do.
    for (const c of Array.from((this.$el as HTMLElement).children)) {
      if (c !== scrollEl.parentElement) ro.observe(c)
    }
    drag(this)._resizeObserver = ro
    if (this.fitOnMount) this.$nextTick(() => requestAnimationFrame(() => this.fitToWidth()))
    // The drawer is a fixed overlay; a click on app chrome outside this component
    // (tab bar, summary toggle, another tab's controls) dismisses it instead of the
    // overlay swallowing the interaction context.
    drag(this)._onDocMousedown = (e: MouseEvent) => {
      const target = e.target as Element
      if (this.selectedTaskId && this.$el.offsetParent !== null && !this.$el.contains(target)) {
        this.selectedTaskId = null
      }
    }
    document.addEventListener('mousedown', drag(this)._onDocMousedown)
  },
  beforeUnmount() {
    window.removeEventListener('resize', drag(this)._fillViewport)
    document.removeEventListener('mousedown', drag(this)._onDocMousedown)
    window.removeEventListener('keydown', this.onKeydown as (e: KeyboardEvent) => void)
    drag(this)._stopDrag?.()
    drag(this)._resizeObserver?.disconnect()
  },
  watch: {
    // The panel under the chart takes its height from the chart while it is open.
    selectedTaskId() { this.$nextTick(() => drag(this)._fillViewport?.()) },
    // The component survives file swaps (tabs use v-show), so reseed the per-category
    // filter keys for the new file — an undefined v-model renders the select blank.
    data() {
      this.clearFilters()
      this.markup = loadMarkup(this.data.project.proj_short_name)
      this.views = loadViews(this.data.project.proj_short_name)
      this.currentViewId = null
      const z = loadProjectZoom(this.data.project.proj_short_name)
      if (z) {
        this.zoom = z.zoom as Zoom
        this.dayWidthOverride = z.dayWidthOverride
      } else {
        this.$nextTick(() => requestAnimationFrame(() => this.fitToWidth()))
      }
    },
    zoom() { this.persistView() },
    criticalBasis() { this.persistView() },
    showLinks() { this.persistView() },
    linksScope() { this.persistView() },
    showProgressLine() { this.persistView() },
    showMarkup() { this.persistView() },
    showSlipArrows() { this.persistView() },
    dayWidthOverride() { this.persistView() },
    jumpTo: {
      immediate: true,
      handler(taskId: number | null) {
        if (taskId == null) return
        this.revealAndSelect(taskId)
        this.$emit('jumped')
      },
    },
  },
  computed: {
    actLookup(): Map<number, Activity> {
      const m = new Map<number, Activity>()
      for (const a of this.data.activities) m.set(a.task_id, a)
      return m
    },
    selectedActivity(): Activity | null | undefined {
      return this.selectedTaskId != null ? this.actLookup.get(this.selectedTaskId) : null
    },
    wbsParentOf(): Map<number, number> {
      return wbsParentMap(this.data.wbs_tree || [])
    },
    activitiesByWbs(): Map<number, Activity[]> {
      return activitiesByWbs(this.data.activities)
    },
    rollups(): Map<number, Rollup> {
      return computeRollups(this.data.wbs_tree || [], this.activitiesByWbs, this.baselineByCode, null)
    },
    rollupsFiltered(): Map<number, Rollup> | null {
      const matched = this.matchedTaskIds
      return matched ? computeRollups(this.data.wbs_tree || [], this.activitiesByWbs, this.baselineByCode, a => matched.has(a.task_id)) : null
    },
    activeRollups(): Map<number, Rollup> {
      return this.isFilterActive && this.rollupsFiltered ? this.rollupsFiltered : this.rollups
    },
    // Spans both schedules when baseline ghosts are visible, so a baseline that runs
    // past the current programme still lands inside the drawn grid.
    timelineBounds(): { rangeStart: Date; rangeEnd: Date } {
      const p = this.data.project
      let { start, end } = { start: p.earliest_start, end: p.latest_end }
      if (this.baseline && this.showBaseline) {
        const b = this.baseline.project
        ;({ start, end } = unionRange(start, end, b.earliest_start, b.latest_end))
      }
      // A key date or period past the programme's ends still has to land on the chart.
      const span = this.markupShown ? markupSpan(this.markup) : null
      if (span) ({ start, end } = unionRange(start, end, span.start + 'T00:00:00', span.end + 'T00:00:00'))
      return timelineRange(start, end)
    },
    rangeStart(): Date {
      return this.timelineBounds.rangeStart
    },
    rangeEnd(): Date {
      return this.timelineBounds.rangeEnd
    },
    dayWidth(): number {
      return dayWidthFor(this.zoom, this.dayWidthOverride)
    },
    totalWidth(): number {
      return totalWidth(this.rangeStart, this.rangeEnd, this.dayWidth)
    },
    bodyHeight(): number {
      return this.rows.length * ROW_HEIGHT
    },
    // The pages the grid is drawn as. On screen: one page with every row, its header and
    // label column following the scroll position.
    // While printing: one page per sheet, each with as many rows as fit below the
    // sheet's title line and the repeated column header.
    gridPages(): GridPage[] {
      if (!this.printing) {
        const { from, to } = visibleRowRange(this.scrollTopPx, this.viewportH, ROW_HEIGHT, this.rows.length)
        return [{ screen: true, start: 0, from, to, rows: this.rows.slice(from, to), bodyHeight: this.bodyHeight, top: this.scrollTopPx, left: this.scrollLeftPx }]
      }
      const perPage = rowsPerPrintPage(usableHeightPx(this.printPaperSize, PRINT_BUFFER_PX), PRINT_TITLE_HEIGHT + this.HEADER_HEIGHT, ROW_HEIGHT)
      return printPageRanges(this.rows.length, perPage).map(({ start, end }) => ({
        screen: false, start, from: start, to: end, rows: this.rows.slice(start, end), bodyHeight: (end - start) * ROW_HEIGHT, top: 0, left: 0,
      }))
    },
    yearTicks(): Tick[] {
      return yearTicks(this.rangeStart, this.rangeEnd, this.dayWidth)
    },
    // Months read as the band at day/week zoom; at month/quarter zoom the months are
    // already the ticks, so the band steps up to years.
    // The zoom the header ticks follow: the chosen one on screen; on a printed sheet,
    // whose day width is fitted to the paper, the one that suits that width.
    tickZoom(): Zoom {
      // A continuous zoom (fitted, wheel or print) labels the header for its actual day width.
      return this.printing || this.dayWidthOverride ? zoomForDayWidth(this.dayWidth) : this.zoom
    },
    bandTicks(): Tick[] {
      return thinTicks(this.tickZoom === 'day' || this.tickZoom === 'week'
        ? monthBandTicks(this.rangeStart, this.rangeEnd, this.dayWidth)
        : yearTicks(this.rangeStart, this.rangeEnd, this.dayWidth), 8)
    },
    monthTicks(): Tick[] {
      return monthTicks(this.rangeStart, this.rangeEnd, this.dayWidth)
    },
    weekTicks(): Tick[] {
      return weekTicks(this.rangeStart, this.rangeEnd, this.dayWidth)
    },
    dayTicks(): Tick[] {
      return dayTicks(this.rangeStart, this.rangeEnd, this.dayWidth)
    },
    detailTicks(): Tick[] {
      if (this.tickZoom === 'month' || this.tickZoom === 'quarter') return thinTicks(this.monthTicks)
      if (this.tickZoom === 'week') return thinTicks(this.weekTicks)
      return thinTicks(this.dayTicks)
    },
    secondaryMonthGridlines(): Tick[] {
      return this.tickZoom === 'day' || this.tickZoom === 'week' ? this.monthTicks : []
    },
    weekendRects(): { x: number; w: number }[] {
      if (this.tickZoom !== 'day') return []
      return weekendRects(this.dayTicks, this.dayWidth)
    },
    todayX(): number | null {
      const today = new Date()
      if (today < this.rangeStart || today > this.rangeEnd) return null
      return Math.round(((today.getTime() - this.rangeStart.getTime()) / 86400000) * this.dayWidth)
    },
    dataDateX(): number | null {
      if (!this.data.project.data_date) return null
      const dd = new Date(this.data.project.data_date)
      if (isNaN(dd.getTime()) || dd < this.rangeStart || dd > this.rangeEnd) return null
      const x = Math.round(((dd.getTime() - this.rangeStart.getTime()) / 86400000) * this.dayWidth)
      // When the file is fresh, data date ≈ today — don't stack two flags on one pixel.
      return this.todayX !== null && Math.abs(x - this.todayX) < 3 ? null : x
    },
    // Print has no "Today" marker at all (today's date isn't meaningful once printed
    // and later read), so the data date always shows, unlike the on-screen version.
    printDataDateX(): number | null {
      if (!this.data.project.data_date) return null
      const dd = new Date(this.data.project.data_date)
      if (isNaN(dd.getTime()) || dd < this.rangeStart || dd > this.rangeEnd) return null
      return Math.round(((dd.getTime() - this.rangeStart.getTime()) / 86400000) * this.dayWidth)
    },
    // The printout numbers each note in row order over what is printed (collapsed and
    // filtered-out activities are left out, as their bars are).
    // Closed notes are not drawn unless the Notes filter asks for them.
    shownNotes(): Annotations { return visibleNotes(this.annotations, this.filter.notes) },
    noteNumbers(): Map<number, number> {
      const m = new Map<number, number>()
      for (const row of this.rows) {
        if (row.type === 'activity' && this.shownNotes[row.activity.task_id]) m.set(row.activity.task_id, m.size + 1)
      }
      return m
    },
    printNotes(): { num: number; code: string; name: string; severity: Severity | null; status: NoteStatus; note: string }[] {
      const out = []
      for (const row of this.rows) {
        if (row.type !== 'activity') continue
        const num = this.noteNumbers.get(row.activity.task_id)
        const a = this.shownNotes[row.activity.task_id]
        if (num && a) out.push({ num, code: row.activity.task_code, name: row.activity.task_name, severity: a.severity, status: a.status, note: a.note })
      }
      return out
    },
    hasMarkup(): boolean {
      return this.markup.keyDates.length + this.markup.periods.length + this.markup.groups.length + this.markup.texts.length > 0
    },
    // Activity code → highlight colour; empty (nothing dimmed) unless a group is on.
    hlColors(): Map<string, MarkColor> {
      return this.markupShown ? highlightColors(this.markup.groups) : new Map()
    },
    markupShown(): boolean {
      return this.showMarkup && this.hasMarkup
    },
    markupDefaultDate(): string {
      const dd = this.data.project.data_date
      if (dd) return dd.slice(0, 10)
      const t = new Date()
      return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`
    },
    /** Where each key-date chip and period name sits in the header, in lanes so none covers
     *  another, the year/month names or the data-date badge. Laid out as on screen. */
    headerLayout() {
      const pg = { screen: true } as GridPage
      const fixed = this.bandTicks.filter(t => this.bandLabelPad(pg, t) >= 0)
        .map(t => ({ id: 'b' + t.x, left: t.x + this.bandLabelPad(pg, t), width: t.label.length * 8 }))
      const dx = this.ddX(pg)
      if (dx !== null) fixed.push({ id: 'dd', left: dx, width: DD_CHIP_WIDTH })
      const movable = this.markupShown ? [
        ...this.markupKeyDates.filter(k => k.label).map(k => ({ id: 'k' + k.id, left: k.x, width: labelWidth(k.label) })),
        ...this.markupPeriods.filter(p => p.label).map(p => ({ id: 'p' + p.id, left: p.x + 4, width: Math.min(labelWidth(p.label), p.w - 4) })),
      ] : []
      return layoutHeaderLabels(fixed, movable)
    },
    /** The header grows by one lane for each extra row of markup labels. */
    HEADER_HEIGHT(): number {
      return HEADER_BASE + (this.headerLayout.lanes - 1) * LANE_HEIGHT
    },
    markupKeyDates(): KeyDateMark[] {
      return keyDateMarks(this.markup, this.dateToX, this.totalWidth)
    },
    markupPeriods(): PeriodBand[] {
      return periodBands(this.markup, this.dateToX, this.dayWidth, this.totalWidth)
    },
    codeTypesAvailable(): string[] {
      return this.data.project.has_activity_codes ? this.data.project.activity_code_types : []
    },
    isolationActive(): boolean {
      return this.isolatedIds !== null
    },
    isFilterActive(): boolean {
      return this.isolationActive || isFilterSet(this.filter)
    },
    matchedTaskIds(): Set<number> | null {
      // Isolation takes precedence over the text/status/code filters: the trace IS the view.
      if (this.isolatedIds) return this.isolatedIds
      if (!this.isFilterActive) return null
      const ctx = { annotations: this.annotations, isCritical: this.isBasisCritical }
      const ids = new Set<number>()
      for (const a of this.data.activities) if (matchesFilter(a, this.filter, ctx)) ids.add(a.task_id)
      return ids
    },
    // The slip column belongs to the two-schedule view: it shows whenever the compared
    // schedule's bars are drawn beside the current ones.
    showSlip(): boolean {
      return !!this.baseline && this.showBaseline
    },
    baselineByCode(): Map<string, Activity> | null {
      if (!this.baseline) return null
      const m = new Map<string, Activity>()
      for (const a of this.baseline.activities) m.set(a.task_code, a)
      return m
    },
    // One label per active filter, for the printout's title line.
    activeFilterChips(): { id: string; label: string }[] {
      return filterChips(this.filter, this.data.project.data_date)
    },
    emptyFilterHint(): string {
      return emptyFilterHint(this.filter)
    },
    expansionState(): ExpansionState {
      return { filterActive: this.isFilterActive, expanded: this.expandedWbs, filterCollapsed: this.filterCollapsed }
    },
    filtersActive(): boolean {
      return this.matchCount !== this.data.activities.length
    },
    matchCount(): number {
      return this.matchedTaskIds ? this.matchedTaskIds.size : this.data.activities.length
    },
    rows(): Row[] {
      return buildRows({
        tree: this.data.wbs_tree || [],
        activities: this.data.activities,
        byWbs: this.activitiesByWbs,
        rollups: this.activeRollups,
        // Non-null whenever a filter is active: an active filter always yields a match set.
        matched: this.isFilterActive ? this.matchedTaskIds : null,
        isExpanded: id => isBranchOpen(this.expansionState, id),
        activityRow: (a, level) => buildActivityRow(a, level, this.dateToX, this.dayWidth, this.criticalBasis),
      })
    },
    // The bar states among the activities the filters leave in, for the legend.
    legendStates(): Set<string> {
      const out = new Set<string>()
      const matched = this.matchedTaskIds
      for (const a of this.data.activities) {
        if (matched && !matched.has(a.task_id)) continue
        for (const c of classifyActivity(a, this.criticalBasis).split(' ')) out.add(c)
        if (isMilestone(a)) out.add('milestone')
      }
      return out
    },
    rowIndexByTaskId(): Map<number, number> {
      return rowIndexByTaskId(this.rows)
    },
    links(): Link[] {
      // Chain tracing draws its links regardless of the Links toggle — they're the point.
      if (!this.showLinks && !this.isolationActive) return []
      // Normal mode: "Critical" scope draws just critical-to-critical links (per the
      // selected basis) to keep large schedules legible; "All" draws every relationship.
      // Isolation always draws every relationship between traced activities, with
      // non-critical ones styled as "chain" links.
      return buildLinks(this.rows, this.rowIndexByTaskId, {
        criticalOnly: !this.isolationActive && this.linksScope === 'critical',
        basis: this.criticalBasis, toX: this.dateToX, rowHeight: ROW_HEIGHT,
      })
    },
    progressLinePoints(): { x: number; y: number }[] {
      return this.showProgressLine ? progressPoints(this.rows, ROW_HEIGHT) : []
    },
    progressLinePath(): string {
      if (this.progressLinePoints.length < 2) return ''
      return 'M' + this.progressLinePoints.map(p => `${p.x},${p.y}`).join(' L')
    },
  },
  methods: {
    noteClass,
    dateToX(dateStr: string | null | undefined): number | null {
      return dateToX(dateStr, this.rangeStart, this.dayWidth)
    },
    isBasisCritical(a: Activity): boolean {
      return isBasisCritical(a, this.criticalBasis)
    },
    // The number a reviewer reads most often, now in the grid rather than only in
    // the drawer — same severity bands as the bars.
    floatCellClass: floatClass,
    wbsBarStyle(row: WbsRow): Record<string, string> {
      if (!row.start || !row.finish) return { display: 'none' }
      const x = this.dateToX(row.start.toISOString())
      const xEnd = this.dateToX(row.finish.toISOString())
      // `?? 0` mirrors JS's null-to-0 coercion in subtraction.
      return { left: x + 'px', width: Math.max((xEnd ?? 0) - (x ?? 0), 3) + 'px' }
    },
    // The data-date line's position: on screen it yields to a nearby Today line; a printed
    // sheet has no Today line, so it always shows.
    // The drawn window of a page, in the grid's pixels: the overlays cover just these rows.
    winTop(pg: GridPage): number {
      return this.HEADER_HEIGHT + (pg.from - pg.start) * ROW_HEIGHT
    },
    winHeight(pg: GridPage): number {
      return (pg.to - pg.from) * ROW_HEIGHT
    },
    // Links and progress dots that cross the drawn window (a link may start or end outside it).
    linksIn(pg: GridPage): Link[] {
      const top = pg.from * ROW_HEIGHT
      const bottom = pg.to * ROW_HEIGHT
      return this.links.filter(l => l.yMax >= top && l.yMin <= bottom)
    },
    progressDotsIn(pg: GridPage): { x: number; y: number }[] {
      const top = pg.from * ROW_HEIGHT
      const bottom = pg.to * ROW_HEIGHT
      return this.progressLinePoints.filter(p => p.y >= top && p.y <= bottom)
    },
    // A month (or year) label the data-date badge would cover moves to just after the
    // badge. Widths are estimates from the fonts' sizes: close enough to clear the text.
    // The header's band ticks for one page, each with the left padding its label needs to clear
    // the data-date chip (negative: hidden).
    bandTicksFor(pg: GridPage): (Tick & { pad: number })[] {
      return this.bandTicks.map(t => ({ ...t, pad: this.bandLabelPad(pg, t) }))
    },
    bandLabelPad(pg: GridPage, t: Tick): number {
      const dx = this.ddX(pg)
      const pad = 6
      if (dx === null) return pad
      const chipEnd = dx + DD_CHIP_WIDTH
      const labelStart = t.x + pad
      const labelEnd = labelStart + t.label.length * 8
      if (!(dx < labelEnd && chipEnd > labelStart)) return pad
      // Moved past the badge, unless that runs into the next label: then it is hidden.
      const moved = Math.max(pad, chipEnd + 6 - t.x)
      const next = this.bandTicks.find(n => n.x > t.x)
      return next && t.x + moved + t.label.length * 8 > next.x ? -1 : moved
    },
    laneTop(lane: number): number {
      return 4 + lane * LANE_HEIGHT
    },
    ddX(pg: GridPage): number | null {
      return pg.screen ? this.dataDateX : this.printDataDateX
    },
    // A WBS row's finish is the latest finish under it, as shown in its Finish cell; it is
    // measured against the latest compared finish of the same activities.
    slipCell(a: Activity): SlipCell { return activitySlip(a, this.baselineByCode) },
    wbsSlipCell(row: WbsRow): SlipCell { return wbsSlip(row) },
    ghostFor(a: Activity): { x: number | null; w: number; label: string } | null {
      if (!this.showBaseline || !this.baselineByCode) return null
      const b = this.baselineByCode.get(a.task_code)
      if (!b) return null
      const s = displayStart(b)
      const e = displayEnd(b)
      if (!s) return null
      const x = this.dateToX(s)
      const xEnd = e ? this.dateToX(e) : x
      return {
        x,
        w: Math.max((xEnd ?? 0) - (x ?? 0), 3), // `?? 0` mirrors JS's null-to-0 coercion
        label: `${formatDateShort(s)}${e && e !== s ? ' → ' + formatDateShort(e) : ''}`,
      }
    },
    // The open branches and the steps that change them are utils/ganttExpansion.
    applyExpansion(patch: ExpansionPatch) {
      if (patch.expanded) this.expandedWbs = patch.expanded as Set<WbsKey>
      if (patch.filterCollapsed) this.filterCollapsed = patch.filterCollapsed as Set<WbsKey>
    },
    toggleWbs(wbsId: WbsKey) { this.applyExpansion(toggleBranch(this.expansionState, wbsId)) },
    expandAll() { this.applyExpansion(expandAllBranches(this.expansionState, this.data.wbs_tree || [])) },
    collapseAll() { this.applyExpansion(collapseAllBranches(this.expansionState, this.data.wbs_tree || [])) },
    expandOneLevel() { this.applyExpansion(expandLevel(this.expansionState, this.data.wbs_tree || [])) },
    collapseOneLevel() { this.applyExpansion(collapseLevel(this.expansionState, this.data.wbs_tree || [])) },
    onWbsAction(action: WbsAction) {
      if (action === 'collapse-all') this.collapseAll()
      else if (action === 'collapse-level') this.collapseOneLevel()
      else if (action === 'expand-level') this.expandOneLevel()
      else this.expandAll()
    },
    nextColor,
    // Same 0h / negative / ≤80h(10d) severity bands used everywhere else in the app,
    // applied to the whole stat tile so float is legible without reading the number.
    formatDate,
    formatDateShort,
    barTitle,
    milestoneTitle,
    formatLag,
    formatHours,
    formatFloat,
    statusLabel,
    relTypeLabel,
    cstrLabel,
    displayStart,
    displayEnd,
    severityLabel(s: Severity): string { return SEVERITY_LABELS[s] },

    // ── Note callouts ────────────────────────────────────────────────────
    calloutAnchorX,


  },
})
</script>

<style scoped>
.gantt-wrap { border: 1px solid var(--gray-300); border-radius: var(--radius-md); overflow: hidden; background: var(--white); margin-bottom: 0; box-shadow: 0 1px 3px rgba(28,25,23,0.06); font-family: var(--font-ui); }
.gantt-wrap.is-fullscreen { border-radius: 0; display: flex; flex-direction: column; height: 100vh; }
.gantt-wrap.is-fullscreen .gantt-body { flex: 1; min-height: 0; display: flex; }

.gantt-wrap.is-fullscreen .gantt-scroll { flex: 1; height: auto !important; max-height: none; }

/* Wraps just the scroll viewport so the detail drawer can anchor to its exact bounds
   (top/bottom) regardless of how tall the strip/controls/filter-bar above it are. */
.gantt-body { position: relative; display: flex; align-items: stretch; }

/* Thin ink strip: title + the one highest-value toggle. Everything else lives in the
   light control row below, so there's no large dark panel to justify visually. */

.filter-select { padding: 6px 8px; border: 1px solid var(--gray-300); border-radius: var(--radius-sm); font: var(--text-small); background: var(--white); }
.filter-check { font: var(--text-small); color: var(--gray-700); display: flex; align-items: center; gap: 4px; cursor: pointer; }
.filter-count { font: var(--text-small); color: var(--gray-500); margin-left: auto; }
.g-controls-toggle { display: none; align-items: center; gap: 6px; align-self: flex-start; margin: 6px var(--space-3); padding: 4px 12px; border: 1px solid var(--line); border-radius: 14px; background: var(--panel); color: var(--ink-2); font: var(--text-small); cursor: pointer; }
.g-controls-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
@media (max-width: 760px) {
  .g-controls-toggle { display: inline-flex; }
  .ctl-folded { display: none; }
}
.filter-strip .filter-count { margin-left: 4px; white-space: nowrap; font: var(--text-small); color: var(--ink-3); font-family: var(--font-mono); }
.return-chip { display: inline-flex; align-items: center; background: var(--nav); color: var(--nav-ink); border: none; border-radius: 12px; padding: 3px 12px; font: var(--text-small); font-weight: 600; cursor: pointer; }
.return-chip:hover { opacity: 0.9; }
.isolation-chip { display: inline-flex; align-items: center; gap: 8px; background: var(--accent-soft); color: var(--accent); border: 1px solid var(--accent); border-radius: 12px; padding: 2px 4px 2px 10px; font: var(--text-small); font-weight: 600; }
.isolation-exit { border: none; background: var(--accent); color: var(--on-solid); border-radius: 9px; padding: 2px 9px; font: var(--text-small); font-weight: 600; cursor: pointer; }
.isolation-exit:hover { opacity: 0.9; }

/* Fixed height, not max-height: with a collapsed WBS the viewport used to shrink to
   the handful of visible rows, leaving a cramped partial canvas. A constant-height
   viewport keeps the full working area available no matter how much is expanded. */
.gantt-scroll { flex: 1; min-width: 0; overflow: auto; scrollbar-width: thin; scrollbar-color: var(--line) transparent; height: calc(100dvh - 288px); min-height: 320px; position: relative; cursor: grab; }
.gantt-scroll.panning { cursor: grabbing; }
/* Controls + filter bar wrap taller on narrow screens — leave more room above the grid */
@media (max-width: 900px) {
  .gantt-scroll { height: calc(100dvh - 400px); min-height: 320px; }
}
.gantt-grid { display: grid; grid-template-rows: 56px; grid-auto-rows: 26px; position: relative; }


.hl-pick { margin-left: 6px; font: var(--text-small); padding: 3px 6px; }
.isolation-save { background: var(--panel); color: var(--accent); border: 1px solid var(--accent); }

.g-resize-handle { position: absolute; top: 0; width: 7px; margin-left: -3px; cursor: col-resize; z-index: 8; background: transparent; }
.g-resize-handle:hover, .g-resize-handle.resizing { background: var(--accent-soft); }



.g-empty { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--space-2); z-index: 6; background: var(--white); }
.g-empty-title { font: var(--text-h3); color: var(--ink); margin: 0; }
.g-empty-sub { font: var(--text-small); color: var(--gray-700); margin: 0; }



.detail-actions { margin-top: 10px; }
.btn-isolate { color: var(--accent); border-color: var(--accent); font-weight: 600; }
.btn-isolate:hover { background: var(--accent-soft); }
.trace-hint { display: block; font-size: 13px; color: var(--accent); font-weight: 600; background: var(--accent-soft); border-radius: var(--radius-sm); padding: 6px 9px; }

/* Duration/float lead the grid — the two numbers a reviewer needs first, sized to read
   at a glance instead of buried in an inline sentence. */

.print-title { display: none; }

@media print {
  @page { size: landscape; margin: 10mm; }
  .view-bar, .gantt-toolbar, .filter-strip, .g-empty, .g-resize-handle, .g-callout-x { display: none !important; }
  .gantt-wrap, .gantt-wrap.is-fullscreen { border: none; box-shadow: none; height: auto; overflow: visible; display: block; }
  .gantt-body { display: block !important; }
  /* The printout is the screen's grid, drawn once per sheet (gridPages): each sheet is a
     self-contained block of fixed height with its own header and its own links overlay,
     clipped to its rows. Never one grid paginated by the browser: a single canvas whose
     absolutely placed rows and overlay span several sheets is what Chromium printed
     wrongly (a repeated fixed header hid rows; a scale-to-fit transform corrupted the
     links). */
  .gantt-scroll { height: auto !important; min-height: 0 !important; overflow: visible !important; }
  .gantt-print-page { break-after: page; break-inside: avoid; }
  .gantt-print-page.gantt-print-last { break-after: auto; }
  .print-title { display: flex; flex-wrap: wrap; gap: 0 16px; align-items: baseline; height: 18px; margin-bottom: 6px; overflow: hidden; white-space: nowrap; font: 11px/18px var(--font-ui); color: var(--ink-soft); }
  .print-title strong { font-size: 13px; color: var(--ink); }
  .print-pageno { margin-left: auto; font-family: var(--font-mono); }
  * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
}
</style>
