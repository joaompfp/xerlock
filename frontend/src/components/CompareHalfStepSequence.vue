<template>
  <CollapsibleSection class="compare-section" :open="open" @toggle="open = !open">
    <template #title>Progress or replanning, across updates</template>
    <template #hint>The same split for each consecutive pair of the saved updates of this programme, oldest first, so a series shows when the finish moved and whether it was progress or a rewritten plan</template>
    <button class="run-btn" :disabled="running" @click="run">{{ running ? 'Working…' : result ? 'Run again' : 'Split each update' }}</button>
    <p v-if="error" class="risk-error">{{ error }}</p>
    <p v-if="empty" class="empty-state">Only this file so far. Save a snapshot of each update (Save snapshot, above) to build the series; only snapshots of "{{ current.project.proj_short_name }}" are used.</p>
    <template v-if="result">
      <div class="rel-mix">
        <div class="rel-mix-item"><strong>{{ signed(result.totals.progress_days) }}</strong><span>days from progress</span></div>
        <div class="rel-mix-item"><strong>{{ signed(result.totals.replanning_days) }}</strong><span>days from replanning</span></div>
        <div class="rel-mix-item"><strong>{{ signed(result.totals.total_days) }}</strong><span>days in all, over {{ result.steps.length }} {{ result.steps.length === 1 ? 'update' : 'updates' }}</span></div>
      </div>
      <table class="data-table hs-steps">
        <thead><tr><th>Update</th><th>Finish</th><th class="num">Progress</th><th class="num">Replanning</th><th class="num">Total</th></tr></thead>
        <tbody>
          <tr v-for="(s, i) in result.steps" :key="i">
            <td>{{ when(s.earlier_data_date) }} → {{ when(s.later_data_date) }}<span v-if="s.stale.earlier || s.stale.later" class="hs-stale" :title="staleNote(s)"> engine's dates</span></td>
            <td>{{ formatDate(s.earlier_finish) }} → {{ formatDate(s.later_finish) }}</td>
            <td class="num">{{ signed(s.progress_days) }}</td>
            <td class="num">{{ signed(s.replanning_days) }}</td>
            <td class="num">{{ signed(s.total_days) }}</td>
          </tr>
        </tbody>
      </table>
      <p class="section-note">Working days of each step's project calendar; positive is later. {{ result.basis }}.</p>
    </template>
  </CollapsibleSection>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Schedule } from '../types/schedule'
import { runHalfStepSequence, type HalfStepSequenceResult } from '../utils/scenario'
import { programmeUpdates } from '../utils/snapshotSeries'
import { formatDate } from '../utils/format'
import CollapsibleSection from './CollapsibleSection.vue'

type Step = HalfStepSequenceResult['steps'][number]

/** How much of each update's finish movement is progress and how much is replanning, along the saved updates of the programme. */
export default defineComponent({
  name: 'CompareHalfStepSequence',
  components: { CollapsibleSection },
  props: { current: { type: Object as PropType<Schedule>, required: true } },
  data() {
    return { open: false, running: false, error: '', empty: false, result: null as HalfStepSequenceResult | null, runId: 0 }
  },
  watch: { current() { this.runId++; this.result = null; this.error = ''; this.empty = false; this.running = false } },
  methods: {
    formatDate,
    signed(n: number): string { return (n > 0 ? '+' : '') + n },
    when(d: string | null): string { return d ?? 'no data date' },
    staleNote(s: Step): string {
      return `The figures are the engine's rescheduling, not the dates the files stored, which differ from it in ${s.stale.earlier} activities of the earlier file and ${s.stale.later} of the later.`
    },
    async run() {
      const id = ++this.runId
      this.running = true
      this.error = ''
      this.empty = false
      try {
        const series = await programmeUpdates(this.current, 'This file (on screen)')
        if (series.length < 2) { this.empty = true; this.result = null; return }
        const r = await runHalfStepSequence(series[series.length - 1].data, series.slice(0, -1).map(u => u.data))
        if (id === this.runId) this.result = r
      } catch (e) {
        if (id === this.runId) this.error = e instanceof Error ? e.message : String(e)
      } finally {
        if (id === this.runId) this.running = false
      }
    },
  },
})
</script>

<style scoped>
.hs-steps { margin: var(--space-2) 0; }
.hs-stale { font: var(--text-micro); color: var(--ink-3); margin-left: 6px; }
</style>
