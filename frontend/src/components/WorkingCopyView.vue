<template>
  <div class="wc-wrap">
    <div class="view-bar">
      <div class="strip-title">
        <span class="strip-sub"><InfoTip>
          A derived file: the source .xer's own lines, with only the listed cells rewritten. Nothing else moves,
          and the manifest records both hashes and the diff that proves it.
        </InfoTip></span>
      </div>
      <div class="wc-actions" v-if="support.ok && file">
        <button class="wc-btn" @click="addRow">Add a change</button>
        <button
          v-if="notes.length"
          class="wc-btn"
          :disabled="!noteSupport.ok"
          :title="noteSupport.ok ? 'One P6 notebook topic per open review note' : noteSupport.reason || ''"
          @click="addNotes"
        >
          Carry {{ notes.length }} review {{ notes.length === 1 ? 'note' : 'notes' }}
        </button>
        <button class="wc-run" :disabled="running || !ready" @click="run">
          {{ running ? 'Writing…' : 'Write working copy' }}
        </button>
      </div>
    </div>

    <div v-if="!support.ok" class="wc-notice">{{ support.reason }}</div>

    <div v-else-if="!file" class="wc-notice">
      The file this schedule came from is not in this page (it was reopened from this browser's cache), so its
      bytes are not here to edit. Load the .xer again to write a working copy from it.
      <button class="wc-btn" @click="$emit('need-file')">Load the file</button>
    </div>

    <div v-else class="wc-body">
      <RescheduledCopy :data="data" :file="file" />
      <datalist :id="listId">
        <option v-for="a in data.activities" :key="a.task_id" :value="a.task_code">{{ a.task_name }}</option>
      </datalist>

      <table class="wc-edit">
        <thead>
          <tr><th class="n">#</th><th>Change</th><th>Fields</th><th></th></tr>
        </thead>
        <tbody>
          <tr v-for="(row, i) in rows" :key="i" :class="{ 'row-bad': rowProblem(row) }">
            <td class="n">{{ i + 1 }}</td>
            <td>
              <select v-model="row.op" class="wc-select">
                <option value="set_name">Rename an activity</option>
                <option value="set_duration">Change remaining duration</option>
                <option value="remove_constraint">Remove a constraint</option>
                <option value="add_link">Add a relationship</option>
                <option value="remove_link">Remove a relationship</option>
                <option value="set_note" :disabled="!noteSupport.ok">Add a notebook note</option>
                <option value="insert_activity">Insert an activity</option>
                <option value="delete_activity">Delete an activity</option>
                <option value="dissolve_activity">Dissolve an activity (join its logic)</option>
                <option v-for="p in progressOps" :key="p.op" :value="p.op">{{ p.label }}</option>
              </select>
            </td>
            <td class="wc-fields">
              <template v-if="row.op === 'add_link' || row.op === 'remove_link'">
                <label>Predecessor <input :list="listId" v-model="row.pred" placeholder="Activity ID" class="wc-code" /></label>
                <label>Successor <input :list="listId" v-model="row.succ" placeholder="Activity ID" class="wc-code" /></label>
                <template v-if="row.op === 'add_link'">
                  <label>Type
                    <select v-model="row.type" class="wc-select">
                      <option>PR_FS</option><option>PR_SS</option><option>PR_FF</option><option>PR_SF</option>
                    </select>
                  </label>
                  <label>Lag (days) <input type="number" step="0.5" v-model.number="row.lag" class="wc-num" /></label>
                </template>
              </template>
              <template v-else-if="row.op === 'insert_activity'">
                <label>New code <input v-model="row.code" placeholder="Activity ID" class="wc-code" maxlength="40" /></label>
                <label>Name <input v-model="row.name" class="wc-name" maxlength="255" /></label>
                <label>Duration (working days) <input type="number" min="0" step="0.5" v-model.number="row.days" class="wc-num" /></label>
                <span class="wc-hint">Goes under the project's root WBS with its default calendar, and has no dates until the copy is recalculated.</span>
              </template>
              <template v-else>
                <label v-if="needsActivity(row.op) || !isProgress(row.op)">Activity <input :list="listId" v-model="row.code" placeholder="Activity ID" class="wc-code" /></label>
                <ProgressEditFields v-if="isProgress(row.op)" :row="row" />
                <label v-if="row.op === 'delete_activity'" class="wc-also">
                  <input type="checkbox" v-model="row.drop" /> Also remove its relationships (this opens the logic around it)
                </label>
                <span v-if="row.op === 'dissolve_activity'" class="wc-hint">Joins each predecessor to each successor, finish to start with no lag; anything else is refused.</span>
                <label v-if="row.op === 'set_name'">New name <input v-model="row.name" class="wc-name" maxlength="255" /></label>
                <label v-if="row.op === 'set_duration'">
                  Remaining (working days) <input type="number" min="0" step="0.5" v-model.number="row.days" class="wc-num" />
                </label>
                <label v-if="row.op === 'set_note'" class="wc-note-field">
                  Note <textarea v-model="row.text" rows="2" class="wc-text" placeholder="What the contractor should read in P6"></textarea>
                </label>
              </template>
              <span v-if="rowProblem(row)" class="wc-row-hint">{{ rowProblem(row) }}</span>
            </td>
            <td class="wc-remove"><button aria-label="Remove this change" title="Remove this change" @click="removeRow(i)">&times;</button></td>
          </tr>
          <tr v-if="!rows.length">
            <td colspan="4" class="wc-empty">
              No changes yet. A working copy answers a submission with a file instead of a letter: rename,
              compress a duration, drop an imposed date, add missing logic, leave a notebook note.
            </td>
          </tr>
        </tbody>
      </table>

      <label v-if="rows.length" class="wc-also">
        <input type="checkbox" v-model="alsoReschedule" />
        Then recalculate every date with XERlock, so the dates follow these edits. The copy then says its dates are XERlock's, not P6's.
      </label>

      <div v-if="running" class="wc-running"><span class="spinner"></span>{{ stage || 'Writing…' }}</div>
      <p v-if="error" class="wc-error">{{ error }}</p>

      <template v-if="result">
        <p v-if="result.manifest.rescheduled" class="recalc-note"><strong>{{ result.manifest.rescheduled.statement }}</strong> Settings: {{ result.manifest.rescheduled.options.progress_mode }} progress mode, {{ result.manifest.rescheduled.options.float_type }} float, data date {{ result.manifest.rescheduled.options.data_date }}; read back with {{ result.manifest.rescheduled.round_trip.differing }} differences.</p>
        <PipelineSteps :steps="pipeline" />
        <div class="wc-headline">
          <span class="wc-h-k">{{ result.summary.edits }} {{ result.summary.edits === 1 ? 'edit' : 'edits' }}</span>
          <span class="wc-h-k">{{ result.summary.activities }} {{ result.summary.activities === 1 ? 'activity' : 'activities' }}</span>
          <span class="wc-h-k">{{ result.summary.lines_replaced }} replaced · {{ result.summary.lines_added }} added · {{ result.summary.lines_removed }} removed</span>
          <span class="wc-h-sub">{{ share }}</span>
        </div>

        <div class="wc-hashes">
          <div class="wc-hash">
            <span class="wc-label">Source</span>
            <code title="SHA-256 of the file as submitted">{{ short(result.manifest.source.sha256) }}</code>
            <button class="wc-copy" title="Copy the full SHA-256" @click="copy(result.manifest.source.sha256, 'source')">
              {{ copied === 'source' ? 'copied' : 'copy' }}
            </button>
            <span class="wc-hash-name">{{ result.manifest.source.filename }} · {{ kb(result.manifest.source.size_bytes) }} · {{ result.manifest.source.encoding }}</span>
          </div>
          <div class="wc-hash">
            <span class="wc-label">Working copy</span>
            <code title="SHA-256 of the file this page wrote">{{ short(result.manifest.result.sha256) }}</code>
            <button class="wc-copy" title="Copy the full SHA-256" @click="copy(result.manifest.result.sha256, 'result')">
              {{ copied === 'result' ? 'copied' : 'copy' }}
            </button>
            <span class="wc-hash-name">{{ result.manifest.result.filename }} · {{ kb(result.manifest.result.size_bytes) }}</span>
          </div>
        </div>

        <ul v-if="result.warnings.length" class="wc-warn">
          <li v-for="(w, i) in result.warnings" :key="i">{{ w }}</li>
        </ul>

        <div class="wc-downloads">
          <button class="wc-run" @click="downloadXer">Download the working copy (.xer)</button>
          <button class="wc-btn" @click="downloadManifest">Download the manifest (.json)</button>
          <span class="wc-hint">Send both, or keep the manifest: it is what answers "was this changed?".</span>
        </div>

        <div class="wc-table-head"><h3>What changed</h3></div>
        <div class="wc-grid">
          <table class="wc-table">
            <thead><tr><th class="n">#</th><th>Activity</th><th>Change</th></tr></thead>
            <tbody>
              <tr v-for="e in result.journal" :key="e.n">
                <td class="n">{{ e.n }}</td>
                <td class="code-cell">{{ e.task_code || '—' }}</td>
                <td>{{ e.detail }}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <details class="wc-diff">
          <summary>Line diff against the source ({{ result.diff.lines_changed }} {{ result.diff.lines_changed === 1 ? 'line' : 'lines' }})</summary>
          <pre>{{ result.diff.text || 'No line changed.' }}</pre>
          <p v-if="result.diff.truncated" class="wc-hint">The diff is long; the manifest carries the counts and the hashes.</p>
        </details>

        <div class="wc-verify">
          <span class="wc-label">Check a file against these hashes</span>
          <input type="file" accept=".xer" @change="verify" />
          <span v-if="verifyResult" class="wc-verify-result" :class="verifyResult.kind">{{ verifyResult.text }}</span>
        </div>
      </template>

      <p v-else-if="!running && !error" class="wc-hint wc-explain">
        The working copy changes data, not the schedule: durations, relationships and constraints are file
        values, and P6 recomputes the dates on open or on F9. This page does not reschedule, so the dates it
        exports are the source's.
      </p>
    </div>
  </div>
</template>

<script lang="ts">
import RescheduledCopy from './RescheduledCopy.vue'
import InfoTip from './ui/InfoTip.vue'
import PipelineSteps, { type PipelineStep } from './ui/PipelineSteps.vue'
import { defineComponent, type PropType } from 'vue'
import { activityByCode } from '../utils/scenario'
import ProgressEditFields from './ProgressEditFields.vue'
import { PROGRESS_OPS, isProgressOp, needsActivity, progressEdit, progressProblem, type ProgressRow } from '../utils/progressEdits'
import { downloadJson } from '../utils/export'
import {
  APP_VERSION, downloadBytes, notebookSupport, sha256Hex, workingCopySupport,
  type WorkingCopyEdit, type WorkingCopyOp, type WorkingCopyPayload,
} from '../utils/workingCopy'
import type { Activity, Schedule } from '../types/schedule'

interface Row extends ProgressRow {
  op: WorkingCopyOp
  code: string
  name: string
  days: number | null
  pred: string
  succ: string
  type: string
  lag: number | null
  text: string
  /** delete_activity: also drop its relationships. */
  drop: boolean
}

/** One open review note, as the page hands it to this view. */
interface ReviewNote { task_id: number; code: string; text: string }

let seq = 0

export default defineComponent({
  name: 'WorkingCopyView',
  components: { RescheduledCopy, ProgressEditFields, InfoTip, PipelineSteps },
  props: {
    data: { type: Object as PropType<Schedule>, required: true },
    /** The File the schedule was parsed from. Null when the page was reloaded and the
     *  schedule came back from the browser's cache: there are no bytes to edit. */
    file: { type: Object as PropType<File | null>, default: null },
    notes: { type: Array as PropType<ReviewNote[]>, default: () => [] },
  },
  emits: ['jump', 'need-file'],
  data() {
    return {
      listId: `wc-activities-${++seq}`,
      rows: [] as Row[],
      progressOps: PROGRESS_OPS,
      // Recalculate every date in the same copy, after the edits (the writer's 'reschedule').
      alsoReschedule: false,
      running: false,
      stage: '',
      error: null as string | null,
      result: null as WorkingCopyPayload | null,
      bytes: null as Uint8Array | null,
      copied: '',
      verifyResult: null as { kind: 'ok' | 'bad'; text: string } | null,
    }
  },
  computed: {
    support(): { ok: boolean; reason: string | null } { return workingCopySupport(this.data) },
    noteSupport(): { ok: boolean; reason: string | null } { return notebookSupport(this.data) },
    /** Every row that carries enough to write, with the codes resolved to ids. */
    edits(): WorkingCopyEdit[] {
      const out: WorkingCopyEdit[] = []
      for (const row of this.rows) {
        if (this.rowProblem(row)) continue
        const act = (code: string): Activity | null => activityByCode(this.data, code)
        if (row.op === 'insert_activity') {
          out.push({ op: row.op, proj_id: this.data.project.proj_id, code: row.code.trim(), name: row.name.trim(), days: row.days ?? 0 })
          continue
        }
        if (row.op === 'add_link' || row.op === 'remove_link') {
          // An existing activity is named by its id; one inserted earlier in this batch by its code, under its own key.
          const end = (code: string, key: 'pred' | 'succ') => {
            const a = act(code)
            return a ? { [key]: a.task_id } : { [`${key}_code`]: code.trim() }
          }
          const ends = { ...end(row.pred, 'pred'), ...end(row.succ, 'succ') }
          out.push(row.op === 'add_link'
            ? { op: row.op, ...ends, type: row.type, lag_days: row.lag ?? 0 }
            : { op: row.op, ...ends })
          continue
        }
        if (isProgressOp(row.op)) {
          out.push(progressEdit(row, needsActivity(row.op) ? act(row.code)!.task_id : null))
          continue
        }
        const a = act(row.code)!
        if (row.op === 'set_name') out.push({ op: row.op, task_id: a.task_id, name: row.name.trim() })
        else if (row.op === 'set_duration') out.push({ op: row.op, task_id: a.task_id, days: row.days ?? 0 })
        else if (row.op === 'set_note') out.push({ op: row.op, task_id: a.task_id, text: row.text.trim() })
        else if (row.op === 'delete_activity') out.push({ op: row.op, task_id: a.task_id, drop_links: row.drop })
        else out.push({ op: row.op, task_id: a.task_id })
      }
      return out.length && this.alsoReschedule ? [...out, { op: 'reschedule' }] : out
    },
    ready(): boolean { return this.edits.length > 0 },
    /** What went in, what was done, what came out, and what checked it: the working copy's own audit trail, as steps. */
    pipeline(): PipelineStep[] {
      const r = this.result
      if (!r) return []
      const m = r.manifest
      const steps: PipelineStep[] = [
        { label: 'Source .xer', sub: this.short(m.source.sha256) },
        { label: `${r.summary.edits} ${r.summary.edits === 1 ? 'edit' : 'edits'}`, sub: `${r.summary.activities} ${r.summary.activities === 1 ? 'activity' : 'activities'}` },
        { label: 'Working copy', sub: this.short(m.result.sha256) },
      ]
      if (m.rescheduled) steps.push({ label: 'Read back', sub: `${m.rescheduled.round_trip.differing} differences`, ok: m.rescheduled.round_trip.differing === 0 })
      return steps
    },
    share(): string {
      const v = this.result?.manifest.verification.unchanged_line_share
      return v == null ? '' : `${(v * 100).toFixed(2)}% of the source's lines are byte-identical`
    },
  },
  watch: {
    'data.project.proj_short_name'() { this.reset() },
    alsoReschedule() { this.result = null; this.bytes = null; this.error = null; this.verifyResult = null },
    rows: { deep: true, handler() { this.result = null; this.bytes = null; this.error = null; this.verifyResult = null } },
  },
  methods: {
    reset() { this.rows = []; this.result = null; this.bytes = null; this.error = null; this.verifyResult = null },
    addRow() {
      this.rows.push({ op: 'set_name', code: '', name: '', days: null, pred: '', succ: '', type: 'PR_FS', lag: 0, text: '', date: '', start: '', pct: null, cstr: '', drop: false })
    },
    removeRow(i: number) { this.rows.splice(i, 1) },
    /** Open review notes become P6 notebook topics, one per activity, oldest first. */
    addNotes() {
      const already = new Set(this.rows.filter(r => r.op === 'set_note').map(r => r.code))
      for (const n of this.notes) {
        if (already.has(n.code)) continue
        this.rows.push({ op: 'set_note', code: n.code, name: '', days: null, pred: '', succ: '', type: 'PR_FS', lag: 0, text: n.text, date: '', start: '', pct: null, cstr: '', drop: false })
      }
    },
    isProgress: isProgressOp,
    needsActivity,
    /** Codes of the activities inserted by rows ABOVE `row`: the writer resolves a code only once it has been inserted,
     *  and an earlier-than-insertion name would be read as an existing activity's id instead. */
    insertedCodes(row: Row): Set<string> {
      // Only an insertion that will be sent counts: a row with a problem is left out of the batch.
      const above = this.rows.slice(0, this.rows.indexOf(row))
      return new Set(above.filter(r => r.op === 'insert_activity' && !this.rowProblem(r)).map(r => r.code.trim()))
    },
    isEmptyRow(row: Row): boolean {
      if (row.op === 'set_data_date') return false
      if (row.op === 'insert_activity') return !row.code.trim() && !row.name.trim()
      if (row.op === 'add_link' || row.op === 'remove_link') return !row.pred.trim() && !row.succ.trim()
      return !row.code.trim()
    },
    /** The row's own problem, shown inline and used to keep it out of the batch. */
    rowProblem(row: Row): string | null {
      if (this.isEmptyRow(row)) return 'Pick an activity.'
      if (row.op === 'set_note' && !this.noteSupport.ok) return this.noteSupport.reason
      const act = (code: string): Activity | null => activityByCode(this.data, code)
      if (row.op === 'insert_activity') {
        if (!row.code.trim()) return 'Enter the new activity\'s code.'
        if (act(row.code.trim())) return 'An activity in this file already has that code.'
        if (this.rows.filter(r => r.op === 'insert_activity' && r.code.trim() === row.code.trim()).length > 1) return 'Another inserted activity has that code.'
        if (!row.name.trim()) return 'Enter the new activity\'s name.'
        if (row.days == null || Number.isNaN(row.days) || row.days < 0) return 'Enter its duration in working days (0 or more).'
        return null
      }
      if (row.op === 'add_link' || row.op === 'remove_link') {
        const named = (code: string) => act(code) || (this.insertedCodes(row).has(code.trim()) ? code : null)
        if (!named(row.pred)) return 'No activity has that predecessor ID in this file (an activity inserted by a row below this one cannot be named yet).'
        if (!named(row.succ)) return 'No activity has that successor ID in this file (an activity inserted by a row below this one cannot be named yet).'
        if (row.pred.trim() === row.succ.trim()) return 'An activity cannot be linked to itself.'
        return null
      }
      const a = act(row.code)
      if (needsActivity(row.op) && !a) return 'No activity has that ID in this file.'
      if (isProgressOp(row.op)) return progressProblem(row)
      if (!a) return 'No activity has that ID in this file.'
      if (row.op === 'set_name' && !row.name.trim()) return 'Enter the new name.'
      if (row.op === 'set_duration') {
        if (row.days == null || Number.isNaN(row.days)) return 'Enter the new remaining duration in days.'
        if (row.days < 0) return 'A duration cannot be negative.'
      }
      if (row.op === 'set_note' && !row.text.trim()) return 'Enter the note.'
      return null
    },
    async run() {
      if (!this.file) return
      this.running = true
      this.error = null
      this.result = null
      this.bytes = null
      try {
        const { runWorkingCopyLocally } = await import('../utils/localParser')
        const { payload, bytes } = await runWorkingCopyLocally(
          this.file, JSON.parse(JSON.stringify(this.edits)), APP_VERSION, s => { this.stage = s })
        this.result = payload as WorkingCopyPayload
        this.bytes = bytes
      } catch (e) {
        this.error = (e as Error).message
      } finally {
        this.running = false
      }
    },
    downloadXer() {
      if (!this.result || !this.bytes) return
      downloadBytes(this.bytes, this.result.manifest.result.filename, 'text/plain')
    },
    downloadManifest() {
      if (!this.result) return
      downloadJson(this.result.manifest, this.result.manifest.result.filename.replace(/\.xer$/i, '.xerlock.json'))
    },
    async copy(text: string, which: string) {
      try {
        await navigator.clipboard.writeText(text)
        this.copied = which
        setTimeout(() => { this.copied = '' }, 1500)
      } catch { /* clipboard blocked: the hash is still on screen */ }
    },
    /** Hash a file the user picks and say which of the two it is, if either. */
    async verify(ev: Event) {
      const input = ev.target as HTMLInputElement
      const f = input.files?.[0]
      if (!f || !this.result) return
      const hash = await sha256Hex(await f.arrayBuffer())
      if (hash === this.result.manifest.result.sha256) {
        this.verifyResult = { kind: 'ok', text: `${f.name} is this working copy, byte for byte.` }
      } else if (hash === this.result.manifest.source.sha256) {
        this.verifyResult = { kind: 'ok', text: `${f.name} is the source file, unchanged.` }
      } else {
        this.verifyResult = { kind: 'bad', text: `${f.name} matches neither file: its SHA-256 is ${hash.slice(0, 16)}…` }
      }
      input.value = ''
    },
    short(hash: string): string { return `${hash.slice(0, 8)}…${hash.slice(-8)}` },
    kb(n: number): string { return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} kB` },
  },
})
</script>

<style scoped>
.wc-wrap { background: var(--white); border: 1px solid var(--gray-300); border-radius: var(--radius-md); overflow: hidden; }
.wc-actions { display: flex; gap: var(--space-2); margin-left: auto; align-items: center; }
.wc-btn { border: 1px solid var(--line); background: var(--panel); color: var(--ink-2); border-radius: var(--radius-sm); padding: 6px 12px; font: var(--text-small); cursor: pointer; }
.wc-btn:hover { background: var(--chip); }
.wc-run { border: 1px solid var(--accent); background: var(--accent); color: var(--on-solid); border-radius: var(--radius-sm); padding: 6px 14px; font: var(--text-small); font-weight: 600; cursor: pointer; }
.wc-run:disabled { opacity: 0.5; cursor: default; }
.wc-body { padding: var(--space-4); }
.wc-notice { margin: var(--space-4); padding: var(--space-3) var(--space-4); border: 1px solid var(--near); background: var(--near-tint); border-radius: var(--radius-sm); font: var(--text-small); color: var(--ink); display: flex; gap: var(--space-3); align-items: center; flex-wrap: wrap; }
.wc-edit { width: 100%; border-collapse: collapse; font: var(--text-small); }
.wc-edit th { text-align: left; font: var(--text-micro); text-transform: uppercase; color: var(--ink-3); border-bottom: 1px solid var(--line); padding: 4px 6px; }
.wc-edit td { padding: 6px; border-bottom: 1px solid var(--line-soft, var(--gray-150)); vertical-align: top; }
.wc-edit .n { width: 26px; font-family: var(--font-mono); color: var(--ink-3); }
.wc-fields { display: flex; align-items: flex-end; gap: var(--space-3); flex-wrap: wrap; }
.wc-fields label { display: flex; flex-direction: column; gap: 3px; font: var(--text-micro); color: var(--ink-3); }
.wc-select, .wc-code, .wc-num, .wc-name, .wc-text { border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 4px 8px; background: var(--panel); color: var(--ink); font: var(--text-small); }
.wc-code { width: 130px; font-family: var(--font-mono); }
.wc-num { width: 90px; font-family: var(--font-mono); }
.wc-name { width: 220px; }
.wc-note-field { flex: 1 1 320px; }
.wc-text { width: 100%; resize: vertical; font: var(--text-small); }
.wc-row-hint { font: var(--text-micro); color: var(--crit); }
.row-bad td { background: var(--crit-tint); }
.wc-remove { width: 28px; }
.wc-remove button { border: none; background: none; color: var(--ink-3); font-size: 18px; line-height: 1; cursor: pointer; }
.wc-remove button:hover { color: var(--crit); }
.wc-empty { color: var(--ink-3); font: var(--text-small); padding: var(--space-4); }
.wc-running { display: flex; align-items: center; gap: var(--space-2); font: var(--text-small); color: var(--ink-2); padding: var(--space-3) 0; }
.spinner { width: 14px; height: 14px; border: 2px solid var(--line); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.wc-error { margin: var(--space-3) 0; padding: 8px 12px; border: 1px solid var(--crit); background: var(--crit-tint); border-radius: var(--radius-sm); font: var(--text-small); color: var(--crit); }
.wc-headline { display: flex; align-items: baseline; gap: var(--space-4); flex-wrap: wrap; margin: var(--space-3) 0; padding: var(--space-3) var(--space-4); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--panel-2); }
.wc-h-k { font-family: var(--font-mono); font-size: 14px; font-weight: 700; color: var(--ink); }
.wc-h-sub { font: var(--text-micro); color: var(--ink-3); }
.wc-hashes { display: grid; gap: var(--space-2); margin-bottom: var(--space-3); }
.wc-hash { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; }
.wc-hash code { font-family: var(--font-mono); font-size: 13px; color: var(--ink); background: var(--panel-2); border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 3px 8px; }
.wc-hash-name { font: var(--text-micro); color: var(--ink-3); }
.wc-copy { border: 1px solid var(--line); background: var(--panel); color: var(--ink-3); border-radius: var(--radius-sm); font: var(--text-micro); padding: 2px 7px; cursor: pointer; }
.wc-copy:hover { color: var(--accent); }
.wc-label { font: var(--text-micro); text-transform: uppercase; letter-spacing: 0.05em; color: var(--ink-3); min-width: 96px; }
.wc-warn { margin: 0 0 var(--space-3); padding-left: 18px; font: var(--text-small); color: var(--ink-2); }
.wc-warn li { margin-bottom: 4px; }
.wc-downloads { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-bottom: var(--space-4); }
.wc-hint { font: var(--text-micro); color: var(--ink-3); margin: 0; }
.wc-explain { padding: var(--space-3) 0; max-width: 90ch; line-height: 1.6; }
.wc-table-head { display: flex; align-items: center; justify-content: space-between; margin: var(--space-4) 0 var(--space-2); }
.wc-table-head h3 { font: var(--text-h3); color: var(--ink); margin: 0; }
.wc-grid { overflow-x: auto; border: 1px solid var(--line); border-radius: var(--radius-md); }
.wc-table { width: 100%; border-collapse: collapse; font: var(--text-small); }
.wc-table th { text-align: left; font: var(--text-micro); text-transform: uppercase; color: var(--ink-3); background: var(--panel-2); padding: 6px; border-bottom: 1px solid var(--line); }
.wc-table td { padding: 5px 6px; border-bottom: 1px solid var(--line-soft, var(--gray-150)); }
.wc-table .n { width: 26px; font-family: var(--font-mono); color: var(--ink-3); }
.code-cell { font-family: var(--font-mono); font-weight: 600; color: var(--accent); }
.wc-diff { margin-top: var(--space-4); }
.wc-diff summary { cursor: pointer; font: var(--text-small); color: var(--ink-2); }
.wc-diff pre { max-height: 340px; overflow: auto; background: var(--panel-2); border: 1px solid var(--line); border-radius: var(--radius-sm); padding: var(--space-3); font-family: var(--font-mono); font-size: 12px; line-height: 1.5; white-space: pre; }
.wc-verify { display: flex; align-items: center; gap: var(--space-3); flex-wrap: wrap; margin-top: var(--space-4); padding-top: var(--space-3); border-top: 1px solid var(--line); }
.wc-verify-result { font: var(--text-small); }
.wc-verify-result.ok { color: var(--ok); }
.wc-verify-result.bad { color: var(--crit); }
</style>
