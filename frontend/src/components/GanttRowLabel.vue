<template>
  <div
    class="g-cell g-label"
    :class="[{ 'g-label-wbs': row.type === 'wbs', selected }, hl]"
    :style="{ top: top + 'px', left: left + 'px', width: width + 'px', paddingLeft: (8 + row.level * 11) + 'px' }"
    @click="row.type === 'wbs' ? $emit('toggle-wbs', row.wbsId) : $emit('select', row.activity)"
  >
    <template v-if="row.type === 'wbs'">
      <IconChevron class="g-toggle" :expanded="expanded" />
      <span class="g-wbs-name">{{ row.name }}</span>
      <span class="g-wbs-count" :title="row.count + (row.count === 1 ? ' activity' : ' activities') + ' under this WBS'">{{ row.count }} act.</span>
      <span class="g-col-dur"></span>
      <span class="g-col-date" :class="rollupClass" :title="rollupTitle">{{ row.start ? formatDateShort(row.start) : '' }}</span>
      <span class="g-col-date" :class="rollupClass" :title="rollupTitle">{{ row.finish ? formatDateShort(row.finish) : '' }}</span>
      <span class="g-col-float"></span>
      <span v-if="showSlip" class="g-col-slip" :class="[slip.cls, slip.text ? rollupClass : '']" :title="slip.title + (slip.text && recalculatedView ? ' ' + rollupTitle : '')">{{ slip.text }}</span>
    </template>
    <template v-else>
      <span v-if="printNumber !== null" class="g-note-num">{{ printNumber }}</span>
      <button :aria-label="(note.callout ? 'Hide' : 'Show') + ' note on the chart: ' + note.note" v-else-if="note" class="annotation-hit" :title="(note.callout ? 'Hide' : 'Show') + ' note on the chart: ' + note.note" @click.stop="$emit('toggle-callout', row.activity.task_id)"><i class="annotation-flag" :class="noteClass(note.severity, note.status)"></i></button>
      <span class="g-act-code">{{ row.activity.task_code }}</span>
      <span class="g-act-name">{{ row.activity.task_name }}</span>
      <span class="g-col-dur">{{ formatHours(row.activity.duration_hrs, row.activity.calendar_hrs_per_day) }}</span>
      <span class="g-col-date" :class="markClass(row.activity, 'es')" :title="markTitle(row.activity, 'es')">{{ formatDateShort(displayStart(row.activity)) }}</span>
      <span class="g-col-date" :class="markClass(row.activity, 'ef')" :title="markTitle(row.activity, 'ef')">{{ formatDateShort(displayEnd(row.activity)) }}</span>
      <span class="g-col-float" :class="[floatClass(row.activity), markClass(row.activity, 'tf')]" :title="markTitle(row.activity, 'tf')">{{ formatFloat(row.activity.total_float_hrs, row.activity.calendar_hrs_per_day) }}</span>
      <span v-if="showSlip" class="g-col-slip" :class="[slip.cls, slip.text && row.activity.recalc ? 'recalc-val' : '']" :title="slip.title + (slip.text && row.activity.recalc ? ' Measured from XERlock\'s recalculated dates, not the file\'s.' : '')">{{ slip.text }}</span>
    </template>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import IconChevron from './IconChevron.vue'
import { formatDateShort, formatFloat, formatHours } from '../utils/format'
import { displayEnd, displayStart } from '../utils/p6'
import { markClass, markTitle } from '../utils/recalcMode'
import { floatClass, type Row } from '../utils/ganttRows'
import { noteClass, type Annotation } from '../utils/annotations'
import type { SlipCell } from '../utils/ganttSlip'
import type { Activity } from '../types/schedule'

/** One row's cell in the Gantt's frozen label column: a WBS node (chevron, name, count, dates) or
 *  an activity (note dot, code, name, duration, dates, float). It draws what it is handed and
 *  says what the reader did; selection, expansion and notes live in the chart. */
export default defineComponent({
  name: 'GanttRowLabel',
  components: { IconChevron },
  props: {
    row: { type: Object as PropType<Row>, required: true },
    top: { type: Number, required: true },
    left: { type: Number, required: true },
    width: { type: Number, required: true },
    selected: { type: Boolean, default: false },
    /** The highlight-group class(es) for this row, or ''. */
    hl: { type: [String, Array] as PropType<string | string[]>, default: '' },
    /** A WBS row's branch is open. */
    expanded: { type: Boolean, default: false },
    showSlip: { type: Boolean, default: false },
    /** The chart shows XERlock's recalculation, so a WBS span (built from recalculated dates) is XERlock's too. */
    recalculatedView: { type: Boolean, default: false },
    slip: { type: Object as PropType<SlipCell>, required: true },
    /** The note's number in the printed list; null on screen and for an activity without one. */
    printNumber: { type: Number as PropType<number | null>, default: null },
    note: { type: Object as PropType<Annotation | null>, default: null },
  },
  emits: {
    'toggle-wbs': (_id: any) => true,
    select: (_a: Activity) => true,
    'toggle-callout': (_taskId: number) => true,
  },
  computed: {
    rollupClass(): string { return this.recalculatedView ? 'recalc-val' : '' },
    rollupTitle(): string | undefined { return this.recalculatedView ? 'The span of this branch\'s activities, from XERlock\'s recalculated dates, not the file\'s.' : undefined },
  },
  methods: { markClass, markTitle, formatDateShort, formatFloat, formatHours, displayEnd, displayStart, floatClass, noteClass },
})
</script>
