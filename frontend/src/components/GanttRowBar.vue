<template>
  <div
    class="g-cell g-timeline-row"
    :class="hl"
    :style="{ top: top + 'px', left: left + 'px', width: width + 'px' }"
  >
    <div
      v-if="row.type === 'wbs'"
      class="g-bar-wbs"
      :style="wbsBarStyle"
      :title="title"
    ></div>
    <template v-else-if="row.milestone">
      <div
        v-if="ghost"
        class="g-milestone-ghost"
        :style="{ left: ghost.x + 'px' }"
        :title="'Earlier file: ' + ghost.label"
      ></div>
      <div
        class="g-milestone"
        :class="[row.cls, markClass]"
        :style="{ left: row.x + 'px' }"
        :title="title"
        @click="$emit('select', row.activity)"
      ></div>
    </template>
    <template v-else>
      <div
        v-if="ghost"
        class="g-bar-ghost"
        :style="{ left: ghost.x + 'px', width: ghost.w + 'px' }"
        :title="'Earlier file: ' + ghost.label"
      ></div>
      <div
        v-if="row.tailW"
        class="g-float-tail"
        :style="{ left: (row.x + row.w) + 'px', width: row.tailW + 'px' }"
        :title="'Float: ' + formatFloat(row.activity.total_float_hrs, row.activity.calendar_hrs_per_day)"
      ></div>
      <div
        class="g-bar"
        :class="[row.cls, markClass, { selected: row.activity.task_id === selectedId }]"
        :style="{ left: row.x + 'px', width: row.w + 'px' }"
        :title="title"
        @click="$emit('select', row.activity)"
      >
        <div class="g-bar-progress" :style="{ width: row.activity.pct_complete + '%' }"></div>
      </div>
    </template>
    <span
      v-if="printNumber !== null"
      class="g-note-num g-note-num-bar"
      :style="{ left: (anchorX + 4) + 'px' }"
    >{{ printNumber }}</span>
    <button
      v-else-if="note"
      class="g-note-dot annotation-hit"
      :style="{ left: (anchorX + 3) + 'px' }"
      :title="(note.callout ? 'Hide' : 'Show') + ' note: ' + note.note"
      @mousedown.stop
      @click.stop="$emit('toggle-callout', taskId)"
    ><i class="annotation-flag" :class="noteClass(note.severity, note.status)"></i></button>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { formatFloat } from '../utils/format'
import { calloutAnchorX } from '../utils/ganttOverlays'
import type { Row } from '../utils/ganttRows'
import { noteClass, type Annotation } from '../utils/annotations'
import type { Activity } from '../types/schedule'

/** One row's strip on the timeline: a WBS rollup bar, a milestone, or an activity's bar with its
 *  float tail, its compared-schedule ghost, progress and note dot. Positions are in timeline
 *  pixels, worked out by the chart; this draws them and reports a click. */
export default defineComponent({
  name: 'GanttRowBar',
  props: {
    row: { type: Object as PropType<Row>, required: true },
    top: { type: Number, required: true },
    left: { type: Number, required: true },
    width: { type: Number, required: true },
    hl: { type: [String, Array] as PropType<string | string[]>, default: '' },
    selectedId: { type: Number as PropType<number | null>, default: null },
    /** Where this activity stood in the compared schedule, or null. */
    ghost: { type: Object as PropType<{ x: number | null; w: number; label: string } | null>, default: null },
    wbsBarStyle: { type: Object as PropType<Record<string, string> | null>, default: null },
    /** The hover text of the bar, milestone or rollup. */
    title: { type: String, default: '' },
    printNumber: { type: Number as PropType<number | null>, default: null },
    note: { type: Object as PropType<Annotation | null>, default: null },
  },
  emits: {
    select: (_a: Activity) => true,
    'toggle-callout': (_taskId: number) => true,
  },
  computed: {
    /** XERlock's own value, not the file's (styles/recalc.css): a dashed outline, stronger where the file was wrong. */
    markClass(): string[] {
      if (this.row.type !== 'activity' || !this.row.activity.recalc) return []
      return this.row.activity.recalc.differs.length ? ['recalc', 'recalc-differs'] : ['recalc']
    },
    taskId(): number {
      return this.row.type === 'activity' ? this.row.activity.task_id : -1
    },
    /** Where a note attaches to this row: the bar's finish end, or the milestone. */
    anchorX(): number {
      return this.row.type === 'activity' ? calloutAnchorX(this.row) : 0
    },
  },
  methods: { formatFloat, noteClass },
})
</script>
