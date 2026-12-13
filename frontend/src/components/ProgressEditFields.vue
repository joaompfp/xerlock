<template>
  <template v-if="row.op === 'set_percent_complete'">
    <label>Percent complete <input type="number" min="1" max="99" step="1" v-model.number="row.pct" class="wc-num" /></label>
  </template>
  <template v-else-if="row.op === 'set_constraint'">
    <label>Type
      <select v-model="row.cstr" class="wc-select">
        <option value="">Pick…</option>
        <option v-for="c in types" :key="c.value" :value="c.value">{{ c.label }}</option>
      </select>
    </label>
    <label v-if="row.cstr && row.cstr !== 'CS_ALAP'">Date <input type="datetime-local" v-model="row.date" class="wc-date" /></label>
  </template>
  <template v-else>
    <label>{{ dateLabel }} <input type="datetime-local" v-model="row.date" class="wc-date" /></label>
    <label v-if="row.op === 'set_actual_finish'">Actual start, if none yet <input type="datetime-local" v-model="row.start" class="wc-date" /></label>
  </template>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { CONSTRAINT_TYPES, type ProgressRow } from '../utils/progressEdits'

/** The fields a progress edit asks for beyond its activity. Edits the row it is given in place, as the other
 *  rows of the working-copy table do; the rules and the refusals are the writer's. */
export default defineComponent({
  name: 'ProgressEditFields',
  props: { row: { type: Object as PropType<ProgressRow>, required: true } },
  data() { return { types: CONSTRAINT_TYPES } },
  computed: {
    dateLabel(): string {
      return this.row.op === 'set_data_date' ? 'Data date' : this.row.op === 'set_actual_start' ? 'Actual start' : 'Actual finish'
    },
  },
})
</script>
