<template>
  <svg
    class="g-overlay g-overlay-fg"
    :style="{ left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px' }"
    :width="width"
    :height="height"
  >
    <defs>
      <marker id="gantt-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M0 0L8 4L0 8z" class="g-link-arrow" />
      </marker>
      <marker id="gantt-slip-late" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
        <path d="M0 0L8 4L0 8z" class="g-slip-head-late" />
      </marker>
      <marker id="gantt-slip-early" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="5" markerHeight="5" orient="auto">
        <path d="M0 0L8 4L0 8z" class="g-slip-head-early" />
      </marker>
      <marker id="gantt-arrow-chain" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
        <path d="M0 0L8 4L0 8z" class="g-link-arrow-chain" />
      </marker>
    </defs>
    <g :transform="'translate(0,' + (-rowOffset) + ')'">
    <path
      v-for="l in links"
      :key="l.id"
      :d="l.d"
      class="g-link"
      :class="{ 'g-link-chain': l.chain }"
      :marker-end="l.chain ? 'url(#gantt-arrow-chain)' : 'url(#gantt-arrow)'"
    />
    <path v-if="progressLinePath" :d="progressLinePath" class="g-progress-line" />
    <line
      v-for="sa in slipArrows"
      :key="'sa' + sa.id"
      :x1="sa.x1" :x2="sa.x2" :y1="sa.y" :y2="sa.y"
      :class="sa.late ? 'g-slip-arrow-late' : 'g-slip-arrow-early'"
      :marker-end="sa.late ? 'url(#gantt-slip-late)' : 'url(#gantt-slip-early)'"
    />
    <line
      v-for="c in leaders"
      :key="'cl' + c.id"
      :x1="c.ax" :y1="c.ay" :x2="c.ax + c.dx" :y2="c.ay + c.dy + 9"
      class="g-callout-leader"
    />
    <circle
      v-for="(p, i) in progressDots"
      :key="'pp' + i"
      :cx="p.x" :cy="p.y" r="2.5"
      class="g-progress-dot"
    />
    </g>
  </svg>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { SlipArrow, Callout } from '../utils/ganttOverlays'

interface LinkPath { id: string | number; d: string; chain: boolean }

/** The layer of the grid that sits over the bars, so a link never disappears behind an unrelated
 *  activity: relationship lines, the progress line and its dots, slip arrows, and the leader from a
 *  note to its callout. Styled in styles/ganttOverlays.css. `rowOffset` is how far the page's
 *  first row is from the top of the whole chart. */
export default defineComponent({
  name: 'GanttFrontLayer',
  props: {
    left: { type: Number, required: true },
    top: { type: Number, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    rowOffset: { type: Number, required: true },
    links: { type: Array as PropType<LinkPath[]>, required: true },
    progressLinePath: { type: String as PropType<string | null>, default: null },
    slipArrows: { type: Array as PropType<SlipArrow[]>, default: () => [] },
    leaders: { type: Array as PropType<Callout[]>, default: () => [] },
    progressDots: { type: Array as PropType<{ x: number; y: number }[]>, default: () => [] },
  },
})
</script>
