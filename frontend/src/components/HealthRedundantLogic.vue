<template>
  <CollapsibleSection :open="open" @toggle="$emit('toggle')">
    <template #title>Redundant logic <em v-if="result" :class="{ pass: result.links.length === 0 }">({{ result.links.length }})</em></template>
    <template #hint>Finish-to-start relationships that another chain of finish-to-start relationships already forces, whatever the durations. Not a DCMA check: redundant logic hides which path really drives. A finding to look at, not a defect</template>
    <p v-if="!supported" class="section-note">Not available for this file: {{ unsupportedReason }}</p>
    <template v-else>
      <button class="run-btn" :disabled="running" @click="run">{{ running ? 'Checking…' : result ? 'Check again' : 'Check for redundant logic' }}</button>
      <p v-if="error" class="risk-error">{{ error }}</p>
      <template v-if="result">
        <p class="section-note">{{ result.links_checked }} finish-to-start links checked. {{ result.basis }}.</p>
        <div v-if="result.links.length === 0" class="empty-state">✓ No finish-to-start link is implied by another chain.</div>
        <table v-else class="health-table">
          <thead><tr><th>Predecessor</th><th>Successor</th><th>Already forced by</th><th class="tg-th"></th></tr></thead>
          <tbody>
            <tr v-for="(l, i) in result.links" :key="i" class="jump-row" title="Show the successor in the Gantt" @click="$emit('jump', l.succ.task_id)">
              <td><span class="code">{{ l.pred.task_code }}</span> {{ l.pred.task_name }}</td>
              <td><span class="code">{{ l.succ.task_code }}</span> {{ l.succ.task_name }}</td>
              <td>{{ l.via.map(v => v.task_code).join(' → ') }}</td>
              <td class="tg-cell"><JumpButton @jump="$emit('jump', l.succ.task_id)" /></td>
            </tr>
          </tbody>
        </table>
      </template>
    </template>
  </CollapsibleSection>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Schedule } from '../types/schedule'
import { runRedundantLogic, type RedundantLogicResult } from '../utils/scenario'
import CollapsibleSection from './CollapsibleSection.vue'
import JumpButton from './JumpButton.vue'

/** Relationships another chain already forces, found by the engine on demand (it reads no dates). */
export default defineComponent({
  name: 'HealthRedundantLogic',
  components: { CollapsibleSection, JumpButton },
  props: {
    data: { type: Object as PropType<Schedule>, required: true },
    open: { type: Boolean, default: false },
  },
  emits: { toggle: () => true, jump: (_taskId: number) => true },
  data() {
    return { running: false, error: '', result: null as RedundantLogicResult | null }
  },
  computed: {
    unsupportedReason(): string {
      const fmt = this.data.project.source_format
      if (fmt === 'mspdi' || fmt === 'mpp') return 'it reads Primavera P6 files (.xer or P6 XML).'
      const r = this.data.project.recalculation
      if (!r) return 'the file was loaded before the recalculation engine; reload it.'
      if (!r.supported) return `the engine does not model this file: ${r.reason || 'refused'}.`
      return ''
    },
    supported(): boolean { return this.unsupportedReason === '' },
  },
  watch: { data() { this.result = null } },
  methods: {
    async run() {
      this.running = true
      this.error = ''
      try {
        this.result = await runRedundantLogic(this.data)
      } catch (e) {
        this.error = e instanceof Error ? e.message : String(e)
      } finally {
        this.running = false
      }
    },
  },
})
</script>
