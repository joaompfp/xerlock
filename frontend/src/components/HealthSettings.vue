<template>
  <CollapsibleSection :open="open" @toggle="$emit('toggle')">
    <template #title>Calculation settings <em>({{ rows.length }})</em></template>
    <template #hint>The scheduling settings stored in the file, the value the engine used for each, what it changes, and whether the engine models it. Identical logic can finish weeks apart on settings alone, so these are part of the data</template>
    <table class="health-table">
      <thead><tr><th>Setting</th><th>In the file</th><th>Used</th><th>What it changes</th><th>Engine</th></tr></thead>
      <tbody>
        <tr v-for="r in rows" :key="r.key">
          <td><code>{{ r.p6_field }}</code></td>
          <td>{{ r.in_file }}</td>
          <td><strong>{{ r.effective }}</strong></td>
          <td>{{ r.effect }}</td>
          <td :class="{ 'status-warn': r.status !== 'modelled' }">{{ r.status }}</td>
        </tr>
      </tbody>
    </table>
  </CollapsibleSection>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { SettingRow } from '../types/schedule'
import CollapsibleSection from './CollapsibleSection.vue'

/** The calculation settings as project data: stated, used, and what each does. Read only. */
export default defineComponent({
  name: 'HealthSettings',
  components: { CollapsibleSection },
  props: {
    rows: { type: Array as PropType<SettingRow[]>, required: true },
    open: { type: Boolean, default: false },
  },
  emits: { toggle: () => true },
})
</script>

<style scoped>
.status-warn { font-style: italic; }
</style>
