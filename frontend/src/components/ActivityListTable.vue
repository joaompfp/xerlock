<template>
  <table class="health-table">
    <thead><tr><th>Code</th><th>Activity</th><slot name="head" /><th class="tg-th"></th></tr></thead>
    <tbody>
      <tr v-for="a in rows" :key="a.task_id" class="jump-row" :title="rowTitle" @click="$emit('row', a.task_id)">
        <td class="code">{{ a.task_code }}</td>
        <td class="name-cell">{{ a.task_name }}</td>
        <slot name="cells" :row="a" />
        <td class="tg-cell"><JumpButton @jump="$emit('jump', a.task_id)" /></td>
      </tr>
      <tr v-if="total > rows.length" class="more-row"><td :colspan="colspan"><button class="btn-tiny-light" @click.stop="$emit('show-all')">Show all {{ total }}</button></td></tr>
    </tbody>
  </table>
</template>

<script lang="ts">
import JumpButton from './JumpButton.vue'
import { defineComponent, type PropType } from 'vue'

interface ListedActivity { task_id: number; task_code: string; task_name: string }

/** A list of activities in a report section: the code and name, the columns that section is about
 *  (slots), an arrow to the Gantt, and "Show all" when the list is longer than what is drawn. The
 *  host decides how many rows to draw and what a click does; this is the one shape they all share. */
export default defineComponent({
  name: 'ActivityListTable',
  components: { JumpButton },
  props: {
    /** The rows to draw (the host has already cut the list to its row limit). */
    rows: { type: Array as PropType<ListedActivity[]>, required: true },
    /** How many the whole list has, so "Show all N" appears when it is more than `rows`. */
    total: { type: Number, required: true },
    /** Columns in all, for the "Show all" row to span. */
    colspan: { type: Number, required: true },
    rowTitle: { type: String, default: 'Show details' },
  },
  emits: {
    row: (_taskId: number) => true,
    jump: (_taskId: number) => true,
    'show-all': () => true,
  },
})
</script>
