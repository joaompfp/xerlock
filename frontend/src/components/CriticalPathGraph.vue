<template>
  <div
    class="graph-wrap"
    :class="{ 'is-fullscreen': isFullscreen }"
    :style="{ '--print-w': printTargetSize.w + 'px', '--print-h': printTargetSize.h + 'px' }"
    ref="wrapEl"
  >
    <div class="view-bar">
      <div class="strip-title">
        <span class="strip-sub">{{ activities.length }} activities &middot; {{ visibleIds.size }} shown</span>
      </div>
      <select v-model="printPaperSize" class="btn-tiny paper-size-select" title="Paper size to fit the printout to">
        <option v-for="(p, key) in paperSizes" :key="key" :value="key">{{ p.label }}</option>
      </select>
      <button class="btn-tiny" @click="printGraph">Print</button>
      <button class="ctrl-btn ctrl-btn-accent" @click="toggleFullscreen">{{ isFullscreen ? 'Exit fullscreen' : 'Fullscreen' }}</button>
    </div>

    <div class="graph-toolbar" :class="{ 'drawer-open': selected }">
      <div class="legend">
        <span class="legend-item"><i class="dot dot-critical"></i>Critical (TF&le;0)</span>
        <span class="legend-item"><i class="dot dot-near"></i>Near-critical (&le;10d float)</span>
        <span class="legend-item"><i class="dot dot-other"></i>Expanded</span>
        <span class="legend-item"><i class="lg-node-neg"></i>Negative float (late)</span>
        <span class="legend-item"><i class="diamond"></i>Milestone</span>
      </div>
      <div class="toolbar-actions">
        <span v-if="isolatedIds" class="isolation-chip">
          Chain trace &middot; {{ isolatedIds.size }} {{ isolatedIds.size === 1 ? 'activity' : 'activities' }}
          <button class="isolation-exit" @click="exitIsolation">Show all</button>
        </span>
        <div v-else class="scope-group">
          <button v-for="sc in scopes" :key="sc.id" :class="{ active: scope === sc.id }" @click="setScope(sc.id)" :title="sc.hint">{{ sc.label }}</button>
        </div>
        <button class="tb-chip" :class="{ on: showEdgeLabels }" @click="showEdgeLabels = !showEdgeLabels"><i></i>Link type &amp; lag</button>
        <div class="zoom-adjust">
          <button class="zbtn" @click="zoomBy(1 / 1.3)">−</button>
          <button class="zbtn" @click="resetView">Fit</button>
          <button class="zbtn" @click="zoomBy(1.3)">+</button>
        </div>
        <span class="gesture-hint">Scroll or +/− to zoom &middot; drag or arrows to pan &middot; Esc closes</span>
      </div>
    </div>

    <div class="graph-body">
    <div
      class="graph-canvas"
      ref="canvas"
      @wheel.prevent="onWheel"
      @mousedown="onPanStart"
      @mousemove="onPanMove"
      @mouseup="onPanEnd"
      @mouseleave="onPanEnd"
      @touchstart="onTouchStart"
      @touchmove.prevent="onTouchMove"
      @touchend="onTouchEnd"
      :class="{ dragging: panning }"
    >
      <!-- Fills the canvas rather than sizing to the graph layout: pan/zoom happens via the
           inner <g> transform, so an SVG sized to the layout clips any content panned or
           zoomed beyond the graph's original footprint. -->
      <svg width="100%" height="100%">
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" class="arrow-normal" />
          </marker>
          <marker id="arrow-critical" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" class="arrow-critical" />
          </marker>
        </defs>
        <g class="viewport" :class="{ 'viewport-animated': animating }" :transform="`translate(${tx},${ty}) scale(${scale})`">
          <path
            v-for="e in drawnEdges"
            :key="e.id"
            :d="e.path"
            class="edge"
            :class="edgeClass(e)"
            :marker-end="edgeIsCritical(e) ? 'url(#arrow-critical)' : 'url(#arrow)'"
          >
            <title>{{ relTypeLabel(e.type) }}{{ e.lagHrs ? ` ${formatLag(e.lagHrs)} lag` : '' }}</title>
          </path>

          <g v-if="showEdgeLabels" class="edge-labels">
            <g v-for="e in drawnEdges" :key="'el' + e.id" :class="edgeClass(e)">
              <rect :x="e.mx - e.label.length * 3 - 4" :y="e.my - 8" :width="e.label.length * 6 + 8" height="15" rx="3" class="edge-label-bg" />
              <text :x="e.mx" :y="e.my + 3.5" text-anchor="middle" class="edge-label">{{ e.label }}</text>
            </g>
          </g>

          <g
            v-for="n in drawnNodes"
            :key="n.id"
            class="node"
            :class="nodeClass(n)"
            :transform="`translate(${n.x - n.width / 2}, ${n.y - n.height / 2})`"
            @click.stop="selectNode(n)"
          >
            <title>{{ n.code }} — {{ n.name }}
{{ n.fullRangeLabel }} ({{ n.durationLabel }})</title>
            <rect :width="n.width" :height="n.height" rx="8" class="node-rect" />
            <rect v-if="n.negativeFloat" :width="n.width" height="4" rx="2" class="node-neg-flag" />
            <!-- Zoomed far out the text is unreadable: each box is drawn alone, in its colour. -->
            <template v-if="detailed">
            <circle v-if="annotations[n.id]" :cx="n.width - 9" cy="12" r="3.5" class="node-annotation-flag" :class="noteClass(annotations[n.id].severity, annotations[n.id].status)">
              <title>{{ annotations[n.id].note }}</title>
            </circle>
            <!-- Name-led: the thing a reviewer scans for, with float beside it. -->
            <rect v-if="n.milestone" x="14" y="15" width="9" height="9" class="node-mile-icon" transform="rotate(45 18.5 19.5)" />
            <text class="node-name" :x="n.milestone ? 30 : 12" y="23">{{ truncate(n.name, n.milestone ? 20 : 23) }}</text>
            <text class="node-float" :x="n.width - 12" y="23" text-anchor="end" :class="{ 'node-meta-neg': n.negativeFloat }">{{ n.floatDaysLabel }}</text>
            <text class="node-meta" x="12" y="42">
              <tspan v-if="n.rank" class="node-rank">{{ n.rank }}</tspan><tspan v-if="n.rank" class="node-sep"> · </tspan><tspan class="node-code">{{ n.code }}</tspan>
            </text>
            <text class="node-meta" :x="n.width - 12" y="42" text-anchor="end">{{ n.durationLabel }} · {{ n.dateRangeLabel }}</text>
            <g
              v-if="n.hiddenCount > 0"
              class="expand-btn"
              :transform="`translate(${n.width - 46}, ${n.height - 9})`"
              @click.stop="expandNode(n.id)"
            >
              <rect x="0" y="0" width="46" height="18" rx="9" />
              <text x="23" y="12.5" text-anchor="middle">+{{ n.hiddenCount }} more</text>
            </g>
            </template>
          </g>
        </g>
      </svg>
    </div>

    <ActivityDetailDrawer
      :activity="selected"
      :lookup="actLookup"
      :annotations="annotations"
      :visible-ids="visibleIds"
      :project-name="projectName"
      @close="selectedId = null"
      @select="revealAndSelect"
      @annotate="(id, patch) => $emit('annotate', id, patch)"
      @unannotate="id => $emit('unannotate', id)"
    >
      <template #actions>
        <div class="detail-actions">
          <button v-if="!isolationActive" class="btn-tiny-light btn-isolate" @click="isolateSelected" title="Clear the diagram down to just this activity, then click predecessors/successors below to rebuild its chain link by link">
            Isolate &amp; trace chain
          </button>
          <span v-else class="trace-hint">Tracing — click a predecessor or successor below to add it and walk the chain.</span>
        </div>
      </template>
    </ActivityDetailDrawer>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { layerNetwork } from '../utils/networkLayout'
import ActivityDetailDrawer from './ActivityDetailDrawer.vue'
import { formatDate, formatHours, formatLag, statusLabel, isMilestone, formatFloat, formatDateRange } from '../utils/format'
import fullscreenMixin from '../mixins/fullscreen'
import { relTypeLabel, cstrLabel, displayStart, displayEnd } from '../utils/p6'
import { PAPER_SIZES, usableWidthPx, usableHeightPx } from '../utils/paper'
import type { Activity } from '../types/schedule'
import { noteClass, type Annotations } from '../utils/annotations'

const NEAR_CRITICAL_THRESHOLD_HRS = 80 // 10 working days

/** A visible activity's column along the logic, and its place within that column. */
interface RankedNode { id: number; a: Activity; rank: number; order: number }
// Below this zoom a node's text is too small to read, so nodes are drawn as plain boxes.
const DETAIL_MIN_SCALE = 0.45
const NODE_WIDTH = 236
const NODE_HEIGHT = 56
const RANK_GAP_X = 50 // column gap in our own wrapped grid
const STACK_GAP_Y = 14 // gap between same-rank siblings stacked in one column
const ROW_GAP_Y = 46 // gap between wrapped rows
const CANVAS_PADDING = 30
// Usable print area per paper size, landscape: (dimension - 2x10mm margin) at 96 CSS
// px/inch, minus a ~15px safety buffer. Unlike the Gantt (a long row list needing real
// pagination), this diagram is a 2D layout — it just needs to fit on ONE page, so both
// width and height matter, not only width.
// 20px safety buffer: tuned against this diagram's printed output — deliberately
// not the Gantt's value (see utils/paper.ts).
const PRINT_BUFFER_PX = 20

type Scope = 'chain' | 'near' | 'full'
type PaperKey = keyof typeof PAPER_SIZES

interface Point { x: number; y: number }
interface Pinch { dist: number; mx: number; my: number }

interface GraphNode {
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
  floatHrs: number | null
  durationLabel: string
  rank: number | null
  floatDaysLabel: string
  dateRangeLabel: string
  fullRangeLabel: string
  hiddenCount: number
}

interface EdgeMeta {
  id: string
  from: number
  to: number
  type: string
  lagHrs: number
}

interface GraphEdge extends EdgeMeta {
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

interface GraphLayout {
  nodes: GraphNode[]
  edges: GraphEdge[]
  width: number
  height: number
}

// Per-instance plumbing kept off data() on purpose: it must not be reactive (and Vue
// does not proxy `_`-prefixed data keys anyway), so it is assigned straight onto `this`.
interface Internals {
  _onKeydown?: (e: KeyboardEvent) => void
  _onDocMousedown?: (e: MouseEvent) => void
  _resizeObserver?: ResizeObserver
  _animTimer?: ReturnType<typeof setTimeout>
  _pendingFit?: boolean
  _fitDone?: boolean
  _pinch?: Pinch | null
}
const internals = (vm: object): Internals => vm as Internals

export default defineComponent({
  name: 'CriticalPathGraph',
  mixins: [fullscreenMixin],
  props: {
    activities: { type: Array as PropType<Activity[]>, required: true },
    annotations: { type: Object as PropType<Annotations>, default: () => ({}) },
    visible: { type: Boolean, default: true },
    projectName: { type: String, default: '' },
  },
  emits: ['annotate', 'unannotate'],
  components: { ActivityDetailDrawer },
  data() {
    return {
      expandedExtra: new Set<number>(), // task_ids manually revealed beyond the current scope
      // Replaces a "Reset to critical path" button that only made sense after you had
      // already expanded something.
      scope: 'near' as Scope,
      scopes: [
        { id: 'chain', label: 'Critical chain', hint: 'Only the activities driving the finish date' },
        { id: 'near', label: '+ near-critical', hint: 'Adds activities with 10 days of float or less that touch the chain' },
        { id: 'full', label: 'Full network', hint: 'Every activity in the file' },
      ] as { id: Scope; label: string; hint: string }[],
      showEdgeLabels: true,
      isolatedIds: null as Set<number> | null, // when set, the diagram shows ONLY this traced chain
      selectedId: null as number | null,
      scale: 1,
      tx: 40,
      ty: 40,
      panning: false,
      panStart: null as Point | null,
      animating: false,
      canvasWidth: 900,
      canvasHeight: 600,
      // While printing every node is drawn in full, whatever the screen shows.
      printing: false,
      printPaperSize: 'a4' as PaperKey,
      paperSizes: PAPER_SIZES,
    }
  },
  mounted() {
    const priv = internals(this)
    window.addEventListener('keydown', priv._onKeydown = (e: KeyboardEvent) => {
      if (!this.$el || this.$el.offsetParent === null) return
      if (e.key === 'Escape') {
        if (this.selectedId != null) { this.selectedId = null; return }
        if (this.isolationActive) this.exitIsolation()
        return
      }
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')
      if (typing || e.ctrlKey || e.metaKey || e.altKey) return
      // Arrows pan, + and − zoom: the diagram without a mouse.
      const step = e.shiftKey ? 400 : 120
      const pan: Record<string, [number, number]> = { ArrowLeft: [step, 0], ArrowRight: [-step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] }
      if (pan[e.key]) {
        e.preventDefault()
        this.tx += pan[e.key][0]
        this.ty += pan[e.key][1]
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault()
        this.zoomBy(1.3)
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault()
        this.zoomBy(1 / 1.3)
      }
    })
    // Clicks on app chrome outside this component dismiss the fixed drawer overlay.
    document.addEventListener('mousedown', priv._onDocMousedown = (e: MouseEvent) => {
      if (this.selectedId != null && this.$el.offsetParent !== null && !this.$el.contains(e.target as Node | null)) {
        this.selectedId = null
      }
    })
    const canvas = this.$refs.canvas as HTMLElement | undefined
    if (canvas) {
      this.canvasWidth = canvas.clientWidth
      this.canvasHeight = canvas.clientHeight
      priv._resizeObserver = new ResizeObserver(entries => {
        for (const entry of entries) {
          this.canvasWidth = entry.contentRect.width
          this.canvasHeight = entry.contentRect.height
        }
      })
      priv._resizeObserver.observe(canvas)
    }
    this.$nextTick(this.resetView)
  },
  beforeUnmount() {
    const priv = internals(this)
    if (priv._onKeydown) window.removeEventListener('keydown', priv._onKeydown)
    if (priv._onDocMousedown) document.removeEventListener('mousedown', priv._onDocMousedown)
    priv._resizeObserver?.disconnect()
    clearTimeout(priv._animTimer)
  },
  watch: {
    activities() {
      this.expandedExtra = new Set()
      this.selectedId = null
      this.$nextTick(this.resetView)
    },
    visible(v: boolean) {
      // Tabs stay mounted (v-show); the canvas measures 0x0 while hidden, so both the
      // mount-time layout (snake wrap uses canvasWidth) and fit are garbage. Flag a
      // pending fit — it runs from the canvasWidth watcher once the ResizeObserver
      // delivers the real width, i.e. after the layout has re-wrapped correctly.
      const priv = internals(this)
      if (v && !priv._fitDone) {
        priv._pendingFit = true
      }
    },
    canvasWidth(w: number) {
      const priv = internals(this)
      if (priv._pendingFit && w > 0) {
        priv._pendingFit = false
        priv._fitDone = true
        this.$nextTick(this.resetView)
      }
    },
  },
  computed: {
    actLookup(): Map<number, Activity> {
      const m = new Map<number, Activity>()
      for (const a of this.activities) m.set(a.task_id, a)
      return m
    },
    criticalIds(): Set<number> {
      return new Set(this.activities.filter(a => a.is_critical).map(a => a.task_id))
    },
    // Position along the driving chain, so the diagram reads as an ordered
    // sequence rather than a bag of boxes.
    rankById(): Map<number, number> {
      const m = new Map<number, number>()
      const chain = this.activities
        .filter(a => this.criticalIds.has(a.task_id))
        .sort((a, b) => (displayStart(a) || '').localeCompare(displayStart(b) || ''))
      chain.forEach((a, i) => m.set(a.task_id, i + 1))
      return m
    },
    baseVisibleIds(): Set<number> {
      const crit = this.criticalIds
      if (this.scope === 'chain') return new Set(crit)
      if (this.scope === 'full') return new Set(this.activities.map(a => a.task_id))
      const ids = new Set(crit)
      for (const a of this.activities) {
        if (crit.has(a.task_id)) continue
        // The null check only satisfies the type: null > 0 was already false.
        if (a.total_float_hrs != null && a.total_float_hrs > 0 && a.total_float_hrs <= NEAR_CRITICAL_THRESHOLD_HRS) {
          const touchesCritical =
            a.predecessors.some(p => crit.has(p.task_id)) || a.successors.some(s => crit.has(s.task_id))
          if (touchesCritical) ids.add(a.task_id)
        }
      }
      return ids
    },
    visibleIds(): Set<number> {
      if (this.isolatedIds) return this.isolatedIds
      const ids = new Set(this.baseVisibleIds)
      for (const id of this.expandedExtra) ids.add(id)
      return ids
    },
    printTargetSize(): { w: number; h: number } {
      return {
        w: usableWidthPx(this.printPaperSize, PRINT_BUFFER_PX),
        h: usableHeightPx(this.printPaperSize, PRINT_BUFFER_PX),
      }
    },
    isolationActive(): boolean {
      return this.isolatedIds !== null
    },
    selected(): Activity | null | undefined {
      return this.selectedId != null ? this.actLookup.get(this.selectedId) : null
    },
    // Each visible activity's rank (column along the logic) and its order within the
    // rank, crossing-minimised. Independent of the canvas width, so a resize only
    // re-flows the rows below and never repeats this.
    ranked(): { raw: RankedNode[]; edgeMeta: EdgeMeta[] } {
      const visible = this.visibleIds
      const ids: number[] = []
      const edgeMeta: EdgeMeta[] = []
      for (const id of visible) {
        const a = this.actLookup.get(id)
        if (!a) continue
        ids.push(id)
        for (const p of a.predecessors) {
          if (!visible.has(p.task_id)) continue
          edgeMeta.push({ id: `${p.task_id}->${id}`, from: p.task_id, to: id, type: p.type, lagHrs: p.lag_hrs })
        }
      }
      const placed = layerNetwork(ids, edgeMeta.map(e => [e.from, e.to]))
      const raw: RankedNode[] = ids.map(id => ({ id, a: this.actLookup.get(id)!, ...placed.get(id)! }))
      return { raw, edgeMeta }
    },
    // Re-flows the ranked graph's single wide row into wrapped, alternating-direction
    // rows — like a snake / wrapped paragraph — so long critical chains stay readable
    // instead of demanding a mile of horizontal scrolling.
    layout(): GraphLayout {
      const { raw, edgeMeta } = this.ranked
      const crit = this.criticalIds
      const visible = this.visibleIds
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
        Math.floor((this.canvasWidth - CANVAS_PADDING * 2 + RANK_GAP_X) / (NODE_WIDTH + RANK_GAP_X))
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
          nearCritical: !crit.has(r.id) && this.baseVisibleIds.has(r.id),
          negativeFloat: a.is_negative_float,
          floatHrs: a.total_float_hrs,
          durationLabel: formatHours(a.duration_hrs, a.calendar_hrs_per_day),
          // total_float_hrs is null when P6 didn't compute a float (typically completed
          // activities); a naive "> 0 ? ... : '0d float'" ternary would also silently
          // show negative float as "0d", hiding exactly the activities that most need
          // flagging — so every case (positive, zero, negative, null) is handled explicitly.
          rank: this.rankById.get(r.id) || null,
          floatDaysLabel: a.total_float_hrs == null ? '— float' : `${Math.round(a.total_float_hrs / (a.calendar_hrs_per_day || 8))}d float`,
          dateRangeLabel: formatDateRange(displayStart(a), displayEnd(a)),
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
    },
    nodes(): GraphNode[] {
      return this.layout.nodes
    },
    // The part of the graph the canvas shows (graph coordinates), with a margin so a
    // short pan never reveals an empty edge before the next render.
    viewRect(): { x0: number; y0: number; x1: number; y1: number } {
      const m = 300 / this.scale
      return {
        x0: -this.tx / this.scale - m, y0: -this.ty / this.scale - m,
        x1: (this.canvasWidth - this.tx) / this.scale + m, y1: (this.canvasHeight - this.ty) / this.scale + m,
      }
    },
    // Only what is in view is drawn: a network of thousands of activities would
    // otherwise put tens of thousands of SVG elements on the page.
    drawnNodes(): GraphNode[] {
      if (this.printing) return this.nodes
      const v = this.viewRect
      return this.nodes.filter(n => n.x + n.width / 2 >= v.x0 && n.x - n.width / 2 <= v.x1 && n.y + n.height / 2 >= v.y0 && n.y - n.height / 2 <= v.y1)
    },
    drawnEdges(): GraphEdge[] {
      if (this.printing) return this.edges
      const v = this.viewRect
      return this.edges.filter(e => e.x1 >= v.x0 && e.x0 <= v.x1 && e.y1 >= v.y0 && e.y0 <= v.y1)
    },
    detailed(): boolean {
      return this.printing || this.scale >= DETAIL_MIN_SCALE
    },
    edges(): GraphEdge[] {
      return this.layout.edges
    },
  },
  methods: {
    noteClass,
    formatDate,
    formatHours,
    formatLag,
    statusLabel,
    formatFloat,
    relTypeLabel,
    cstrLabel,
    displayStart,
    displayEnd,
    truncate(s: string | null | undefined, n: number): string {
      if (!s) return ''
      return s.length > n ? s.slice(0, n - 1) + '…' : s
    },
    nodeClass(n: GraphNode): Record<string, boolean> {
      return {
        critical: n.critical,
        'near-critical': n.nearCritical,
        other: !n.critical && !n.nearCritical,
        negative: n.negativeFloat,
        selected: this.selectedId === n.id,
        dimmed: this.selectedId != null && !this.isConnectedToSelected(n.id) && this.selectedId !== n.id,
      }
    },
    edgeClass(e: GraphEdge): Record<string, boolean> {
      return {
        'edge-critical': e.criticalEdge,
        dimmed: this.selectedId != null && e.from !== this.selectedId && e.to !== this.selectedId,
      }
    },
    edgeIsCritical(e: GraphEdge): boolean {
      return e.criticalEdge
    },
    isConnectedToSelected(id: number): boolean {
      if (this.selectedId == null) return true
      return this.edges.some(
        e => (e.from === this.selectedId && e.to === id) || (e.to === this.selectedId && e.from === id)
      )
    },
    selectNode(n: GraphNode) {
      if (this.selectedId === n.id) {
        this.selectedId = null
        return
      }
      this.selectedId = n.id
      this.$nextTick(() => this.centerOnNode(n.id))
    },
    expandNode(id: number) {
      const a = this.actLookup.get(id)
      if (!a) return
      for (const p of a.predecessors) this.expandedExtra.add(p.task_id)
      for (const s of a.successors) this.expandedExtra.add(s.task_id)
      this.expandedExtra = new Set(this.expandedExtra)
      this.$nextTick(() => this.centerOnNode(id))
    },
    revealAndSelect(id: number) {
      if (this.isolationActive) {
        // Chain tracing: clicking a predecessor/successor ADDS it to the traced set and
        // walks the selection onto it, growing the chain one link at a time.
        const next = new Set(this.isolatedIds)
        next.add(id)
        this.isolatedIds = next
        this.selectedId = id
        this.$nextTick(() => this.centerOnNode(id))
        return
      }
      if (!this.visibleIds.has(id)) {
        this.expandedExtra.add(id)
        this.expandedExtra = new Set(this.expandedExtra)
      }
      this.selectedId = id
      this.$nextTick(() => this.centerOnNode(id))
    },
    isolateSelected() {
      const id = this.selectedId
      if (id == null) return
      this.isolatedIds = new Set([id])
      this.$nextTick(() => this.centerOnNode(id))
    },
    exitIsolation() {
      const keep = this.selectedId
      this.isolatedIds = null
      // Re-reveal the activity we were parked on so exiting doesn't strand the
      // selection outside the critical+near-critical default view.
      if (keep != null) this.revealAndSelect(keep)
      else this.$nextTick(this.resetView)
    },
    setScope(id: Scope) {
      this.scope = id
      this.expandedExtra = new Set()
      this.$nextTick(this.resetView)
    },
    resetGraph() {
      this.expandedExtra = new Set()
      this.isolatedIds = null
      this.selectedId = null
    },
    printGraph() {
      // Unlike the Gantt (a long row list needing real multi-page pagination), this is a
      // 2D diagram — it just needs to fit on ONE physical page, so there's no pagination
      // risk to work around: fit-scale it to the selected paper (never scale up), inject
      // the matching @page size, print, then restore the on-screen pan/zoom.
      const gw = this.layout.width
      const gh = this.layout.height
      if (!gw || !gh) { window.print(); return }
      const { w: targetW, h: targetH } = this.printTargetSize
      const fitScale = Math.min(1, targetW / gw, targetH / gh)
      const prev = { scale: this.scale, tx: this.tx, ty: this.ty }
      this.scale = fitScale
      this.tx = (targetW - gw * fitScale) / 2
      this.ty = (targetH - gh * fitScale) / 2
      this.printing = true

      const pageCss = (this.paperSizes[this.printPaperSize] || this.paperSizes.a4).pageCss
      const styleTag = document.createElement('style')
      styleTag.textContent = `@page { size: ${pageCss} landscape; margin: 10mm; }`
      document.head.appendChild(styleTag)
      const restore = () => {
        this.printing = false
        this.scale = prev.scale
        this.tx = prev.tx
        this.ty = prev.ty
        styleTag.remove()
      }
      window.addEventListener('afterprint', restore, { once: true })
      this.$nextTick(() => requestAnimationFrame(() => window.print()))
    },
    triggerAnimation() {
      const priv = internals(this)
      this.animating = true
      clearTimeout(priv._animTimer)
      priv._animTimer = setTimeout(() => {
        this.animating = false
      }, 260)
    },
    // Zoom while keeping the graph point under (cx, cy) — canvas-local coords — fixed on screen.
    // Without this, scaling around the origin flings the graph out of view after a couple of clicks.
    zoomAt(cx: number, cy: number, newScale: number) {
      const clamped = Math.min(2.5, Math.max(0.03, newScale))
      const gx = (cx - this.tx) / this.scale
      const gy = (cy - this.ty) / this.scale
      this.tx = cx - gx * clamped
      this.ty = cy - gy * clamped
      this.scale = clamped
    },
    zoomBy(factor: number) {
      this.triggerAnimation()
      const el = this.$refs.canvas as HTMLElement | undefined
      const cx = el ? el.clientWidth / 2 : 0
      const cy = el ? el.clientHeight / 2 : 0
      this.zoomAt(cx, cy, this.scale * factor)
    },
    // Smoothly pans (and, only if too zoomed-out to read, zooms in a little) so the given
    // node lands centered on screen — keeps you oriented after selecting or expanding.
    centerOnNode(id: number) {
      const el = this.$refs.canvas as HTMLElement | undefined
      const n = this.nodes.find(nd => nd.id === id)
      if (!el || !n) return
      this.triggerAnimation()
      this.scale = Math.min(2.5, Math.max(this.scale, 0.85))
      this.tx = el.clientWidth / 2 - n.x * this.scale
      this.ty = el.clientHeight / 2 - n.y * this.scale
    },
    resetView() {
      this.triggerAnimation()
      const el = this.$refs.canvas as HTMLElement | undefined
      const gw = this.layout.width
      const gh = this.layout.height
      if (!el || !gw || !gh) {
        this.scale = 1
        this.tx = 40
        this.ty = 40
        return
      }
      const pad = 30
      const widthScale = (el.clientWidth - pad * 2) / gw
      const heightScale = (el.clientHeight - pad * 2) / gh
      // Prioritize using the full canvas width — a tall (many-row) graph shouldn't
      // collapse horizontal usage just because it also doesn't fit vertically; the
      // canvas is scrollable/pannable, so let height overflow instead of shrinking
      // everything down to fit, which used to leave 60-70% of the width empty.
      const s = Math.min(widthScale, Math.max(heightScale, widthScale * 0.85), 1.2)
      this.scale = Math.max(0.1, s)
      this.tx = (el.clientWidth - gw * this.scale) / 2
      this.ty = (el.clientHeight - gh * this.scale) / 2
    },
    onWheel(e: WheelEvent) {
      const el = this.$refs.canvas as HTMLElement
      const rect = el.getBoundingClientRect()
      const factor = e.deltaY > 0 ? 0.9 : 1.1
      this.zoomAt(e.clientX - rect.left, e.clientY - rect.top, this.scale * factor)
    },
    onPanStart(e: MouseEvent) {
      this.panning = true
      this.panStart = { x: e.clientX - this.tx, y: e.clientY - this.ty }
    },
    onPanMove(e: MouseEvent) {
      if (!this.panning || !this.panStart) return
      this.tx = e.clientX - this.panStart.x
      this.ty = e.clientY - this.panStart.y
    },
    onPanEnd() {
      this.panning = false
      this.panStart = null
    },
    // Touch: one finger pans, two fingers pinch-zoom around the midpoint.
    onTouchStart(e: TouchEvent) {
      const priv = internals(this)
      if (e.touches.length === 1) {
        this.panStart = { x: e.touches[0].clientX - this.tx, y: e.touches[0].clientY - this.ty }
        this.panning = true
        priv._pinch = null
      } else if (e.touches.length >= 2) {
        this.panning = false
        this.panStart = null
        priv._pinch = this._pinchState(e)
      }
    },
    onTouchMove(e: TouchEvent) {
      const priv = internals(this)
      if (e.touches.length === 1 && this.panStart) {
        this.tx = e.touches[0].clientX - this.panStart.x
        this.ty = e.touches[0].clientY - this.panStart.y
      } else if (e.touches.length >= 2 && priv._pinch) {
        const p = this._pinchState(e)
        const rect = (this.$refs.canvas as HTMLElement).getBoundingClientRect()
        this.zoomAt(p.mx - rect.left, p.my - rect.top, this.scale * (p.dist / priv._pinch.dist))
        this.tx += p.mx - priv._pinch.mx
        this.ty += p.my - priv._pinch.my
        priv._pinch = p
      }
    },
    onTouchEnd(e: TouchEvent) {
      const priv = internals(this)
      if (e.touches.length === 0) {
        this.panning = false
        this.panStart = null
        priv._pinch = null
      } else if (e.touches.length === 1) {
        priv._pinch = null
        this.panStart = { x: e.touches[0].clientX - this.tx, y: e.touches[0].clientY - this.ty }
        this.panning = true
      }
    },
    _pinchState(e: TouchEvent): Pinch {
      const [a, b] = [e.touches[0], e.touches[1]]
      return {
        dist: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
        mx: (a.clientX + b.clientX) / 2,
        my: (a.clientY + b.clientY) / 2,
      }
    },
    // Hook called by the fullscreen mixin: the diagram must re-fit to the new
    // viewport, where the Gantt simply reflows.
    onFullscreenChanged() {
      this.$nextTick(this.resetView)
    },
  },
})
</script>

<style scoped>
.graph-wrap { border: 1px solid var(--gray-300); border-radius: var(--radius-md); overflow: hidden; background: var(--white); margin-bottom: var(--space-6); font-family: var(--font-ui); }
.graph-wrap.is-fullscreen { border-radius: 0; display: flex; flex-direction: column; height: 100vh; }
.graph-wrap.is-fullscreen .graph-body { flex: 1; min-height: 0; display: flex; }
.graph-wrap.is-fullscreen .graph-canvas { flex: 1; height: auto; }


.graph-toolbar { display: flex; justify-content: space-between; align-items: center; padding: var(--space-3) var(--space-4); border-bottom: 1px solid var(--gray-300); background: var(--gray-100); flex-wrap: wrap; gap: var(--space-2); }
.graph-toolbar.drawer-open { padding-right: 440px; }
.legend { display: flex; gap: 14px; flex-wrap: wrap; }
.legend-item { display: flex; align-items: center; gap: 5px; font: var(--text-small); color: var(--gray-700); }
.dot { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
.dot-critical { background: var(--crit); }
.dot-near { background: var(--near); }
.dot-other { background: var(--gray-500); }
.lg-node-neg { width: 16px; height: 11px; display: inline-block; box-sizing: border-box; background: var(--crit-tint); border: 1px solid var(--crit); border-top: 4px solid var(--crit); border-radius: 2px; }
.diamond { width: 8px; height: 8px; background: var(--milestone); display: inline-block; transform: rotate(45deg); }
.toolbar-actions { display: flex; align-items: center; gap: var(--space-2); }
.isolation-chip { display: inline-flex; align-items: center; gap: 8px; background: var(--accent-soft); color: var(--accent); border: 1px solid var(--accent); border-radius: 12px; padding: 2px 4px 2px 10px; font: var(--text-small); font-weight: 600; }
.isolation-exit { border: none; background: var(--accent); color: var(--on-solid); border-radius: 9px; padding: 2px 9px; font: var(--text-small); font-weight: 600; cursor: pointer; }
.isolation-exit:hover { opacity: 0.9; }
.detail-actions { margin-top: 10px; }
.btn-isolate { color: var(--accent); border-color: var(--accent); font-weight: 600; }
.btn-isolate:hover { background: var(--accent-soft); }
.trace-hint { display: block; font-size: 13px; color: var(--accent); font-weight: 600; background: var(--accent-soft); border-radius: var(--radius-sm); padding: 6px 9px; }
.paper-size-select { min-width: 0; }
.gesture-hint { font: var(--text-micro); color: var(--gray-500); white-space: nowrap; margin-left: var(--space-2); }
.zoom-adjust { display: flex; border: 1px solid var(--gray-300); border-radius: var(--radius-sm); overflow: hidden; }
.zbtn { padding: 4px 10px; border: none; border-right: 1px solid var(--gray-300); background: var(--white); cursor: pointer; font: var(--text-small); font-weight: 700; color: var(--gray-700); }
.zbtn:last-child { border-right: none; }
.zbtn:hover { background: var(--gray-150); }

.graph-canvas { flex: 1; min-width: 0; position: relative; overflow: hidden; touch-action: none; height: calc(100dvh - 212px); min-height: 320px; background: radial-gradient(var(--gray-150) 1.5px, transparent 1.5px) 0 0 / 18px 18px, var(--white); cursor: grab; }
/* Toolbar rows stack taller on narrow screens — leave more room above the canvas */
@media (max-width: 900px) {
  .graph-canvas { height: calc(100dvh - 250px); min-height: 320px; }
}
.graph-canvas.dragging { cursor: grabbing; }

/* No transition by default — dragging/wheel-zoom must track the pointer instantly.
   The animated class is toggled on only for programmatic camera moves (buttons,
   fit, select, expand) so those glide instead of snapping. */
.viewport-animated { transition: transform 0.26s cubic-bezier(0.22, 1, 0.36, 1); }

.arrow-normal { fill: var(--gray-500); }
.arrow-critical { fill: var(--crit); }
.edge { fill: none; stroke: var(--gray-500); stroke-width: 1.8; transition: opacity 0.15s, stroke 0.15s; }
.edge.edge-critical { stroke: var(--crit); stroke-width: 3; }
.edge.dimmed { opacity: 0.12; }

.node { cursor: pointer; }
.node .node-rect { fill: var(--gray-100); stroke: var(--gray-300); stroke-width: 1.5; transition: filter 0.15s, opacity 0.15s; }
.node.critical .node-rect { fill: var(--crit-tint); stroke: var(--crit); stroke-width: 2.5; }
.node.near-critical .node-rect { fill: var(--near-tint); stroke: var(--near); stroke-width: 2; }
.node.other .node-rect { fill: var(--gray-100); stroke: var(--gray-300); }
.node.negative .node-rect { stroke-width: 3.5; }
.node-neg-flag { fill: var(--crit); }
.node-annotation-flag { fill: var(--gray-500); stroke: var(--white); stroke-width: 1; }
.node-annotation-flag.sev-query { fill: var(--active); }
.node-annotation-flag.sev-risk { fill: var(--near); }
.node-annotation-flag.sev-logic { fill: var(--crit); }
.node-annotation-flag.sev-closed { fill: var(--ok); }
.node.selected .node-rect { stroke: var(--accent); stroke-width: 3; filter: drop-shadow(0 3px 8px rgba(41,81,196,0.4)); }
.node.dimmed { opacity: 0.22; }
.node:hover .node-rect { filter: drop-shadow(0 2px 6px rgba(28,25,23,0.14)); }

.node-mile-icon { fill: var(--milestone); }
.node-name { font-family: var(--font-ui); font-size: 13px; font-weight: 600; fill: var(--ink); }
.node-float { font-family: var(--font-mono); font-size: 11px; font-weight: 700; fill: var(--crit); }
.node-float.node-meta-neg { fill: var(--crit); }
.node-meta { font-family: var(--font-mono); font-size: 10px; fill: var(--ink-2); }
.node-code { font-family: var(--font-mono); font-size: 10px; font-weight: 700; fill: var(--crit); }
.node-rank { font-family: var(--font-mono); font-size: 10px; font-weight: 700; fill: var(--crit); }
.node-sep { fill: var(--ink-3); }
.other .node-float, .other .node-code, .other .node-rank { fill: var(--ink-2); }
.near-critical .node-float, .near-critical .node-code, .near-critical .node-rank { fill: var(--near); }

/* Link type and lag stated on the edge, so the logic reads without hovering. */
.edge-label-bg { fill: var(--panel); stroke: var(--line); stroke-width: 1; }
.edge-label { font-family: var(--font-mono); font-size: 10px; font-weight: 600; fill: var(--ink-2); }
.edge-labels .dimmed { opacity: 0.25; }

.scope-group { display: inline-flex; background: var(--panel-2); border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 2px; }
.scope-group button { border: none; background: none; border-radius: 4px; padding: 3px 10px; cursor: pointer; font: var(--text-small); color: var(--ink-2); white-space: nowrap; }
.scope-group button.active { background: var(--panel); color: var(--ink); font-weight: 600; box-shadow: 0 1px 2px rgba(0,0,0,0.10); }

.expand-btn rect { fill: var(--accent); }
.expand-btn text { fill: var(--on-solid); font-family: var(--font-mono); font-size: 10px; font-weight: 700; }
.expand-btn:hover rect { fill: var(--ink); }

/* Wraps the canvas so the detail drawer anchors to exactly its bounds. */
.graph-body { position: relative; display: flex; align-items: stretch; }

@media print {
  @page { size: landscape; margin: 10mm; }
  .graph-strip, .graph-toolbar { display: none; }
  .graph-wrap, .graph-wrap.is-fullscreen { border: none; box-shadow: none; height: auto; overflow: visible; display: block; }
  .graph-body { height: auto; }
  /* --print-w / --print-h are NOT design tokens: they are set per-render as an inline
     style on the wrapper (see :style in the template) from the chosen paper size, so
     they deliberately have no :root definition.
     Sized to the selected paper's usable area (a --print-w/-h CSS var set from the
     component) rather than the on-screen min(75vh,900px) — printGraph() already fit
     the diagram's scale/pan to those exact dimensions before calling window.print(). */
  /* Overrides the on-screen height for print —
     app's default (header collapsed), and that on-screen rule would otherwise win
     over a plain .graph-canvas override here regardless of the media query. */
  .graph-wrap .graph-canvas { width: var(--print-w); height: var(--print-h); overflow: visible; background: none; }
  .expand-btn { display: none; }
}

</style>
