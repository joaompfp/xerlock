<template>
  <g
    class="node"
    :transform="`translate(${n.x - n.width / 2}, ${n.y - n.height / 2})`"
    @click.stop="$emit('select', n)"
  >
    <title>{{ n.code }} — {{ n.name }} {{ n.fullRangeLabel }} ({{ n.durationLabel }}){{ n.recalculated ? '\nRecalculated by XERlock, not P6' + (n.recalcDiffers ? ' (the file stored different dates)' : '') : '' }}</title>
    <rect :width="n.width" :height="n.height" rx="8" class="node-rect" />
    <rect v-if="n.negativeFloat" :width="n.width" height="4" rx="2" class="node-neg-flag" />
    <!-- Zoomed far out the text is unreadable: each box is drawn alone, in its colour. -->
    <template v-if="detailed">
    <circle v-if="annotation" :cx="n.width - 9" cy="12" r="3.5" class="node-annotation-flag" :class="noteClass(annotation.severity, annotation.status)">
      <title>{{ annotation.note }}</title>
    </circle>
    <!-- Name-led: the thing a reviewer scans for, with float beside it. -->
    <rect v-if="n.milestone" x="14" y="15" width="9" height="9" class="node-mile-icon" transform="rotate(45 18.5 19.5)" />
    <text class="node-name" :x="n.milestone ? 30 : 12" y="23">{{ truncate(n.name, n.milestone ? 20 : 23) }}</text>
    <text class="node-float" :x="n.width - 12" y="23" text-anchor="end" :class="{ 'node-meta-neg': n.negativeFloat, 'node-recalc-val': n.recalculated }">{{ n.floatDaysLabel }}</text>
    <text class="node-meta" x="12" y="42">
      <tspan v-if="n.rank" class="node-rank">{{ n.rank }}</tspan><tspan v-if="n.rank" class="node-sep"> · </tspan><tspan class="node-code">{{ n.code }}</tspan>
    </text>
    <text class="node-meta" :x="n.width - 12" y="42" text-anchor="end">{{ n.durationLabel }} · <tspan :class="{ 'node-recalc-val': n.startRecalc }">{{ n.startLabel }}</tspan><template v-if="n.endLabel">–<tspan :class="{ 'node-recalc-val': n.endRecalc }">{{ n.endLabel }}</tspan></template></text>
    <g
      v-if="n.hiddenCount > 0"
      class="expand-btn"
      :transform="`translate(${n.width - 46}, ${n.height - 9})`"
      @click.stop="$emit('expand', n.id)"
    >
      <rect x="0" y="0" width="46" height="18" rx="9" />
      <text x="23" y="12.5" text-anchor="middle">+{{ n.hiddenCount }} more</text>
    </g>
    </template>
  </g>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { noteClass, type Annotation } from '../utils/annotations'
import type { GraphNode } from '../utils/graphLayout'

/** One activity of the critical-path network: its box, name, float, code, duration and dates; a note
 *  flag; and "+N more" when it has neighbours that are not on the chart. The state classes
 *  (critical, near-critical, selected, dimmed) come from the graph, which knows the selection. Zoomed far
 *  out the text is unreadable, so each box is drawn alone, in its colour. */
export default defineComponent({
  name: 'CriticalPathNode',
  props: {
    n: { type: Object as PropType<GraphNode>, required: true },
    detailed: { type: Boolean, default: true },
    annotation: { type: Object as PropType<Annotation | null>, default: null },
  },
  emits: {
    select: (_n: GraphNode) => true,
    expand: (_id: number) => true,
  },
  methods: {
    noteClass,
    truncate(s: string | null | undefined, n: number): string {
      if (!s) return ''
      return s.length > n ? s.slice(0, n - 1) + '…' : s
    },
  },
})
</script>

<style scoped>
.node { cursor: pointer; }
.node.recalc .node-rect { stroke-dasharray: 6 3; }
/* The float and dates inside a recalculated box are XERlock's: the same dotted underline the tables use (an SVG text cannot take the R superscript). */
.node-recalc-val { text-decoration: underline dotted; text-underline-offset: 2px; }
.node.recalc-differs .node-rect { filter: drop-shadow(0 0 2px var(--accent)); }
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
.expand-btn rect { fill: var(--accent); }
.expand-btn text { fill: var(--on-solid); font-family: var(--font-mono); font-size: 10px; font-weight: 700; }
.expand-btn:hover rect { fill: var(--ink); }
</style>
