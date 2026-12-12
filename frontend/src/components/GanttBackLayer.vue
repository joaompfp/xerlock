<template>
  <svg
    class="g-overlay g-overlay-bg"
    :style="{ left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px' }"
    :width="width"
    :height="height"
  >
    <rect
      v-for="r in weekendRects"
      :key="'we' + r.x"
      :x="r.x" y="0" :width="r.w" :height="height"
      class="g-weekend"
    />
    <line
      v-for="t in detailTicks"
      :key="'gl' + t.x"
      :x1="t.x" :x2="t.x" y1="0" :y2="height"
      class="g-gridline"
    />
    <template v-if="periods.length">
      <rect
        v-for="p in periods"
        :key="'mp' + p.id"
        :x="p.x" y="0" :width="p.w" :height="height"
        class="g-mk-band"
        :class="'mk-' + p.color"
      />
    </template>
    <line
      v-for="t in monthGridlines"
      :key="'glm' + t.x"
      :x1="t.x" :x2="t.x" y1="0" :y2="height"
      class="g-gridline-month"
    />
  </svg>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'

interface Tick { x: number; label: string; weekend?: boolean }
interface Band { x: number; w: number; id: string; color: string }

/** The layer of the grid that sits under the bars: weekend shading, the day or week gridlines, the
 *  month lines when a finer scale is showing, and the reviewer's period bands. Styled in
 *  styles/ganttOverlays.css. */
export default defineComponent({
  name: 'GanttBackLayer',
  props: {
    left: { type: Number, required: true },
    top: { type: Number, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
    weekendRects: { type: Array as PropType<{ x: number; w: number }[]>, required: true },
    detailTicks: { type: Array as PropType<Tick[]>, required: true },
    monthGridlines: { type: Array as PropType<Tick[]>, required: true },
    periods: { type: Array as PropType<Band[]>, default: () => [] },
  },
})
</script>
