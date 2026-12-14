<template>
  <p v-if="parts.length" class="calc-settings" role="note">
    <strong>Calculated under:</strong> <span v-for="(p, i) in parts" :key="p.key" :class="{ assumed: p.assumed }">{{ i ? ' · ' : '' }}{{ p.text }}</span>
  </p>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Schedule } from '../types/schedule'

/** The scheduling settings the file's dates were computed under, in one line: a reader of a print or a saved
 *  page learns the definition (progress mode, float, lag calendar) without opening the app. A setting the file
 *  did not state is marked as assumed, not shown as if it had. */
export default defineComponent({
  name: 'CalcSettingsLine',
  props: { project: { type: Object as PropType<Schedule['project']>, required: true } },
  computed: {
    parts(): { key: string; text: string; assumed: boolean }[] {
      const rows = this.project.recalculation?.settings
      if (!rows) return []
      const label: Record<string, string> = {
        progress: '', float_type: '', lag_calendar: 'lag on the ', expected_finish: 'expected finish ',
      }
      return rows.filter(r => r.key in label).map(r => ({
        key: r.key,
        text: `${label[r.key]}${r.key === 'lag_calendar' ? r.effective.toLowerCase() : r.effective}${r.status.startsWith('assumed') ? ' (assumed)' : ''}`,
        assumed: r.status.startsWith('assumed'),
      }))
    },
  },
})
</script>

<style scoped>
.calc-settings { margin: 0 0 var(--space-3); font: var(--text-small); color: var(--ink-muted, var(--ink)); }
.assumed { font-style: italic; }
</style>
