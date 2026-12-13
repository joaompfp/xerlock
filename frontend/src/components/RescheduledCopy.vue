<template>
  <section class="rc-card">
    <h3>Rescheduled working copy</h3>
    <p class="rc-lead">
      For a file exported without a recalculation in P6: the same .xer with its dates, float and longest-path flags rewritten
      from XERlock's engine, cell by cell. <strong>Those dates are XERlock's, not P6's</strong>, and the file says so in its manifest.
      It is read back before it is handed over, and only offered if it reproduces its own dates exactly.
    </p>
    <p v-if="!supported.ok" class="rc-refusal">{{ supported.reason }}</p>
    <div v-else class="rc-actions">
      <button class="wc-run" :disabled="running || !file" @click="run">{{ running ? 'Rescheduling…' : 'Write rescheduled copy' }}</button>
      <span v-if="!file" class="rc-hint">The file's bytes are not in this page: load the .xer again.</span>
    </div>
    <div v-if="running" class="wc-running"><span class="spinner"></span>{{ stage || 'Rescheduling…' }}</div>
    <p v-if="error" class="wc-error">{{ error }}</p>

    <template v-if="block">
      <p class="recalc-note"><strong>{{ block.statement }}</strong></p>
      <div class="rc-figures">
        <div><b>{{ block.activities_changed }}</b><span>activities rewritten</span></div>
        <div><b>{{ block.stored_dates_that_differed }}</b><span>stored dates that were wrong</span></div>
        <div><b>{{ block.round_trip.differing }} of {{ block.round_trip.compared }}</b><span>differences on reading it back</span></div>
        <div><b>{{ result!.summary.cells_changed }}</b><span>cells changed</span></div>
      </div>
      <p class="rc-settings">Settings used: {{ block.options.progress_mode }} progress mode, {{ block.options.float_type }} float, lag on the {{ block.options.lag_calendar }} calendar, critical = {{ block.options.critical_basis }}, data date {{ block.options.data_date }}.</p>
      <ul v-if="block.warnings.length" class="wc-warn"><li v-for="w in block.warnings" :key="w">{{ w }}</li></ul>
      <ul v-if="block.refusals.length" class="rc-notwritten"><li v-for="w in block.refusals" :key="w">Not written: {{ w }}</li></ul>
      <div class="rc-actions">
        <button class="wc-run" @click="download">Download {{ result!.manifest.result.filename }}</button>
        <button class="wc-btn" @click="downloadManifest">Download the manifest (.json)</button>
      </div>
      <details class="wc-diff">
        <summary>Every cell changed ({{ result!.summary.cells_changed }})</summary>
        <table class="wc-journal">
          <thead><tr><th>Activity</th><th>Cell</th><th>Was</th><th>Now</th></tr></thead>
          <tbody>
            <template v-for="e in result!.journal" :key="e.n">
              <tr v-for="(c, i) in e.cells" :key="e.n + '-' + i">
                <td>{{ e.task_code || 'Project' }}</td><td>{{ c.field }}</td><td>{{ c.before || '(empty)' }}</td><td>{{ c.after || '(empty)' }}</td>
              </tr>
            </template>
          </tbody>
        </table>
      </details>
    </template>
  </section>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Schedule } from '../types/schedule'
import { APP_VERSION, downloadBytes, type RescheduledBlock, type WorkingCopyPayload } from '../utils/workingCopy'
import { downloadJson } from '../utils/export'

/** The rescheduled working copy: writes the engine's dates into the .xer (backend/rescheduled.py) and shows what it
 *  wrote, whose dates they are, and what it declined to write. Its own state: it never touches the edit list. */
export default defineComponent({
  name: 'RescheduledCopy',
  props: {
    data: { type: Object as PropType<Schedule>, required: true },
    file: { type: Object as PropType<File | null>, default: null },
  },
  data() {
    return { running: false, stage: '', error: null as string | null, result: null as WorkingCopyPayload | null, bytes: null as Uint8Array | null }
  },
  computed: {
    supported(): { ok: boolean; reason: string | null } {
      const r = this.data.project.recalculation
      if (!r) return { ok: false, reason: 'This schedule was loaded before the recalculation engine; reload the file.' }
      if (!r.supported) return { ok: false, reason: `The engine does not model this file, so it cannot be rescheduled: ${r.reason || 'refused'}.` }
      return { ok: true, reason: null }
    },
    block(): RescheduledBlock | null { return this.result?.manifest.rescheduled ?? null },
  },
  watch: { 'data.project.proj_short_name'() { this.result = null; this.bytes = null; this.error = null } },
  methods: {
    async run() {
      if (!this.file) return
      this.running = true; this.error = null; this.result = null; this.bytes = null
      try {
        const { runWorkingCopyLocally } = await import('../utils/localParser')
        const { payload, bytes } = await runWorkingCopyLocally(this.file, [{ op: 'reschedule' }], APP_VERSION, s => { this.stage = s })
        this.result = payload as WorkingCopyPayload
        this.bytes = bytes
      } catch (e) {
        this.error = (e as Error).message
      } finally {
        this.running = false
      }
    },
    download() { if (this.result && this.bytes) downloadBytes(this.bytes, this.result.manifest.result.filename, 'text/plain') },
    downloadManifest() { if (this.result) downloadJson(this.result.manifest, this.result.manifest.result.filename.replace(/\.xer$/i, '.xerlock.json')) },
  },
})
</script>

<style scoped>
.rc-card { margin: var(--space-4); padding: var(--space-4); border: 1px solid var(--accent); border-radius: var(--radius-md); background: var(--panel); }
.rc-card h3 { margin: 0 0 var(--space-2); font-size: 1rem; }
.rc-lead, .rc-settings { font: var(--text-small); color: var(--ink-soft); margin: 0 0 var(--space-3); }
.rc-refusal { font: var(--text-small); color: var(--ink); }
.rc-actions { display: flex; gap: var(--space-3); align-items: center; margin: var(--space-3) 0; }
.rc-hint { font: var(--text-small); color: var(--ink-soft); }
.rc-figures { display: flex; gap: var(--space-5); flex-wrap: wrap; margin: var(--space-3) 0; }
.rc-figures div { display: flex; flex-direction: column; }
.rc-figures b { font-size: 1.25rem; }
.rc-figures span { font: var(--text-small); color: var(--ink-soft); }
.rc-notwritten { font: var(--text-small); color: var(--ink-soft); }
</style>
