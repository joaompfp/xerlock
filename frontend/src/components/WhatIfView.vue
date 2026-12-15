<template>
  <div class="wi-wrap">
    <div class="view-bar">
      <div class="strip-title">
        <span class="strip-sub">
          Proposed edits, rescheduled in memory with the engine that reproduces the file. Nothing is written back:
          the answer is a comparison, not a modified schedule.
        </span>
      </div>
      <div class="wi-actions" v-if="support.ok">
        <button class="wi-btn" @click="addRow">Add a change</button>
        <button class="wi-run" :disabled="running || !rows.length" @click="run">{{ running ? 'Rescheduling…' : 'Run what-if' }}</button>
      </div>
    </div>

    <RecalcNote :project="data.project" />
    <p v-if="onRecalculated && support.ok" class="recalc-note">This what-if starts from XERlock's recalculation of the file, not from the dates the file stored: its baseline, and every date below, are the recalculation's.</p>
    <div v-if="!support.ok" class="wi-notice">{{ support.reason }}</div>

    <div v-else class="wi-body">
      <datalist :id="listId">
        <option v-for="a in data.activities" :key="a.task_id" :value="a.task_code">{{ a.task_name }}</option>
      </datalist>

      <table class="wi-edit">
        <thead>
          <tr><th class="n">#</th><th>Change</th><th>Fields</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="(row, i) in rows" :key="i" :class="{ 'row-bad': rowProblem(row) }">
            <td class="n">{{ i + 1 }}</td>
            <td>
              <select v-model="row.op" class="wi-select" aria-label="Change to try">
                <option value="remove_constraint">Remove constraint</option>
                <option value="set_duration">Change remaining duration</option>
                <option value="add_link">Add relationship</option>
                <option value="remove_link">Remove relationship</option>
                <option value="add_fragnet">Add a fragnet</option>
              </select>
            </td>
            <td class="wi-fields">
              <template v-if="row.op === 'remove_constraint' || row.op === 'set_duration'">
                <label>Activity <input :list="listId" v-model="row.code" placeholder="Activity ID" class="wi-code" /></label>
                <label v-if="row.op === 'set_duration'">
                  Remaining (working days)
                  <input type="number" min="0" step="0.5" v-model.number="row.days" class="wi-num" />
                </label>
              </template>
              <WhatIfFragnet v-else-if="row.op === 'add_fragnet'" :draft="row.fragnet" :list-id="listId" />
              <template v-else>
                <label>Predecessor <input :list="listId" v-model="row.pred" placeholder="Activity ID" class="wi-code" /></label>
                <label>Successor <input :list="listId" v-model="row.succ" placeholder="Activity ID" class="wi-code" /></label>
                <template v-if="row.op === 'add_link'">
                  <label>Type
                    <select v-model="row.type" class="wi-select">
                      <option>PR_FS</option><option>PR_SS</option><option>PR_FF</option><option>PR_SF</option>
                    </select>
                  </label>
                  <label>Lag (days) <input type="number" step="0.5" v-model.number="row.lag" class="wi-num" /></label>
                </template>
              </template>
              <span v-if="rowProblem(row)" class="wi-row-hint">{{ rowProblem(row) }}</span>
            </td>
            <td class="wi-remove"><button aria-label="Remove this change" title="Remove this change" @click="rows.splice(i, 1)">&times;</button></td>
          </tr>
          <tr v-if="!rows.length">
            <td colspan="4" class="wi-empty">No changes yet. Add one: drop an imposed date, compress a duration, add the missing relationship.</td>
          </tr>
        </tbody>
      </table>

      <div v-if="running" class="wi-running"><span class="spinner"></span>{{ stage || 'Rescheduling…' }}</div>
      <p v-if="error" class="wi-error">{{ error }}</p>

      <template v-if="result">
        <div class="wi-headline" :class="deltaClass">
          <span class="wi-h-finish">{{ formatDate(result.baseline.finish) }} → {{ formatDate(result.scenario.finish) }}</span>
          <span class="wi-h-delta">{{ signed(result.finish_delta_days) }} working days</span>
          <span class="wi-h-sub">
            {{ result.changed_count }} {{ result.changed_count === 1 ? 'activity changes' : 'activities change' }}
            · critical {{ result.baseline.critical_count }} → {{ result.scenario.critical_count }}
            ({{ result.scenario.critical_basis }})
          </span>
        </div>

        <div class="wi-applied">
          <span class="wi-label">Applied on the copy</span>
          <ul>
            <li v-for="(a, i) in result.applied" :key="i"><span class="code">{{ a.task_code }}</span>{{ a.detail }}</li>
          </ul>
        </div>

        <div class="wi-cols" v-if="result.newly_critical.length || result.left_critical.length">
          <div v-if="result.newly_critical.length" class="wi-chip-col">
            <span class="wi-label">Newly critical</span>
            <span class="wi-chip crit">{{ result.newly_critical.join(', ') }}</span>
          </div>
          <div v-if="result.left_critical.length" class="wi-chip-col">
            <span class="wi-label">No longer critical</span>
            <span class="wi-chip ok">{{ result.left_critical.join(', ') }}</span>
          </div>
        </div>

        <div v-if="result.added.length" class="wi-added">
          <h3>Proposed activities <span class="wi-sub">as the engine schedules them on the copy; none is in the file</span></h3>
          <table class="wi-table">
            <thead>
              <tr><th>Activity</th><th class="num">Start</th><th class="num">Finish</th><th class="num">Float</th><th></th></tr>
            </thead>
            <tbody>
              <tr v-for="c in result.added" :key="c.task_id">
                <td><span class="code">{{ c.task_code }}</span><span class="tname">{{ c.task_name }}</span>
                  <span class="tag tag-prop">proposed</span>
                  <span v-if="c.critical" class="tag tag-crit">critical</span>
                </td>
                <td class="num-cell">{{ formatDate(c.es) }}</td>
                <td class="num-cell">{{ formatDate(c.ef) }}</td>
                <td class="num-cell">{{ addedFloat(c.tf) }}</td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div class="wi-table-head">
          <h3>What moves</h3>
          <button class="wi-btn" @click="exportComparison">Export comparison (.xlsx)</button>
        </div>
        <div class="wi-table-scroll">
          <table class="wi-table">
            <thead>
              <tr>
                <th>Activity</th><th class="num">Start before</th><th class="num">Start after</th>
                <th class="num">Finish before</th><th class="num">Finish after</th>
                <th class="num">Float before</th><th class="num">Float after</th><th class="num">Δ start</th><th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="c in result.changed" :key="c.task_id" class="jump-row" title="Show in Gantt" @click="$emit('jump', c.task_id)">
                <td><span class="code">{{ c.task_code }}</span><span class="tname">{{ c.task_name }}</span>
                  <span v-if="c.newly_critical" class="tag tag-crit">critical</span>
                  <span v-else-if="c.left_critical" class="tag tag-ok">released</span>
                </td>
                <td class="num-cell">{{ formatDate(c.es_before) }}</td>
                <td class="num-cell">{{ formatDate(c.es_after) }}</td>
                <td class="num-cell">{{ formatDate(c.ef_before) }}</td>
                <td class="num-cell">{{ formatDate(c.ef_after) }}</td>
                <td class="num-cell">{{ float(c.tf_before, c.task_id) }}</td>
                <td class="num-cell">{{ float(c.tf_after, c.task_id) }}</td>
                <td class="num-cell" :class="deltaTone(c.es_delta_hrs)"><DeltaBar :value="c.es_delta_hrs ?? 0" :max-abs="deltaMax" />{{ signedDays(c.es_delta_hrs, c.task_id) }}</td>
                <td class="tg-cell"><JumpButton @jump="$emit('jump', c.task_id)" /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-if="result.truncated" class="wi-note">Only the first {{ result.changed.length }} changed activities are listed; the export holds the same list.</p>
        <p class="wi-note">
          The copy is rescheduled from the file's own network, calendars, progress and options.
          <template v-if="result.basis === 'recalculated'">The baseline is XERlock's recalculation of the file: nothing was checked against its stored dates, which differ from it in {{ result.self_check.differing }} {{ result.self_check.differing === 1 ? 'activity' : 'activities' }}.</template>
          <template v-else>The rebuild is checked against {{ result.self_check.compared }} unstarted activities' stored dates first.</template>
          The file on disk is untouched.
        </p>
      </template>

      <p v-if="!result && !running && !error && rows.length" class="wi-note">
        Run to see the finish delta and every activity that moves. A duration change keeps progress and logic as
        they are; removing a relationship leaves the schedule's own progress untouched.
      </p>
    </div>
  </div>
</template>

<script lang="ts">
import JumpButton from './JumpButton.vue'
import { defineComponent, type PropType } from 'vue'
import { formatDate } from '../utils/format'
import { activityByCode, runWhatIf, scenarioSupport, type WhatIfOp, type WhatIfResult } from '../utils/scenario'
import { exportWhatIfComparison } from '../utils/export'
import RecalcNote from './RecalcNote.vue'
import WhatIfFragnet from './WhatIfFragnet.vue'
import { emptyFragnet, fragnetOperation, fragnetProblem, isEmptyFragnet, type FragnetDraft } from '../utils/fragnetDraft'
import DeltaBar from './ui/DeltaBar.vue'
import type { Activity, Schedule } from '../types/schedule'

type Op = WhatIfOp['op']
interface Row { op: Op; code: string; days: number | null; pred: string; succ: string; type: string; lag: number | null; fragnet: FragnetDraft }

const newRow = (): Row => ({ op: 'remove_constraint', code: '', days: null, pred: '', succ: '', type: 'PR_FS', lag: 0, fragnet: emptyFragnet() })

let rowSeq = 0

export default defineComponent({
  name: 'WhatIfView',
  components: { JumpButton, RecalcNote, DeltaBar, WhatIfFragnet },
  props: { data: { type: Object as PropType<Schedule>, required: true } },
  emits: ['jump'],
  data() {
    return {
      listId: `wi-activities-${++rowSeq}`,
      rows: [newRow()] as Row[],
      running: false,
      stage: '',
      error: null as string | null,
      result: null as WhatIfResult | null,
    }
  },
  computed: {
    /** The largest start move in the result, so the bars of one table share a scale. */
    deltaMax(): number { return Math.max(0, ...(this.result?.changed ?? []).map(c => Math.abs(c.es_delta_hrs ?? 0))) },
    /** The page is showing XERlock's recalculation of this file (the view is given the marked copy). */
    onRecalculated(): boolean { return !!this.data.project.recalculated_by },
    support(): { ok: boolean; reason: string | null } { return scenarioSupport(this.data, this.onRecalculated) },
    deltaClass(): string {
      const d = this.result?.finish_delta_days
      if (d == null || d === 0) return ''
      return d > 0 ? 'is-late' : 'is-early'
    },
  },
  watch: {
    'data.project.proj_short_name'() {
      this.result = null
      this.error = null
      this.rows = [newRow()]
    },
  },
  methods: {
    formatDate,
    addRow() {
      this.rows.push(newRow())
    },
    /** True while the row has no input at all: an empty row is not yet a change. */
    isEmptyRow(row: Row): boolean {
      if (row.op === 'add_fragnet') return isEmptyFragnet(row.fragnet)
      return !row.code.trim() && !row.pred.trim() && !row.succ.trim() && row.days == null
    },
    /** The row's own problem, or null. Shown inline and used to block the run. */
    rowProblem(row: Row): string | null {
      if (this.isEmptyRow(row)) return null
      if (row.op === 'add_fragnet') return fragnetProblem(row.fragnet, this.data)
      const act = (code: string): Activity | null => activityByCode(this.data, code)
      if (row.op === 'remove_constraint' || row.op === 'set_duration') {
        if (!row.code.trim()) return 'Pick an activity.'
        const a = act(row.code)
        if (!a) return 'No activity has that ID in this file.'
        if (row.op === 'set_duration') {
          if (row.days == null || Number.isNaN(row.days)) return 'Enter the new remaining duration in days.'
          if (row.days < 0) return 'A duration cannot be negative.'
        }
        return null
      }
      const pred = act(row.pred)
      const succ = act(row.succ)
      if (!row.pred.trim() || !pred) return 'Pick a predecessor that exists in this file.'
      if (!row.succ.trim() || !succ) return 'Pick a successor that exists in this file.'
      if (pred.task_id === succ.task_id) return 'An activity cannot be linked to itself.'
      return null
    },
    buildOperations(): WhatIfOp[] | string {
      const ops: WhatIfOp[] = []
      for (let i = 0; i < this.rows.length; i++) {
        const row = this.rows[i]
        if (this.isEmptyRow(row)) continue
        const problem = this.rowProblem(row)
        if (problem) return `Change ${i + 1}: ${problem}`
        if (row.op === 'add_fragnet') {
          ops.push(fragnetOperation(row.fragnet, this.data))
        } else if (row.op === 'remove_constraint' || row.op === 'set_duration') {
          const a = activityByCode(this.data, row.code)!
          ops.push(row.op === 'set_duration'
            ? { op: 'set_duration', task_id: a.task_id, days: Number(row.days) }
            : { op: 'remove_constraint', task_id: a.task_id })
        } else {
          const pred = activityByCode(this.data, row.pred)!
          const succ = activityByCode(this.data, row.succ)!
          ops.push(row.op === 'add_link'
            ? { op: 'add_link', pred: pred.task_id, succ: succ.task_id, type: row.type, lag_days: Number(row.lag || 0) }
            : { op: 'remove_link', pred: pred.task_id, succ: succ.task_id })
        }
      }
      return ops.length ? ops : 'Add at least one change, and fill in its activity.'
    },
    async run() {
      if (this.running || !this.rows.length) return
      this.error = null
      const ops = this.buildOperations()
      if (typeof ops === 'string') { this.error = ops; return }
      this.running = true
      try {
        this.result = await runWhatIf(this.data, ops, s => { this.stage = s }, this.onRecalculated ? 'recalculated' : 'file')
      } catch (e) {
        this.error = (e as Error).message
      } finally {
        this.running = false
        this.stage = ''
      }
    },
    signed(v: number | null): string {
      if (v == null) return '—'
      const r = Math.round(v * 10) / 10
      return (r > 0 ? '+' : '') + r
    },
    signedDays(hrs: number | null, taskId: number): string {
      if (hrs == null) return '—'
      const per = this.data.activities.find(a => a.task_id === taskId)?.calendar_hrs_per_day || 8
      return this.signed(hrs / per) + ' d'
    },
    float(tf: number | null, taskId: number): string {
      if (tf == null) return '—'
      const per = this.data.activities.find(a => a.task_id === taskId)?.calendar_hrs_per_day || 8
      return this.signed(tf / per) + ' d'
    },
    /** A proposed activity's float, in the project's default-calendar days (it takes that calendar). */
    addedFloat(tf: number | null): string {
      if (tf == null) return '—'
      const per = this.data.calendars.find(c => c.default_flag)?.day_hr_cnt || 8
      return this.signed(tf / per) + ' d'
    },
    deltaTone(hrs: number | null): string {
      if (hrs == null || Math.abs(hrs) < 0.5) return ''
      return hrs > 0 ? 'late' : 'early'
    },
    async exportComparison() {
      if (!this.result) return
      try {
        await exportWhatIfComparison(this.data, this.result)
      } catch (e) {
        this.error = 'Export failed: ' + (e as Error).message
      }
    },
  },
})
</script>

<style scoped>
.wi-wrap { background: var(--white); border: 1px solid var(--gray-300); border-radius: var(--radius-md); overflow: hidden; }
.wi-actions { display: flex; gap: var(--space-2); margin-left: auto; }
.wi-btn { border: 1px solid var(--line); background: var(--panel); color: var(--ink-2); border-radius: var(--radius-sm); padding: 6px 12px; font: var(--text-small); cursor: pointer; }
.wi-btn:hover { background: var(--chip); }
.wi-run { border: 1px solid var(--accent); background: var(--accent); color: var(--on-solid); border-radius: var(--radius-sm); padding: 6px 14px; font: var(--text-small); font-weight: 600; cursor: pointer; }
.wi-run:disabled { opacity: 0.5; cursor: default; }
.wi-body { padding: var(--space-4); }
.wi-notice { margin: var(--space-4); padding: var(--space-3) var(--space-4); border: 1px solid var(--near); background: var(--near-tint); border-radius: var(--radius-sm); font: var(--text-small); color: var(--ink); }
.wi-edit { width: 100%; border-collapse: collapse; font: var(--text-small); }
.wi-edit th { text-align: left; font: var(--text-micro); text-transform: uppercase; color: var(--ink-3); border-bottom: 1px solid var(--line); padding: 4px 6px; }
.wi-edit td { padding: 6px; border-bottom: 1px solid var(--line-soft, var(--gray-150)); vertical-align: top; }
.wi-edit .n { width: 26px; font-family: var(--font-mono); color: var(--ink-3); }
.wi-fields { display: flex; align-items: flex-end; gap: var(--space-3); flex-wrap: wrap; }
.wi-fields label { display: flex; flex-direction: column; gap: 3px; font: var(--text-micro); color: var(--ink-3); }
.wi-select, .wi-code, .wi-num { border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 4px 8px; background: var(--panel); color: var(--ink); font: var(--text-small); }
.wi-code { width: 130px; font-family: var(--font-mono); }
.wi-num { width: 90px; font-family: var(--font-mono); }
.wi-row-hint { font: var(--text-micro); color: var(--crit); }
.row-bad td { background: var(--crit-tint); }
.wi-remove { width: 28px; }
.wi-remove button { border: none; background: none; color: var(--ink-3); font-size: 18px; line-height: 1; cursor: pointer; }
.wi-remove button:hover { color: var(--crit); }
.wi-added { margin-top: var(--space-4); }
.wi-added h3 { font: var(--text-small); font-weight: 600; margin: 0 0 var(--space-2); }
.wi-sub { font: var(--text-micro); font-weight: 400; color: var(--ink-3); }
.tag-prop { border: 1px dashed var(--ink-3); color: var(--ink-2); background: none; }
.wi-empty { color: var(--ink-3); font: var(--text-small); padding: var(--space-4); }
.wi-running { display: flex; align-items: center; gap: var(--space-2); font: var(--text-small); color: var(--ink-2); padding: var(--space-3) 0; }
.spinner { width: 14px; height: 14px; border: 2px solid var(--line); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.wi-error { margin: var(--space-3) 0; padding: 8px 12px; border: 1px solid var(--crit); background: var(--crit-tint); border-radius: var(--radius-sm); font: var(--text-small); color: var(--crit); }
.wi-headline { display: flex; align-items: baseline; gap: var(--space-3); flex-wrap: wrap; margin: var(--space-3) 0; padding: var(--space-3) var(--space-4); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--panel-2); }
.wi-headline.is-late { border-color: var(--crit); background: var(--crit-tint); }
.wi-headline.is-early { border-color: var(--ok); background: var(--ok-tint); }
.wi-h-finish { font-family: var(--font-mono); font-size: 18px; font-weight: 700; color: var(--ink); }
.wi-h-delta { font-family: var(--font-mono); font-size: 18px; font-weight: 700; color: var(--ink); }
.wi-h-sub { font: var(--text-micro); color: var(--ink-3); }
.wi-applied { margin-bottom: var(--space-3); }
.wi-label { display: block; font: var(--text-micro); text-transform: uppercase; letter-spacing: 0.05em; color: var(--ink-3); margin-bottom: 4px; }
.wi-applied ul { margin: 0; padding-left: 18px; font: var(--text-small); color: var(--ink-2); }
.wi-applied li { margin-bottom: 2px; }
.wi-cols { display: flex; gap: var(--space-5); flex-wrap: wrap; margin-bottom: var(--space-3); }
.wi-chip { display: inline-block; font: var(--text-small); padding: 3px 8px; border-radius: var(--radius-sm); }
.wi-chip.crit { background: var(--crit-tint); color: var(--crit); }
.wi-chip.ok { background: var(--ok-tint); color: var(--ok); }
.wi-table-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-3); margin: var(--space-4) 0 var(--space-2); }
.wi-table-head h3 { font: var(--text-h3); color: var(--ink); margin: 0; }
.wi-table-scroll { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--radius-md); }
.wi-table { width: 100%; border-collapse: collapse; font: var(--text-small); }
.wi-table th { text-align: left; font: var(--text-micro); text-transform: uppercase; color: var(--ink-3); background: var(--panel-2); padding: 6px; border-bottom: 1px solid var(--line); white-space: nowrap; }
.wi-table td { padding: 5px 6px; border-bottom: 1px solid var(--line-soft, var(--gray-150)); vertical-align: middle; }
.wi-table .num, .wi-table .num-cell { text-align: right; }
.wi-table .num-cell { font-family: var(--font-mono); white-space: nowrap; }
.wi-table .late { color: var(--crit); font-weight: 600; }
.wi-table .early { color: var(--ok); font-weight: 600; }
.jump-row { cursor: pointer; }
.jump-row:hover td { background: var(--panel-2); }
.code { font-family: var(--font-mono); font-weight: 600; color: var(--accent); margin-right: 6px; }
.tname { color: var(--ink-2); }
.tag { font: var(--text-micro); text-transform: uppercase; letter-spacing: 0.04em; padding: 1px 5px; border-radius: 3px; margin-left: 6px; }
.tag-crit { background: var(--crit-tint); color: var(--crit); }
.tag-ok { background: var(--ok-tint); color: var(--ok); }
.tg-cell { width: 30px; }
.to-gantt { border: none; background: none; color: var(--ink-3); cursor: pointer; }
.to-gantt:hover { color: var(--accent); }
.wi-note { font: var(--text-micro); color: var(--ink-3); margin: var(--space-2) 0 0; max-width: 100ch; line-height: 1.6; }
</style>
