<template>
  <table class="compare-table">
    <thead><tr><th>Code</th><th>Activity</th><slot name="head" /></tr></thead>
    <tbody>
      <tr v-for="d in rows" :key="d.code" class="jump-row" title="Show in Gantt" @click="$emit('jump', d.cur.task_id)">
        <td class="code">{{ d.code }}</td>
        <td class="name-cell">{{ d.cur.task_name }}</td>
        <slot name="cells" :row="d" />
      </tr>
    </tbody>
  </table>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { MatchedPair } from '../utils/compareChecks'

/** A list of activities matched between the two files: code, name, the columns that list is about
 *  (slots), and a click that shows the activity in the Gantt. The shape every Compare list shares. */
export default defineComponent({
  name: 'CompareTable',
  props: {
    rows: { type: Array as PropType<MatchedPair[]>, required: true },
  },
  emits: { jump: (_taskId: number) => true },
})
</script>
