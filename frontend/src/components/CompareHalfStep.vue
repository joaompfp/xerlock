<template>
  <CollapsibleSection class="compare-section" :open="open" @toggle="open = !open">
    <template #title>Progress or replanning?</template>
    <template #hint>Splits the movement of the project finish between the earlier and the later file into what progress explains and what a revised plan explains (the half-step method)</template>
    <p v-if="!supported" class="section-note">Not available: {{ unsupportedReason }}</p>
    <template v-else>
      <button class="run-btn" :disabled="running" @click="run">{{ running ? 'Working…' : result ? 'Run again' : 'Split the movement' }}</button>
      <p v-if="error" class="risk-error">{{ error }}</p>
      <template v-if="result">
        <div class="rel-mix">
          <div class="rel-mix-item"><strong>{{ signed(result.progress_days) }}</strong><span>days from progress</span></div>
          <div class="rel-mix-item"><strong>{{ signed(result.replanning_days) }}</strong><span>days from replanning</span></div>
          <div class="rel-mix-item"><strong>{{ signed(result.total_days) }}</strong><span>days in all</span></div>
        </div>
        <p class="section-note">
          Engine's finish: {{ formatDate(result.earlier_finish) }} → {{ formatDate(result.intermediate_finish) }}
          (earlier network with the later progress) → {{ formatDate(result.later_finish) }}. Working days of the project calendar; positive is later.
        </p>
        <p class="section-note">{{ result.basis }}.</p>
        <p v-if="result.stale.earlier || result.stale.later" class="section-note">
          The figures are the engine's rescheduling of each file, not the dates the files stored: the stored dates differ from it in
          {{ result.stale.earlier }} {{ result.stale.earlier === 1 ? 'activity' : 'activities' }} of the earlier file and {{ result.stale.later }} of the later.
        </p>
      </template>
    </template>
  </CollapsibleSection>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Schedule } from '../types/schedule'
import { runHalfStep, type HalfStepResult } from '../utils/scenario'
import { formatDate } from '../utils/format'
import CollapsibleSection from './CollapsibleSection.vue'

/** How much of the finish's movement between two files is progress and how much is replanning. */
export default defineComponent({
  name: 'CompareHalfStep',
  components: { CollapsibleSection },
  props: {
    current: { type: Object as PropType<Schedule>, required: true },
    baseline: { type: Object as PropType<Schedule>, required: true },
  },
  data() {
    return { open: false, running: false, error: '', result: null as HalfStepResult | null, runId: 0 }
  },
  computed: {
    unsupportedReason(): string {
      for (const [name, s] of [['earlier', this.baseline], ['later', this.current]] as const) {
        const fmt = s.project.source_format
        if (fmt === 'mspdi' || fmt === 'mpp') return 'it reads Primavera P6 files (.xer or P6 XML).'
        const r = s.project.recalculation
        if (!r || !r.supported) return `the ${name} file cannot be rescheduled by the engine${r?.reason ? ': ' + r.reason : ''}.`
      }
      return ''
    },
    supported(): boolean { return this.unsupportedReason === '' },
  },
  watch: {
    current() { this.discard() },
    baseline() { this.discard() },
  },
  methods: {
    formatDate,
    signed(n: number): string { return (n > 0 ? '+' : '') + n },
    discard() { this.runId++; this.result = null; this.error = ''; this.running = false },
    async run() {
      const id = ++this.runId
      this.running = true
      this.error = ''
      try {
        const r = await runHalfStep(this.current, this.baseline)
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
