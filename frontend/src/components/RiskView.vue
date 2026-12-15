<template>
  <div class="risk-wrap">
    <div class="view-bar">
      <div class="strip-title">
        <span class="strip-sub">
          Monte Carlo on the same engine that reproduces the file: every iteration samples each incomplete
          activity's remaining duration and reschedules the network. XERlock's simulation, not P6's QSRA.
        </span>
      </div>
      <div v-if="support.ok" class="risk-controls">
        <label>Iterations <input type="number" min="50" max="2000" step="50" v-model.number="iterations" /></label>
        <label>Seed <input type="number" min="0" v-model.number="seed" /></label>
        <label>Optimistic <input type="number" min="0.1" max="3" step="0.05" v-model.number="low" /></label>
        <label>Most likely <input type="number" min="0.1" max="3" step="0.05" v-model.number="mode" /></label>
        <label>Pessimistic <input type="number" min="0.1" max="5" step="0.05" v-model.number="high" /></label>
        <button class="run-btn" :disabled="running" @click="run">{{ running ? 'Simulating…' : 'Run simulation' }}</button>
      </div>
    </div>

    <RecalcNote :project="data.project" />
    <p v-if="onRecalculated && support.ok" class="recalc-note">This simulation starts from XERlock's recalculation of the file, not from the dates the file stored: its plan, and every date below, are the recalculation's.</p>
    <div v-if="!support.ok" class="risk-notice">{{ support.reason }}</div>

    <div v-else class="risk-body">
      <p v-if="!result && !running && !error" class="risk-intro">
        {{ data.activities.length }} activities, {{ sampledEstimate }} with remaining duration. A run reschedules the
        network once per iteration; at these settings expect roughly {{ estimate }} s in this browser.
        The seed makes the run reproducible: the same file, seed and factors give the same figures.
      </p>

      <div v-if="running" class="risk-running">
        <span class="spinner"></span>
        <div class="risk-running-body">
          <span>{{ stage || 'Running the simulation…' }}</span>
          <div class="risk-bar" role="progressbar" aria-label="Simulation progress (estimated)" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="runPct"><i :style="{ width: runPct + '%' }"></i></div>
          <span class="risk-elapsed">{{ elapsed }} s elapsed · about {{ estimate }} s expected · the browser may pause while it works</span>
        </div>
      </div>
      <p v-if="error" class="risk-error">{{ error }}</p>

      <template v-if="result">
        <div class="risk-kpis">
          <div class="rk">
            <span class="rk-label">Deterministic finish</span>
            <b class="rk-value" :class="{ 'recalc-val': result.basis === 'recalculated' }" :title="result.basis === 'recalculated' ? 'XERlock\'s recalculation, not the file\'s stored finish' : undefined">{{ formatDate(result.baseline.finish) }}</b>
            <span class="rk-sub">{{ result.baseline.finish_activity || '—' }}</span>
            <span class="rk-sub rk-basis">{{ result.basis === 'recalculated' ? "XERlock's recalculation" : "the file's, reproduced by the engine" }}</span>
          </div>
          <div class="rk">
            <span class="rk-label">P50</span>
            <b class="rk-value">{{ formatDate(result.finish.p50) }}</b>
            <span class="rk-sub">{{ signed(result.finish.p50_delta_days) }} d vs plan</span>
          </div>
          <div class="rk rk-warn">
            <span class="rk-label">P80</span>
            <b class="rk-value">{{ formatDate(result.finish.p80) }}</b>
            <span class="rk-sub">{{ signed(result.finish.p80_delta_days) }} d vs plan</span>
          </div>
          <div class="rk rk-warn">
            <span class="rk-label">P90</span>
            <b class="rk-value">{{ formatDate(result.finish.p90) }}</b>
            <span class="rk-sub">{{ signed(result.finish.p90_delta_days) }} d vs plan</span>
          </div>
          <div class="rk" v-if="result.target.date">
            <span class="rk-label">By the target</span>
            <b class="rk-value" :class="probabilityClass">{{ pct(result.target.probability) }}</b>
            <span class="rk-sub">{{ formatDate(result.target.date) }}</span>
          </div>
        </div>

        <div class="risk-cols">
          <section class="risk-card">
            <h3>Finish distribution</h3>
            <p class="card-sub">
              {{ result.iterations }} iterations, seed {{ result.seed }}, triangular factors
              {{ result.factors.low }} / {{ result.factors.mode }} / {{ result.factors.high }} on remaining duration.
              P10 {{ formatDate(result.finish.p10) }} · mean {{ formatDate(result.finish.mean) }} ·
              {{ result.finish.std_dev_days }} d standard deviation.
            </p>
            <div class="hist-wrap">
              <div class="hist" role="img" :aria-label="histText">
                <div v-for="(b, i) in result.histogram" :key="i" class="hist-col" :title="`${formatDate(b.from)} to ${formatDate(b.to)}: ${b.count}`">
                  <div class="hist-bar" :style="{ height: histHeight(b.count) }"></div>
                </div>
                <i v-for="m in markers" :key="m.key" class="hist-line" :class="'hl-' + m.key" :style="{ left: m.pct + '%' }"></i>
              </div>
              <!-- The percentiles, the plan and the target on the axis they belong to, in the dates they fall on. -->
              <div class="hist-marks" :style="{ height: (markerRows * 16 + 4) + 'px' }" aria-hidden="true">
                <span v-for="m in markers" :key="m.key" class="hist-mark" :class="'hl-' + m.key" :style="{ left: m.pct + '%', top: m.row * 16 + 'px' }">{{ m.label }}</span>
              </div>
            </div>
            <div class="hist-axis">
              <span>{{ formatDate(result.finish.min) }}</span>
              <span>{{ formatDate(result.finish.max) }}</span>
            </div>
            <p class="card-note" v-if="result.finish.baseline_percentile != null">
              The plan sits at <b>P{{ Math.round(result.finish.baseline_percentile * 100) }}</b>: {{ baselineMeaning }}
            </p>
            <p class="card-note" v-if="result.target.source">
              Target {{ formatDate(result.target.date) }} — {{ result.target.source }}.
            </p>
          </section>

          <section class="risk-card">
            <h3>What moves the finish</h3>
            <p class="card-sub">{{ result.tornado_screen }}.</p>
            <table v-if="result.tornado.length" class="risk-table">
              <thead>
                <tr><th>Activity</th><th class="num">Remaining</th><th class="num">Optimistic</th><th class="num">Pessimistic</th><th>Span</th></tr>
              </thead>
              <tbody>
                <tr v-for="t in result.tornado" :key="t.task_id" class="jump-row" title="Show in Gantt" @click="$emit('jump', t.task_id)">
                  <td><span class="code">{{ t.task_code }}</span><span class="tname">{{ t.task_name }}</span></td>
                  <td class="num-cell">{{ round1(t.remaining_hrs / 8) }} d</td>
                  <td class="num-cell">{{ formatDate(t.finish_low) }}</td>
                  <td class="num-cell">{{ formatDate(t.finish_high) }}</td>
                  <td class="span-cell">
                    <span class="span-track"><span class="span-bar" :style="{ width: spanWidth(t.span_hrs) }"></span></span>
                    <span class="span-text">{{ t.span_days }} d</span>
                  </td>
                </tr>
              </tbody>
            </table>
            <p v-else class="card-note">No activity on the baseline longest path moved the finish under these factors.</p>
          </section>
        </div>

        <RiskActivityStats :data="data" :settings="{ seed, low, mode, high, basis: onRecalculated ? 'recalculated' : 'file' }" @jump="$emit('jump', $event)" />

        <p class="risk-method">
          Method: independent triangular durations on remaining work, no correlation between activities — a
          common-cause factor is not modelled, so this understates spread where several trades slip together.
          The network, calendars, constraints, progress and scheduling options are the file's own.
          <template v-if="result.basis === 'recalculated'">The plan is XERlock's recalculation of the file: nothing was checked against its stored dates, which differ from it in {{ result.self_check.differing }} {{ result.self_check.differing === 1 ? 'activity' : 'activities' }}.</template>
          <template v-else>The rebuild is checked against {{ result.self_check.compared }} unstarted activities' stored dates before the first iteration.</template> {{ result.elapsed_ms }} ms of rescheduling in this browser (the Python engine under Pyodide,
          on this computer). Not comparable with figures from P6's QSRA or a risk register.
        </p>
      </template>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { formatDate } from '../utils/format'
import { defaultIterations, estimateSeconds, runQsra, scenarioSupport, type QsraResult } from '../utils/scenario'
import type { Schedule } from '../types/schedule'
import RecalcNote from './RecalcNote.vue'
import RiskActivityStats from './RiskActivityStats.vue'
import { placeMarkers, type PlacedMarker } from '../utils/microcharts'

export default defineComponent({
  name: 'RiskView',
  components: { RecalcNote, RiskActivityStats },
  props: { data: { type: Object as PropType<Schedule>, required: true } },
  emits: ['jump'],
  data() {
    return {
      iterations: defaultIterations(this.data.activities.length),
      seed: 1,
      low: 0.9,
      mode: 1.0,
      high: 1.3,
      running: false,
      stage: '',
      elapsed: 0,
      timer: 0,
      error: null as string | null,
      result: null as QsraResult | null,
    }
  },
  beforeUnmount() { window.clearInterval(this.timer) },
  computed: {
    support(): { ok: boolean; reason: string | null } { return scenarioSupport(this.data, this.onRecalculated) },
    /** Recalculate mode is on and this view was given the recalculated schedule: the simulation runs from it. */
    onRecalculated(): boolean { return !!this.data.project.recalculated_by },
    sampledEstimate(): number {
      return this.data.activities.filter(a => a.status !== 'TK_Complete' && a.task_type !== 'TT_LOE' && a.task_type !== 'TT_WBS' && a.remain_duration_hrs > 0).length
    },
    // The run is one blocking call in the browser, so there is no true progress to report: the bar
    // is elapsed time against the estimate, held below 100% until the result lands.
    runPct(): number { return Math.min(95, Math.round((100 * this.elapsed) / Math.max(1, this.estimate))) },
    estimate(): number { return estimateSeconds(this.data.activities.length, this.iterations) },
    probabilityClass(): string {
      const p = this.result?.target.probability
      if (p == null) return ''
      return p >= 0.8 ? 'is-ok' : p >= 0.5 ? 'is-near' : 'is-crit'
    },
    /** The finish distribution's landmarks on its axis: the plan, three percentiles and the target. */
    markers(): PlacedMarker[] {
      const r = this.result
      if (!r) return []
      const t = (d: string | null) => (d ? new Date(d).getTime() : NaN)
      const items = [
        { key: 'plan', label: 'Plan', x: t(r.baseline.finish) },
        { key: 'p50', label: 'P50', x: t(r.finish.p50) },
        { key: 'p80', label: 'P80', x: t(r.finish.p80) },
        { key: 'p90', label: 'P90', x: t(r.finish.p90) },
        { key: 'target', label: 'Target', x: t(r.target.date) },
      ].filter(i => !isNaN(i.x))
      return placeMarkers(items, t(r.finish.min), t(r.finish.max))
    },
    markerRows(): number { return this.markers.reduce((m, x) => Math.max(m, x.row + 1), 1) },
    /** What the histogram says, for a screen reader: the same landmarks, in dates. */
    histText(): string {
      const r = this.result
      if (!r) return ''
      return `Distribution of ${r.iterations} simulated finishes: P50 ${this.formatDate(r.finish.p50)}, P80 ${this.formatDate(r.finish.p80)}, P90 ${this.formatDate(r.finish.p90)}` +
        (r.baseline.finish ? `, plan ${this.formatDate(r.baseline.finish)}` : '') + (r.target.date ? `, target ${this.formatDate(r.target.date)}` : '')
    },
    baselineMeaning(): string {
      const p = this.result?.finish.baseline_percentile
      if (p == null) return ''
      if (p < 0.2) return 'the plan is optimistic against the sampled risk.'
      if (p < 0.6) return 'the plan sits near the middle of the sampled outcomes.'
      return 'the plan already carries most of the sampled risk.'
    },
  },
  watch: {
    'data.project.proj_short_name'() {
      this.result = null
      this.error = null
      this.iterations = defaultIterations(this.data.activities.length)
    },
  },
  methods: {
    formatDate,
    round1(n: number): string { return String(Math.round(n * 10) / 10) },
    signed(v: number | null): string {
      if (v == null) return '—'
      return (v > 0 ? '+' : '') + (Math.round(v * 10) / 10)
    },
    pct(v: number | null): string {
      return v == null ? '—' : `${Math.round(v * 100)}%`
    },
    histHeight(count: number): string {
      const counts = this.result?.histogram.map(b => b.count) ?? []
      const max = counts.length ? Math.max(...counts) : 1
      return `${Math.max(2, Math.round((100 * count) / (max || 1)))}%`
    },
    spanWidth(hrs: number): string {
      const spans = this.result?.tornado.map(t => t.span_hrs) ?? []
      const max = spans.length ? Math.max(...spans) : 1
      return `${Math.round((100 * hrs) / (max || 1))}%`
    },
    async run() {
      if (this.running) return
      this.error = null
      const { low, mode, high, iterations, seed } = this
      if (!(low > 0 && low <= mode && mode <= high)) {
        this.error = 'The factors must satisfy 0 < optimistic <= most likely <= pessimistic.'
        return
      }
      if (iterations < 50 || iterations > 2000) {
        this.error = 'Iterations must be between 50 and 2000.'
        return
      }
      this.running = true
      this.elapsed = 0
      const t0 = Date.now()
      this.timer = window.setInterval(() => { this.elapsed = Math.round((Date.now() - t0) / 1000) }, 500)
      try {
        this.result = await runQsra(this.data, { iterations, seed, low, mode, high, basis: this.onRecalculated ? 'recalculated' : 'file' }, s => { this.stage = s })
      } catch (e) {
        this.error = (e as Error).message
      } finally {
        window.clearInterval(this.timer)
        this.running = false
        this.stage = ''
      }
    },
  },
})
</script>

<style scoped>
.risk-wrap { background: var(--white); border: 1px solid var(--gray-300); border-radius: var(--radius-md); overflow: hidden; }
.risk-controls { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; margin-left: auto; }
.risk-controls label { display: flex; align-items: center; gap: 5px; font: var(--text-micro); color: var(--ink-3); text-transform: uppercase; letter-spacing: 0.04em; }
.risk-controls input { width: 62px; border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 3px 6px; background: var(--panel); font-family: var(--font-mono); font-size: 12px; }
.run-btn { border: 1px solid var(--accent); background: var(--accent); color: var(--on-solid); border-radius: var(--radius-sm); padding: 6px 14px; font: var(--text-small); font-weight: 600; cursor: pointer; }
.run-btn:disabled { opacity: 0.55; cursor: default; }
.risk-body { padding: var(--space-4); }
.risk-intro { font: var(--text-small); color: var(--ink-2); max-width: 78ch; }
.risk-notice { margin: var(--space-4); padding: var(--space-3) var(--space-4); border: 1px solid var(--near); background: var(--near-soft, var(--near-tint)); border-radius: var(--radius-sm); font: var(--text-small); color: var(--ink); }
.risk-running { display: flex; align-items: center; gap: var(--space-2); font: var(--text-small); color: var(--ink-2); padding: var(--space-4) 0; }
.risk-running { align-items: flex-start; }
.risk-running-body { display: flex; flex-direction: column; gap: 6px; flex: 1; max-width: 460px; }
.risk-bar { height: 6px; border-radius: 3px; background: var(--chip); overflow: hidden; }
.risk-bar i { display: block; height: 100%; background: var(--accent); transition: width 0.5s linear; }
.risk-elapsed { font: var(--text-micro); color: var(--ink-3); }
.spinner { flex: none; margin-top: 2px; width: 14px; height: 14px; border: 2px solid var(--line); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.risk-error { margin: var(--space-3) 0; padding: 8px 12px; border: 1px solid var(--crit); background: var(--crit-tint); border-radius: var(--radius-sm); font: var(--text-small); color: var(--crit); }
.risk-kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: var(--space-2); margin-bottom: var(--space-4); }
.rk { border: 1px solid var(--line); border-radius: var(--radius-md); padding: var(--space-3); background: var(--panel-2); }
.rk-warn { border-color: var(--near); background: var(--near-tint); }
.rk-label { display: block; font: var(--text-micro); text-transform: uppercase; letter-spacing: 0.05em; color: var(--ink-3); }
.rk-value { display: block; font-family: var(--font-mono); font-size: 19px; margin-top: 2px; color: var(--ink); }
.rk-value.is-ok { color: var(--ok); }
.rk-value.is-near { color: var(--near); }
.rk-value.is-crit { color: var(--crit); }
.rk-sub { display: block; font: var(--text-micro); color: var(--ink-3); margin-top: 2px; }
.risk-cols { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: var(--space-4); }
@media (max-width: 1100px) { .risk-cols { grid-template-columns: minmax(0, 1fr); } }
.risk-card { border: 1px solid var(--line); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); min-width: 0; overflow-x: auto; }
.risk-card h3 { font: var(--text-h3); color: var(--ink); margin: 0 0 4px; }
.card-sub { font: var(--text-micro); color: var(--ink-3); margin: 0 0 var(--space-3); }
.card-note { font: var(--text-micro); color: var(--ink-3); margin: var(--space-2) 0 0; }
.hist-wrap { position: relative; }
.hist { position: relative; display: flex; align-items: flex-end; gap: 2px; height: 130px; padding-top: var(--space-2); border-bottom: 1px solid var(--line); }
.hist-col { flex: 1; display: flex; align-items: flex-end; height: 100%; }
.hist-bar { width: 100%; background: var(--accent); opacity: 0.75; border-radius: 2px 2px 0 0; min-height: 2px; }
.hist-col:hover .hist-bar { opacity: 1; }
/* The landmarks: a line through the bars and its label below, in a row that clears its neighbours. Plan is solid,
   the percentiles dashed, the target dotted: the line style tells them apart without colour. */
.hist-line { position: absolute; top: 0; bottom: 0; width: 0; border-left: 2px solid var(--ink); pointer-events: none; }
.hist-line.hl-p50, .hist-line.hl-p80, .hist-line.hl-p90 { border-left: 2px dashed var(--ink-2); }
.hist-line.hl-target { border-left: 2px dotted var(--crit); }
.hist-line.hl-p80 { border-left-color: var(--near); }
.hist-line.hl-p90 { border-left-color: var(--crit); }
.hist-marks { position: relative; margin-top: 3px; }
.hist-mark { position: absolute; transform: translateX(-50%); font: 600 10px/14px var(--font-mono); color: var(--ink-2); white-space: nowrap; }
.hist-mark.hl-plan { color: var(--ink); } .hist-mark.hl-p90 { color: var(--crit); } .hist-mark.hl-p80 { color: var(--near); } .hist-mark.hl-target { color: var(--crit); }
.hist-axis { display: flex; justify-content: space-between; font: var(--text-micro); color: var(--ink-3); margin-top: 4px; }
.risk-table { width: 100%; border-collapse: collapse; font: var(--text-small); }
.risk-table th { text-align: left; font: var(--text-micro); text-transform: uppercase; color: var(--ink-3); border-bottom: 1px solid var(--line); padding: 4px 6px; white-space: nowrap; }
.risk-table td { padding: 5px 6px; border-bottom: 1px solid var(--line-soft, var(--gray-150)); vertical-align: middle; }
.risk-table .num, .risk-table .num-cell { text-align: right; }
.risk-table .num-cell { font-family: var(--font-mono); white-space: nowrap; }
.jump-row { cursor: pointer; }
.jump-row:hover td { background: var(--panel-2); }
.code { font-family: var(--font-mono); font-weight: 600; color: var(--accent); margin-right: 6px; }
.tname { color: var(--ink-2); }
.span-cell { white-space: nowrap; }
.span-track { display: inline-block; width: 88px; height: 6px; background: var(--chip); border-radius: 3px; overflow: hidden; vertical-align: middle; margin-right: 6px; }
.span-bar { display: block; height: 100%; background: var(--crit); opacity: 0.65; border-radius: 3px; }
.span-text { font-family: var(--font-mono); font-size: 11px; color: var(--ink-3); white-space: nowrap; }
.risk-method { font: var(--text-micro); color: var(--ink-3); max-width: 100ch; margin: var(--space-4) 0 0; line-height: 1.6; }
</style>
