<template>
  <div
    v-if="screen && todayX !== null"
    class="g-today-line"
    :style="{ left: (labelColWidth + todayX!) + 'px', top: headerHeight + 'px', height: bodyHeight + 'px' }"
  ><span class="g-today-flag">Today</span></div>

  <!-- Data date line: the schedule's own status date — the anchor every
       progress/forecast judgement should be made against, not "today". -->
  <div
    v-if="dataDateX !== null"
    class="g-dd-line"
    :style="{ left: (labelColWidth + dataDateX!) + 'px', top: headerHeight + 'px', height: bodyHeight + 'px' }"
    :title="'Data date: ' + formatDate(dataDate)"
  ></div>

  <!-- Reviewer key dates: a thin line in the date's muted colour, labelled in the header. -->
  <template v-if="keyDates.length">
    <div
      v-for="k in keyDates"
      :key="'mk' + k.id"
      class="g-mk-line"
      :class="'mk-' + k.color"
      :style="{ left: (labelColWidth + k.x) + 'px', top: headerHeight + 'px', height: bodyHeight + 'px' }"
    ></div>
  </template>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { formatDate } from '../utils/format'

interface KeyDateLine { id: string; x: number; color: string }

/** The vertical lines over the grid: today, the schedule's own data date (the anchor every
 *  progress and forecast judgement is made against, not "today"), and the reviewer's key dates. */
export default defineComponent({
  name: 'GanttMarkerLines',
  props: {
    /** Today's line is for the screen, not for paper. */
    screen: { type: Boolean, default: true },
    todayX: { type: Number as PropType<number | null>, default: null },
    dataDateX: { type: Number as PropType<number | null>, default: null },
    dataDate: { type: String as PropType<string | null>, default: null },
    labelColWidth: { type: Number, required: true },
    headerHeight: { type: Number, required: true },
    bodyHeight: { type: Number, required: true },
    keyDates: { type: Array as PropType<KeyDateLine[]>, default: () => [] },
  },
  methods: { formatDate },
})
</script>

<style scoped>
.g-today-line { position: absolute; width: 2px; background: var(--accent); z-index: 4; pointer-events: none; }
.g-mk-line { position: absolute; width: 0; border-left: 1.5px solid var(--mk); opacity: 0.7; z-index: 4; pointer-events: none; }
.g-dd-line { position: absolute; width: 0; border-left: 2px dashed var(--milestone); z-index: 4; pointer-events: none; }
.g-dd-flag { position: absolute; top: 2px; left: 3px; font: var(--text-micro); font-weight: 700; color: var(--on-solid); background: var(--milestone); padding: 0 5px; border-radius: var(--radius-sm); white-space: nowrap; }
.g-today-flag { position: absolute; top: -18px; left: 2px; font: var(--text-micro); font-weight: 700; color: var(--accent); white-space: nowrap; }
</style>
