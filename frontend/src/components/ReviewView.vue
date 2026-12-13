<template>
  <div class="review" ref="root">
    <div class="rv-actions no-export">
      <button class="btn-outline" @click="printPage">Print or save as PDF</button>
      <button class="btn-outline" @click="saveHtml">Download as HTML</button>
    </div>

    <header class="rv-head">
      <h2>{{ data.project.proj_short_name }}</h2>
      <RecalcNote :project="data.project" />
      <p v-if="recalcOn && !data.project.recalculated_by" class="recalc-note">
        <strong>These are the file's own values, not XERlock's recalculation.</strong>
        Recalculate is on elsewhere in the app, but this review is set against an earlier file's stored dates, so it keeps the file's. Its verdict and figures can differ from the Health check's, which ran on recalculated values.
      </p>
      <p class="rv-sub">{{ r.kind }}<template v-if="filename"> &middot; {{ filename }}</template> &middot; data date {{ r.dataDate ? formatDate(r.dataDate) : 'not set' }}</p>
      <div class="rv-figures">
        <div><b>{{ r.activities }}</b><span>activities</span></div>
        <div><b>{{ r.finish ? formatDate(r.finish) : '—' }}</b><span>forecast finish</span></div>
        <div><b>{{ r.longestPath }}</b><span>on the longest path</span></div>
        <div><b>{{ r.complete }}/{{ r.activities }}</b><span>complete</span></div>
      </div>
    </header>

    <section v-if="unmatched.length" class="rv-section rv-unmatched">
      <h3>Unmatched notes <em>{{ unmatched.length }}</em></h3>
      <p class="rv-hint">These notes are on activity codes that are not in this file. Close one, re-link it to another activity, or delete it.</p>
      <ul class="rv-notes">
        <li v-for="u in unmatched" :key="u.code">
          <span class="code">{{ u.legacyId !== undefined ? `id ${u.legacyId} (before 1.17)` : u.code }}</span>
          <span v-if="u.severity" class="rv-chip" :class="'sev-' + u.severity">{{ severityLabels[u.severity] }}</span>
          <span v-if="u.status === 'closed'" class="rv-chip sev-closed">Closed</span>
          <div class="rv-note">{{ u.note }}</div>
          <div class="rv-prov">{{ provenanceText(u) }}</div>
          <div class="rv-actions">
            <button class="btn-tiny-light" @click="$emit('unmatched-status', u.code, u.status === 'closed' ? 'open' : 'closed')">{{ u.status === 'closed' ? 'Reopen' : 'Close' }}</button>
            <button class="btn-tiny-light" :aria-expanded="relinking === u.code" @click="startRelink(u.code)">Re-link…</button>
            <button class="btn-tiny-light btn-remove" @click="deleteNote(u.code)">Delete</button>
          </div>
          <div v-if="relinking === u.code" class="rv-relink">
            <input v-model="relinkQuery" class="rv-relink-q" type="search" placeholder="Find the activity by code or name" aria-label="Find the activity to re-link this note to">
            <ul v-if="relinkMatches.length" class="rv-relink-list">
              <li v-for="a in relinkMatches" :key="a.task_id"><button class="btn-tiny-light" @click="relink(u.code, a.task_id)"><span class="code">{{ a.task_code }}</span> {{ a.task_name }}</button></li>
            </ul>
            <p v-if="relinkError" class="rv-relink-err" role="alert">{{ relinkError }}</p>
          </div>
        </li>
      </ul>
    </section>

    <section class="rv-section">
      <h3>Verdict</h3>
      <div class="rv-verdict">
        <div class="rv-score" :class="scoreClass">{{ r.score }}%</div>
        <div class="rv-verdict-body">
          <StackBar class="rv-score-bar" :segs="scoreSegs" :label="`Of 100 points, ${fmt(r.pointsLost)} were lost to failing checks and ${fmt(100 - r.pointsLost)} kept`" />
          <p class="rv-score-text">{{ r.checksPassing }} of {{ r.checksIncluded }} schedule-quality checks pass: 100 − {{ fmt(r.pointsLost) }} points lost, each check weighted as configured in the Health check.</p>
          <p v-if="!r.findings.length" class="rv-ok">Every included check passes.</p>
        </div>
      </div>
      <ol v-if="r.findings.length" class="rv-findings">
        <li v-for="f in r.findings.slice(0, 5)" :key="f.key">
          <span class="rv-f-name">{{ f.label }}</span>
          <span class="rv-f-measure">{{ f.measure }}</span>
          <span class="rv-f-pts">−{{ fmt(f.pointsLost) }} pts</span>
        </li>
      </ol>
      <p v-if="r.findings.length > 5" class="rv-more">and {{ r.findings.length - 5 }} more failing {{ r.findings.length - 5 === 1 ? 'check' : 'checks' }}.</p>
      <button class="rv-link no-export" @click="$emit('open', 'health')">Open the Health check for the offending activities &rarr;</button>
    </section>

    <section class="rv-section">
      <h3>Schedule risk</h3>
      <ul class="rv-risks">
        <li :class="{ bad: r.negativeFloat > 0 }"><b>{{ r.negativeFloat }}</b> {{ r.negativeFloat === 1 ? 'activity has' : 'activities have' }} negative float: already behind a date imposed on them.</li>
        <li><b>{{ r.nearCritical }}</b> incomplete {{ r.nearCritical === 1 ? 'activity is' : 'activities are' }} near-critical (total float of 10 working days or less).</li>
        <li v-if="r.cpli" :class="{ bad: r.cpli.value < 0.95 }">CPLI <b>{{ r.cpli.value.toFixed(2) }}</b>: a {{ r.cpli.pathDays }}-day path to the finish with {{ r.cpli.finishFloatDays }} days of float on it (below 0.95, the finish needs the path compressed).</li>
      </ul>
    </section>

    <section v-if="r.milestonesAhead.length" class="rv-section">
      <h3>Milestones ahead <em>{{ r.milestonesAchieved }} achieved</em></h3>
      <table class="rv-table">
        <thead><tr><th>Milestone</th><th class="num">Target</th><th class="num">Forecast</th><th class="num">Variance</th><th class="rv-mv">Move</th><th>Status</th></tr></thead>
        <tbody>
          <tr v-for="m in r.milestonesAhead.slice(0, 8)" :key="m.task_id">
            <td><span class="code">{{ m.task_code }}</span> {{ m.task_name }}</td>
            <td class="num">{{ m.target ? formatDate(m.target) : '—' }}</td>
            <td class="num">{{ m.forecast ? formatDate(m.forecast) : '—' }}</td>
            <td class="num" :class="{ bad: (m.varianceDays ?? 0) > 0 }">{{ m.varianceDays == null ? '—' : (m.varianceDays > 0 ? '+' : '') + m.varianceDays + 'd' }}</td>
            <td class="rv-mv"><DumbbellBar v-if="m.target && m.forecast" :from="ms(m.target)" :to="ms(m.forecast)" :min="msDomain.min" :max="msDomain.max" :late="(m.varianceDays ?? 0) > 0" :label="`Target ${formatDate(m.target)}, forecast ${formatDate(m.forecast)}`" /></td>
            <td><span class="rv-chip" :class="'st-' + m.status">{{ statusLabels[m.status] }}</span></td>
          </tr>
        </tbody>
      </table>
      <p v-if="r.milestonesAhead.length > 8" class="rv-more">and {{ r.milestonesAhead.length - 8 }} more.</p>
    </section>

    <section v-if="r.compare" class="rv-section">
      <h3>Against the earlier file <em>{{ compareFilename }}</em></h3>
      <p class="rv-compare">
        Finish {{ r.compare.earlierFinish ? formatDate(r.compare.earlierFinish) : '—' }} &rarr; {{ r.finish ? formatDate(r.finish) : '—' }}:
        <b :class="r.compare.verdict.cls">{{ r.compare.finishDeltaDays > 0 ? '+' : '' }}{{ r.compare.finishDeltaDays }}d {{ r.compare.finishDeltaDays > 0 ? 'later' : r.compare.finishDeltaDays < 0 ? 'earlier' : 'unchanged' }}</b>
        &middot; longest path kept {{ r.compare.longestPathKept }}
        <span v-for="c in r.compare.verdict.chips" :key="c" class="rv-chip">{{ c }}</span>
      </p>
    </section>

    <section v-if="r.notes.length" class="rv-section">
      <h3>Review notes <em>{{ openCount }} open<template v-if="r.notes.length > openCount"> · {{ r.notes.length - openCount }} closed</template></em></h3>
      <ul class="rv-notes">
        <li v-for="n in r.notes" :key="n.code" :class="{ 'is-closed': n.status === 'closed' }">
          <span class="code">{{ n.code }}</span> <b>{{ n.name }}</b>
          <span v-if="n.status === 'closed'" class="rv-chip sev-closed">Closed</span>
          <span v-if="n.severity" class="rv-chip" :class="'sev-' + n.severity">{{ severityLabels[n.severity] }}</span>
          <div class="rv-note">{{ n.note }}</div>
          <div class="rv-prov">{{ n.provenance }}</div>
        </li>
      </ul>
    </section>

    <footer class="rv-foot">Read from the file as exported, by XERlock (read-only) on {{ formatDate(new Date()) }}. Every figure is defined in the methodology; the checks' targets and weights are as configured in the Health check.</footer>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Schedule } from '../types/schedule'
import { SEVERITY_LABELS, provenanceText, type Annotations, type UnmatchedNote } from '../utils/annotations'
import type { Activity } from '../types/schedule'
import { loadHealthConfig } from '../utils/healthChecks'
import { MILESTONE_STATUS_LABELS } from '../utils/milestones'
import { buildReview, type Review } from '../utils/review'
import { formatDate } from '../utils/format'
import { downloadFile, standaloneHtml } from '../utils/exportHtml'
import RecalcNote from './RecalcNote.vue'
import StackBar, { type StackSegment } from './ui/StackBar.vue'
import DumbbellBar from './ui/DumbbellBar.vue'
import { segments } from '../utils/microcharts'

export default defineComponent({
  name: 'ReviewView',
  components: { RecalcNote, StackBar, DumbbellBar },
  props: {
    data: { type: Object as PropType<Schedule>, required: true },
    /** Recalculate mode is on in the app: this view says when it keeps the file's own values anyway. */
    recalcOn: { type: Boolean, default: false },
    annotations: { type: Object as PropType<Annotations>, default: () => ({}) },
    /** Notes on activity codes that are not in this file. */
    unmatched: { type: Array as PropType<UnmatchedNote[]>, default: () => [] },
    /** Moves an unmatched note onto an activity; returns an error message, or null when it moved. */
    relinkNote: { type: Function as PropType<(code: string, taskId: number) => string | null>, default: () => null },
    filename: { type: String, default: '' },
    compareData: { type: Object as PropType<Schedule | null>, default: null },
    compareFilename: { type: String, default: '' },
    /** Changes when the Health check's targets or weights do (its score), so the
     *  verdict is rebuilt with them. */
    refreshKey: { type: [Number, null] as PropType<number | null>, default: null },
  },
  emits: ['open', 'unmatched-status', 'unmatched-delete'],
  data() {
    return { relinking: null as string | null, relinkQuery: '', relinkError: '', statusLabels: MILESTONE_STATUS_LABELS, severityLabels: SEVERITY_LABELS as Record<string, string> }
  },
  computed: {
    /** The 100 points as one bar, beside the sentence that says the same: what each failing check cost, and what was kept. */
    scoreSegs(): StackSegment[] {
      const lost = this.r.findings.map(f => ({ key: f.key as string, value: f.pointsLost }))
      const parts = [...lost, { key: 'kept', value: Math.max(0, 100 - this.r.pointsLost) }]
      const names = new Map(this.r.findings.map(f => [f.key as string, f.label]))
      return segments(parts).map(s => s.key === 'kept'
        ? { key: s.key, share: s.share, cls: 'seg-ok', title: `${this.fmt(s.value)} points kept` }
        : { key: s.key, share: s.share, cls: 'seg-crit', title: `${names.get(s.key)}: ${this.fmt(s.value)} points lost` })
    },
    /** One axis for the milestones listed, so their dumbbells can be compared. */
    msDomain(): { min: number; max: number } {
      const xs = this.r.milestonesAhead.slice(0, 8).flatMap(m => [m.target, m.forecast]).filter((d): d is string => !!d).map(d => new Date(d).getTime()).filter(x => !isNaN(x))
      return xs.length ? { min: Math.min(...xs), max: Math.max(...xs) } : { min: 0, max: 0 }
    },
    r(): Review {
      void this.refreshKey
      return buildReview(this.data, loadHealthConfig(), this.annotations, this.compareData)
    },
    openCount(): number {
      return this.r.notes.filter(n => n.status === 'open').length
    },
    relinkMatches(): Activity[] {
      const q = this.relinkQuery.trim().toLowerCase()
      if (!q) return []
      return this.data.activities.filter(a => a.task_code.toLowerCase().includes(q) || a.task_name.toLowerCase().includes(q)).slice(0, 8)
    },
    scoreClass(): string {
      return this.r.score >= 80 ? 'good' : this.r.score >= 60 ? 'mid' : 'bad'
    },
  },
  methods: {
    ms(d: string): number { return new Date(d).getTime() },
    formatDate,
    provenanceText,
    startRelink(code: string) {
      this.relinking = this.relinking === code ? null : code
      this.relinkQuery = ''
      this.relinkError = ''
    },
    relink(code: string, taskId: number) {
      const error = this.relinkNote(code, taskId)
      if (error) this.relinkError = error
      else this.relinking = null
    },
    deleteNote(code: string) {
      if (confirm(`Delete the note on ${code}? It can't be recovered.`)) this.$emit('unmatched-delete', code)
    },
    fmt(p: number): string {
      return p >= 10 || Number.isInteger(p) ? String(Math.round(p)) : p.toFixed(1)
    },
    printPage() {
      window.print()
    },
    saveHtml() {
      const name = `${this.data.project.proj_short_name || 'schedule'}-review.html`.replace(/[^\w.-]+/g, '_')
      downloadFile(name, standaloneHtml(this.$refs.root as HTMLElement, `${this.data.project.proj_short_name} — schedule review`))
    },
  },
})
</script>

<style scoped>
.review { max-width: 980px; margin: 0 auto; font: var(--text-body); background: var(--panel); border: 1px solid var(--gray-300); border-radius: var(--radius-md); padding: var(--space-5) var(--space-6); color: var(--ink); }
.rv-actions { display: flex; align-items: center; gap: var(--space-2); flex-wrap: wrap; margin-bottom: var(--space-4); }
.rv-head h2 { margin: 0; font-size: 22px; }
.rv-sub { margin: 4px 0 var(--space-3); font: var(--text-small); color: var(--ink-3); }
.rv-figures { display: grid; grid-template-columns: repeat(4, 1fr); gap: var(--space-3); padding: var(--space-3) 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.rv-figures div { display: flex; flex-direction: column; }
.rv-figures b { font-family: var(--font-mono); font-size: 18px; }
.rv-figures span { font: var(--text-micro); text-transform: uppercase; letter-spacing: 0.04em; color: var(--ink-3); }
.rv-section { margin-top: var(--space-5); break-inside: avoid; }
.rv-section h3 { margin: 0 0 var(--space-2); font-size: 15px; }
.rv-section h3 em { font-style: normal; font-weight: 400; color: var(--ink-3); margin-left: 6px; font-size: 13px; }
.rv-verdict { display: flex; align-items: center; gap: var(--space-4); }
.rv-verdict-body { flex: 1; min-width: 0; }
.rv-score-bar { margin-bottom: var(--space-2); }
.rv-mv { width: 24%; min-width: 100px; }
@media (max-width: 640px) { .rv-mv { display: none; } }
.rv-score { font-family: var(--font-mono); font-size: 40px; font-weight: 800; }
.rv-score.good { color: var(--ok); } .rv-score.mid { color: var(--near); } .rv-score.bad { color: var(--crit); }
.rv-score-text { margin: 0; font: var(--text-small); color: var(--ink-2); max-width: 640px; }
.rv-ok { margin: 4px 0 0; color: var(--ok); font-weight: 600; }
.rv-findings { margin: var(--space-3) 0 0; padding-left: 20px; }
.rv-findings li { padding: 5px 0; border-bottom: 1px solid var(--line-soft); display: flex; gap: var(--space-3); align-items: baseline; flex-wrap: wrap; }
.rv-f-name { font-weight: 600; min-width: 220px; font-size: 14px; }
.rv-f-measure { color: var(--ink-2); font: var(--text-small); flex: 1; }
.rv-f-pts { font-family: var(--font-mono); font-size: 12px; font-weight: 700; color: var(--crit); }
.rv-more { margin: 6px 0 0; font: var(--text-small); color: var(--ink-3); }
.rv-link { margin-top: var(--space-2); border: none; background: none; padding: 0; color: var(--accent); font: var(--text-small); font-weight: 600; cursor: pointer; }
.rv-risks { margin: 0; padding-left: 20px; }
.rv-risks li { padding: 3px 0; font: var(--text-small); }
.rv-risks li.bad b, td.bad, .rv-compare .v-slip { color: var(--crit); }
.rv-compare .v-gain { color: var(--ok); }
.rv-table { width: 100%; border-collapse: collapse; font: var(--text-small); }
.rv-table th { text-align: left; font: var(--text-micro); text-transform: uppercase; color: var(--ink-3); border-bottom: 1px solid var(--gray-300); padding: 4px 6px; }
.rv-table td { padding: 5px 6px; border-bottom: 1px solid var(--line-soft); }
.rv-table .num { text-align: right; font-family: var(--font-mono); white-space: nowrap; }
.code { font-family: var(--font-mono); color: var(--accent); font-weight: 600; }
.rv-chip { display: inline-block; font: var(--text-micro); font-weight: 600; border: 1px solid var(--gray-300); border-radius: 10px; padding: 0 7px; margin-left: 6px; }
.st-at-risk, .sev-risk { color: var(--crit); border-color: var(--crit); }
.st-watch, .sev-query { color: var(--near); border-color: var(--near); }
.st-on-track, .sev-closed { color: var(--ok); border-color: var(--ok); }
.rv-notes { list-style: none; margin: 0; padding: 0; }
.rv-hint { margin: 0 0 6px; font: var(--text-small); color: var(--ink-3); }
.rv-prov { font: var(--text-micro); color: var(--gray-500); margin-top: 2px; }
.rv-notes li.is-closed { opacity: 0.7; }
.rv-actions { display: flex; gap: 6px; margin-top: 4px; }
.rv-relink { margin-top: 6px; }
.rv-relink-q { width: 100%; max-width: 360px; box-sizing: border-box; font: var(--text-small); padding: 4px 8px; border: 1px solid var(--gray-300); border-radius: var(--radius-sm); }
.rv-relink-list { list-style: none; margin: 4px 0 0; padding: 0; display: flex; flex-direction: column; gap: 2px; align-items: flex-start; }
.rv-relink-list li { border: 0; padding: 0; }
.rv-relink-err { margin: 4px 0 0; color: var(--crit); font: var(--text-small); }
.rv-notes li { padding: 6px 0; border-bottom: 1px solid var(--line-soft); font: var(--text-small); }
.rv-note { margin-top: 2px; font: var(--text-small); color: var(--ink-2); white-space: pre-wrap; }
.rv-foot { margin-top: var(--space-6); font: var(--text-micro); color: var(--ink-3); }
@media (max-width: 700px) {
  .review { padding: var(--space-4); }
  .rv-figures { grid-template-columns: 1fr 1fr; }
  .rv-f-name { min-width: 0; flex: 1; }
  .rv-f-measure { order: 3; flex-basis: 100%; }
  .rv-table th, .rv-table td { padding: 4px 3px; }
  .rv-table .num { white-space: normal; }
  .rv-chip { margin-left: 0; }
}
@media print {
  .no-export { display: none !important; }
  .review { border: none; padding: 0; max-width: none; }
}
</style>
