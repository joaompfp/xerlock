<template>
  <CollapsibleSection :open="open" @toggle="open = !open">
    <template #title>Health over time <em v-if="points">({{ points.length }})</em></template>
    <template #hint>The same checks run on this file and on the snapshots saved in this browser, oldest first, so a series of updates shows whether the programme is getting healthier and which check moved. Not a DCMA figure: XERlock's roll-up.</template>
    <button class="run-btn" :disabled="loading" @click="load">{{ loading ? 'Reading the snapshots…' : points ? 'Read again' : 'Show the history' }}</button>
    <p v-if="error" class="risk-error">{{ error }}</p>
    <template v-if="points">
      <p v-if="points.length < 2" class="empty-state">Only this file so far. Save a snapshot of each update (Compare, Save snapshot) to build the history; only snapshots of "{{ data.project.proj_short_name }}" are used.</p>
      <template v-else>
        <p class="section-note">{{ basis }}</p>
        <svg class="hh-spark" :viewBox="`0 0 ${W} ${H}`" role="img" :aria-label="'Health score over ' + points.length + ' updates: ' + points.map(p => p.score).join(', ')">
          <line :x1="PAD" :x2="W - PAD" :y1="y(80)" :y2="y(80)" class="hh-ref" /><text :x="W - PAD" :y="y(80) - 3" class="hh-reflabel" text-anchor="end">80</text>
          <polyline :points="points.map((p, i) => x(i) + ',' + y(p.score)).join(' ')" class="hh-line" />
          <circle v-for="(p, i) in points" :key="i" :cx="x(i)" :cy="y(p.score)" r="3" class="hh-dot" />
        </svg>
        <table class="health-table hh-table">
          <thead><tr><th>Data date</th><th>File</th><th class="num">Score</th><th class="num">Checks passed</th></tr></thead>
          <tbody>
            <tr v-for="(p, i) in points" :key="i" :class="{ 'hh-now': p.label === NOW }">
              <td class="mono">{{ p.dataDate ? p.dataDate.slice(0, 10) : 'no data date' }}</td>
              <td>{{ p.label }}</td>
              <td class="num-cell">{{ p.score }}%</td>
              <td class="num-cell">{{ p.passed }} of {{ p.included }}</td>
            </tr>
          </tbody>
        </table>
        <h4 class="hh-h">Float ledger</h4>
        <p class="section-note">One activity followed through the updates by its code, with the finish and total float each file stored. Float is in days of the activity's own calendar.</p>
        <label class="hh-pick">Activity
          <select v-model="ledgerCode" aria-label="Activity to follow">
            <option v-for="a in followable" :key="a.task_code" :value="a.task_code">{{ a.task_code }} {{ a.task_name }}</option>
          </select>
        </label>
        <table class="health-table hh-ledger">
          <thead><tr><th>Data date</th><th>File</th><th class="num">Finish</th><th class="num">Float</th><th class="num">Float moved</th></tr></thead>
          <tbody>
            <tr v-for="(r, i) in ledger" :key="i">
              <td class="mono">{{ r.dataDate ? r.dataDate.slice(0, 10) : 'no data date' }}</td>
              <td>{{ r.label }}</td>
              <td class="num-cell">{{ r.found ? formatDate(r.finish) : 'not in this update' }}</td>
              <td class="num-cell">{{ r.found ? formatFloat(r.floatHrs, r.hrsPerDay) : '' }}</td>
              <td class="num-cell">{{ moved(i) }}</td>
            </tr>
          </tbody>
        </table>
        <h4 v-if="steps.some(s => s.changes.length)" class="hh-h">What moved between updates</h4>
        <ul class="hh-steps">
          <li v-for="(s, i) in steps.filter(s => s.changes.length)" :key="i">
            <b>{{ s.from }} → {{ s.to }}:</b>
            <span v-for="c in s.changes" :key="c.key" :class="['hh-change', c.direction]">{{ c.direction === 'worse' ? '▼' : '▲' }} {{ c.label }} ({{ c.from }} → {{ c.to }})</span>
          </li>
        </ul>
      </template>
    </template>
  </CollapsibleSection>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Schedule } from '../types/schedule'
import type { HealthConfig } from '../utils/healthChecks'
import { fingerprint, floatLedger, healthHistory, historyChanges, type HistoryChange, type HistoryInput, type HistoryPoint, type LedgerRow } from '../utils/healthHistory'
import { getSnapshotData, listSnapshots } from '../utils/snapshots'
import { formatDate, formatFloat } from '../utils/format'
import CollapsibleSection from './CollapsibleSection.vue'

const NOW = 'This file (on screen)'

/** Health score and check results across the snapshots saved in this browser, under one configuration. */
export default defineComponent({
  name: 'HealthHistory',
  components: { CollapsibleSection },
  props: {
    data: { type: Object as PropType<Schedule>, required: true },
    /** The schedule as the file stored it, when `data` shows the recalculation. */
    stored: { type: Object as PropType<Schedule | null>, default: null },
    cfg: { type: Object as PropType<HealthConfig>, required: true },
  },
  data() {
    return { open: false, loading: false, error: '', points: null as HistoryPoint[] | null, inputs: [] as HistoryInput[], ledgerCode: '', NOW, W: 520, H: 90, PAD: 14 }
  },
  computed: {
    basis(): string {
      return 'Every row is re-run under the targets, weights and thresholds configured now, on the values each file stored, so the rows are comparable with each other; '
        + 'they are not the scores anyone saw when each update arrived if the configuration has changed since.'
    },
    /** What can be followed: the activities of the file on screen that carry a code (milestones first). */
    followable(): { task_code: string; task_name: string }[] {
      const acts = this.data.activities.filter(a => a.task_code)
      const ms = acts.filter(a => a.task_type === 'TT_FinMile' || a.task_type === 'TT_Mile')
      return [...ms, ...acts.filter(a => !ms.includes(a))]
    },
    ledger(): LedgerRow[] { return this.ledgerCode ? floatLedger(this.inputs, this.ledgerCode) : [] },
    steps(): { from: string; to: string; changes: HistoryChange[] }[] {
      const p = this.points || []
      return p.slice(1).map((b, i) => ({ from: this.when(p[i]), to: this.when(b), changes: historyChanges(p[i], b) }))
    },
  },
  watch: {
    data() { this.points = null; this.inputs = [] },
    stored() { this.points = null; this.inputs = [] },
    // The headline score follows the configuration, so the history does too: re-run from the files already read.
    cfg: { deep: true, handler() { if (this.inputs.length) this.points = healthHistory(this.inputs, this.cfg) } },
  },
  methods: {
    formatDate,
    formatFloat,
    /** How far the float moved since the previous update that had the activity, in days of its calendar. */
    moved(i: number): string {
      const rows = this.ledger
      const now = rows[i]
      if (!now?.found || now.floatHrs == null) return ''
      const before = rows.slice(0, i).reverse().find(r => r.found && r.floatHrs != null)
      if (!before || before.floatHrs == null) return ''
      const d = Math.round(((now.floatHrs - before.floatHrs) / (now.hrsPerDay || 8)) * 10) / 10
      return d === 0 ? '0d' : (d > 0 ? '+' : '') + d + 'd'
    },
    when(p: HistoryPoint): string { return p.dataDate ? p.dataDate.slice(0, 10) : p.label },
    x(i: number): number { const n = Math.max(1, (this.points?.length || 1) - 1); return this.PAD + (i * (this.W - 2 * this.PAD)) / n },
    y(score: number): number { return this.H - this.PAD - (score / 100) * (this.H - 2 * this.PAD) },
    async load() {
      this.loading = true
      this.error = ''
      try {
        // The values the file stored: Recalculate mode shows the engine's, but a snapshot holds the file's own, so the
        // update on screen is taken from the stored schedule to keep every row on one basis.
        const base = this.stored ?? this.data
        const here = base.project
        const mine = fingerprint(base)
        const inputs: HistoryInput[] = [{ label: NOW, dataDate: here.data_date, data: base, order: Number.MAX_SAFE_INTEGER }]      // on screen: the newest submission of its date
        for (const m of await listSnapshots()) {
          if (m.proj !== here.proj_short_name) continue
          const d = await getSnapshotData(m.id)
          if (!d) continue
          if (fingerprint(d) === mine) continue      // the update on screen, saved: the same parse, not another submission
          inputs.push({ label: m.filename, dataDate: m.dataDate, data: d, order: m.savedAt })
        }
        this.inputs = inputs
        this.points = healthHistory(inputs, this.cfg)
        if (!this.followable.some(a => a.task_code === this.ledgerCode)) this.ledgerCode = this.followable[0]?.task_code ?? ''
      } catch (e) {
        this.error = e instanceof Error ? e.message : String(e)
      } finally {
        this.loading = false
      }
    },
  },
})
</script>

<style scoped>
.hh-spark { width: 100%; max-width: 520px; height: auto; margin: var(--space-2) 0; }
.hh-line { fill: none; stroke: var(--ink-2); stroke-width: 1.5; }
.hh-dot { fill: var(--ink); }
.hh-ref { stroke: var(--line); stroke-dasharray: 3 3; }
.hh-reflabel { font: var(--text-micro); fill: var(--ink-3); }
.hh-pick { display: flex; flex-direction: column; gap: 3px; font: var(--text-micro); color: var(--ink-3); max-width: 420px; margin-bottom: var(--space-2); }
.hh-now td { font-weight: 600; }
.hh-h { margin: var(--space-3) 0 var(--space-1); font: var(--text-small); }
.hh-steps { margin: 0; padding-left: 1.1em; font: var(--text-small); }
.hh-change { margin-left: 8px; white-space: nowrap; }
.hh-change.worse { color: var(--crit); }
.hh-change.better { color: var(--ok); }
</style>
