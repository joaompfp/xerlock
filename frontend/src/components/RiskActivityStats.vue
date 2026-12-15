<template>
  <section class="risk-card ras">
    <h3>Per-activity statistics and drag</h3>
    <p class="card-sub">
      How often each activity was critical, how closely the finish follows it, the spread of its own finish, and
      its critical path drag. Once computed, the figures also appear as columns in the Activity table. Run on demand: it reschedules the network once per iteration, and once more for each
      of the largest activities on the longest path.
    </p>
    <button class="run-btn" :disabled="running" @click="run">{{ running ? 'Working…' : result ? 'Run again' : 'Compute' }}</button>
    <p v-if="error" class="risk-error">{{ error }}</p>
    <template v-if="result">
      <p class="risk-method"><b>Statistics:</b> {{ result.simulation_basis }}.
        Run here with {{ result.iterations }} iterations, seed {{ result.seed }}, duration factors
        {{ result.factors.low }} / {{ result.factors.mode }} / {{ result.factors.high }} (optimistic / most likely / pessimistic).
        These are this table's own parameters; the finish distribution above is a separate run.</p>
      <p v-if="result.drag_basis" class="risk-method"><b>Drag</b> ({{ result.drag_screen }}): {{ result.drag_basis }}.</p>
      <table class="risk-table">
        <thead>
          <tr>
            <th>Activity</th>
            <th class="num" title="Share of iterations in which the activity had no float">Critical %</th>
            <th class="num" title="Correlation between the activity's sampled duration and the project finish">Sensitivity</th>
            <th class="num">Finish P10</th><th class="num">Finish P90</th>
            <th class="num" title="Theoretical CPM drag: finish movement if the activity took no time, unlimited resources. Not a saving that can be realised.">Drag (theoretical)</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="a in shown" :key="a.task_id" class="jump-row" title="Show in Gantt" @click="$emit('jump', a.task_id)">
            <td><span class="code">{{ a.task_code }}</span><span class="tname">{{ a.task_name }}</span></td>
            <td class="num-cell">{{ Math.round(a.criticality * 100) }}%</td>
            <td class="num-cell">{{ a.sensitivity === null ? '—' : a.sensitivity.toFixed(2) }}</td>
            <td class="num-cell">{{ formatDate(a.finish_p10) }}</td>
            <td class="num-cell">{{ formatDate(a.finish_p90) }}</td>
            <td class="num-cell" :title="a.drag_from_hrs === null ? 'Drag not computed for this activity' : `Remaining duration tested: ${a.drag_from_hrs} h to 0 h`">{{ a.drag_days === null ? '' : a.drag_days + ' d' }}</td>
          </tr>
        </tbody>
      </table>
      <p v-if="result.activities.length > shown.length" class="card-note">The {{ shown.length }} most often critical of {{ result.activities.length }} activities.</p>
    </template>
  </section>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Schedule } from '../types/schedule'
import { runActivityStats, type ActivityStatsResult } from '../utils/scenario'
import { formatDate } from '../utils/format'
import { setActivityStats } from '../utils/activityStatsStore'

/** The per-activity numbers behind the risk view's finish distribution, each with the basis it rests on. */
export default defineComponent({
  name: 'RiskActivityStats',
  props: {
    data: { type: Object as PropType<Schedule>, required: true },
    /** The settings the risk view is on, so the two agree. */
    settings: { type: Object as PropType<{ seed: number; low: number; mode: number; high: number; basis: 'file' | 'recalculated' }>, required: true },
  },
  emits: { jump: (_taskId: number) => true },
  data() {
    return { running: false, error: '', result: null as ActivityStatsResult | null, runId: 0 }
  },
  computed: {
    shown(): ActivityStatsResult['activities'] { return (this.result?.activities || []).slice(0, 40) },
  },
  watch: {
    // A new file or settings make the old figures describe something else.
    data() { this.discard() },
    settings: { deep: true, handler() { this.discard() } },
  },
  methods: {
    formatDate,
    /** Settings or the file changed: what is shown, and anything still running, describes something else. */
    discard() {
      this.runId++
      this.result = null
      this.error = ''
      this.running = false
    },
    async run() {
      const id = ++this.runId
      this.running = true
      this.error = ''
      try {
        const r = await runActivityStats(this.data, { ...this.settings, iterations: 100 })
        if (id === this.runId) { this.result = r; setActivityStats(this.data, r) }
      } catch (e) {
        if (id === this.runId) this.error = e instanceof Error ? e.message : String(e)
      } finally {
        if (id === this.runId) this.running = false
      }
    },
  },
})
</script>
