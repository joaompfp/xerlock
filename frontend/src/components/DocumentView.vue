<template>
  <div class="doc-wrap">
    <div class="view-bar">
      <div class="strip-title">
        <span class="strip-sub"><InfoTip>
          The programme as a document: every activity and relationship has an identity of its own, whatever the file called
          it. You edit it with logged operations; nothing is rewritten in the file you loaded, and nothing leaves this
          computer.
        </InfoTip></span>
      </div>
      <div class="doc-actions">
        <button v-if="!state && file" class="doc-run" :disabled="busy" @click="openFile">Open this file as a document</button>
        <button class="doc-btn" :disabled="busy" @click="($refs.picker as HTMLInputElement).click()">Open a saved document…</button>
        <button class="doc-btn" :disabled="busy" :aria-pressed="panel === 'csv'" @click="toggle('csv')">Open CSV…</button>
        <button class="doc-btn" :disabled="busy" :aria-pressed="panel === 'mspdi'" @click="toggle('mspdi')">Open MS Project XML…</button>
        <button v-if="state" class="doc-btn" :disabled="busy" :aria-pressed="panel === 'changes'" @click="toggleChanges">Changes since opened</button>
        <button v-if="state" class="doc-btn" :disabled="busy" :aria-pressed="panel === 'library'" @click="toggle('library')">Calendar library…</button>
        <button v-if="state" class="doc-btn" :disabled="busy" @click="save">Save the document (.json)</button>
        <button v-if="state" class="doc-btn" :disabled="busy" @click="writeCsv">Write CSV</button>
        <button v-if="state" class="doc-btn" :disabled="busy" @click="writeMspdi">Write MS Project XML</button>
        <button v-if="state" class="doc-run" :disabled="busy" @click="writeXer">Write a .xer</button>
        <input ref="picker" type="file" accept=".json,application/json" hidden @change="openSaved" />
      </div>
    </div>

    <div v-if="busy" class="doc-running"><span class="spinner"></span>{{ stage || 'Working…' }}</div>
    <div v-if="error" class="doc-error" role="alert">{{ error }}</div>

    <DocumentCsv v-if="panel === 'csv'" :busy="busy" @open="openCsv" />
    <DocumentMspdiIn v-if="panel === 'mspdi'" :busy="busy" @open="openMspdi" />
    <DocumentLibrary v-if="state && panel === 'library'" :busy="busy" :libraries="state.summary.libraries" @publish="publishLibrary" @adopt="adoptLibrary" />
    <DocumentChanges v-if="state && panel === 'changes' && changes" :diff="changes" />

    <div v-if="!state" class="doc-empty">
      <p v-if="file">Open the file you loaded as a document to edit it here, or open a document you saved earlier.</p>
      <p v-else>The file this schedule came from is not in this page (it was reopened from this browser's cache). Load the .xer again to open it as a document, or open a document you saved.
        <button class="doc-btn" @click="$emit('need-file')">Load the file</button></p>
      <p class="doc-hint">A saved document keeps what the file held in its six tables (calendars, project, WBS, activities, relationships, schedule options) and says what it does not hold.</p>
    </div>

    <div v-else class="doc-body">
      <div class="doc-headline">
        <b class="doc-h-name">{{ state.summary.project.name }}</b>
        <span class="doc-h-k">{{ state.summary.activities.length }}</span><span class="doc-h-sub">activities</span>
        <span class="doc-h-k">{{ state.summary.relationships.length }}</span><span class="doc-h-sub">relationships</span>
        <span class="doc-h-k">{{ state.summary.log.length }}</span><span class="doc-h-sub">operations applied</span>
        <span v-if="state.summary.calc.ok" class="doc-h-sub">Calculated finish <b>{{ state.summary.calc.finish }}</b> (XERlock's engine)</span>
        <span v-else class="doc-h-sub doc-warn">No dates: {{ state.summary.calc.reason }}</span>
      </div>
      <p class="doc-basis">{{ state.summary.calc.basis }} Dates marked <i>calc</i> are XERlock's, not the file's.</p>
      <div v-if="openNotes" class="doc-loss">
        <b>Opened from MS Project XML.</b> What this document is not:
        <ul><li v-for="n in openNotes" :key="n">{{ n }}</li></ul>
      </div>
      <p v-if="droppedText" class="doc-dropped"><b>Not in this document:</b> {{ droppedText }}.</p>

      <DocumentEditor :summary="state.summary" :busy="busy" @apply="apply" />

      <div class="doc-cols">
        <section>
          <h3 class="doc-h">Activities <input v-model="query" class="doc-filter" placeholder="Filter by code or name" aria-label="Filter activities" /></h3>
          <table class="doc-table">
            <thead><tr><th>ID</th><th>Name</th><th class="r">Hours</th><th>Start <i>calc</i></th><th>Finish <i>calc</i></th><th>Progress and constraint</th></tr></thead>
            <tbody>
              <tr v-for="a in shown" :key="a.id" :class="{ 'doc-new': a.created_here }">
                <td class="mono">{{ a.code }}</td><td>{{ a.name }}</td><td class="r mono">{{ a.hrs }}</td>
                <td class="mono">{{ a.es || '—' }}</td><td class="mono">{{ a.ef || '—' }}</td>
                <td class="mono doc-prog">{{ progress(a) }}</td>
              </tr>
            </tbody>
          </table>
          <p v-if="matching > shown.length" class="doc-hint">Showing {{ shown.length }} of {{ matching }}; filter to narrow.</p>
        </section>
        <section>
          <h3 class="doc-h">Log</h3>
          <p v-if="!state.summary.log.length" class="doc-hint">No operations yet. Each change you apply is recorded here, with the value it replaced.</p>
          <ol class="doc-log"><li v-for="(op, i) in state.summary.log" :key="i">{{ describe(op) }}</li></ol>
        </section>
      </div>

      <div v-if="xerNotes" class="doc-loss">
        <b>The file was written.</b> What it does not carry:
        <ul><li v-for="n in xerNotes" :key="n">{{ n }}</li></ul>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import InfoTip from './ui/InfoTip.vue'
import DocumentEditor from './DocumentEditor.vue'
import DocumentChanges from './DocumentChanges.vue'
import DocumentCsv, { type CsvRequest } from './DocumentCsv.vue'
import DocumentMspdiIn, { type MspdiRequest } from './DocumentMspdiIn.vue'
import DocumentLibrary from './DocumentLibrary.vue'
import { downloadBytes } from '../utils/workingCopy'
import {
  describeOperation,
  type DocActivity, type DocCsv, type DocDiff, type DocLoss, type DocMspdi, type DocOperation, type DocState, type DocXer,
} from '../utils/nativeDocument'

const SHOWN = 300

export default defineComponent({
  name: 'DocumentView',
  components: { InfoTip, DocumentEditor, DocumentChanges, DocumentCsv, DocumentMspdiIn, DocumentLibrary },
  props: {
    /** The File the schedule was parsed from; null when it came back from the browser's cache. */
    file: { type: Object as PropType<File | null>, default: null },
    /** The project of the file that is on screen: a multi-project file opens the one shown, not the default. */
    projectId: { type: Number as PropType<number | null>, default: null },
  },
  emits: ['need-file'],
  data() {
    return {
      state: null as DocState | null,
      /** The document as it was opened, so "changes since opened" has a state of the same lineage to compare with. */
      base: '',
      panel: null as 'csv' | 'mspdi' | 'changes' | 'library' | null,
      changes: null as DocDiff | null,
      busy: false, stage: '', error: null as string | null,
      query: '',
      xerNotes: null as string[] | null,
      /** What a document opened from another format is not (its Loss), shown beside it. */
      openNotes: null as string[] | null,
    }
  },
  computed: {
    droppedText(): string {
      const d = this.state?.summary.dropped ?? {}
      return Object.entries(d).map(([t, n]) => `${t} (${n} rows)`).join(', ')
    },
    filtered() {
      const q = this.query.trim().toLowerCase()
      const all = this.state?.summary.activities ?? []
      return q ? all.filter(a => a.code.toLowerCase().includes(q) || a.name.toLowerCase().includes(q)) : all
    },
    matching(): number { return this.filtered.length },
    shown() { return this.filtered.slice(0, SHOWN) },
  },
  methods: {
    async call<T>(request: Parameters<typeof import('../utils/localParser')['runDocumentLocally']>[0], file?: File): Promise<T | null> {
      this.busy = true
      this.error = null
      try {
        const { runDocumentLocally } = await import('../utils/localParser')
        return await runDocumentLocally<T>(request, file, s => { this.stage = s })
      } catch (e) {
        this.error = e instanceof Error ? e.message : String(e)
        return null
      } finally {
        this.busy = false
        this.stage = ''
      }
    },
    async openFile() {
      if (!this.file) return
      const out = await this.call<DocState>({ op: 'open', project: this.projectId ?? undefined }, this.file)
      if (out) this.adopt0(out)
    },
    async openSaved(e: Event) {
      const input = e.target as HTMLInputElement
      const picked = input.files?.[0]
      input.value = ''
      if (!picked) return
      const out = await this.call<DocState>({ op: 'view', document: await picked.text() })
      if (out) this.adopt0(out)
    },
    /** A document just opened is the base every later change is compared with. */
    adopt0(out: DocState) { this.state = out; this.base = out.document; this.changes = null; this.xerNotes = null; this.openNotes = null; if (this.panel === 'csv' || this.panel === 'mspdi') this.panel = null },
    async apply(operations: DocOperation[]) {
      if (!this.state) return
      const out = await this.call<DocState>({ op: 'apply', document: this.state.document, operations })
      if (out) { this.state = out; this.xerNotes = null; if (this.panel === 'changes') await this.refreshChanges() }
    },
    toggle(p: 'csv' | 'mspdi' | 'changes' | 'library') { this.panel = this.panel === p ? null : p },
    async toggleChanges() {
      if (this.panel === 'changes') this.panel = null
      else await this.refreshChanges()
    },
    async refreshChanges() {
      if (!this.state) return
      const out = await this.call<DocDiff>({ op: 'diff', base: this.base, document: this.state.document })
      if (out) { this.changes = out; this.panel = 'changes' }
    },
    async openCsv(r: CsvRequest) {
      const out = await this.call<DocState>({ op: 'csv_open', ...r, name: 'CSV import' })
      if (out) this.adopt0(out)
    },
    async openMspdi(r: MspdiRequest) {
      const out = await this.call<DocState & { loss: DocLoss }>({ op: 'mspdi_open', ...r })
      if (!out) return
      this.adopt0(out)
      const dropped = Object.entries(out.loss.dropped_tables).map(([t, n]) => `${t}: ${n} rows of the source are not in this document`)
      this.openNotes = [...dropped, ...out.loss.notes]
    },
    async writeCsv() {
      if (!this.state) return
      const out = await this.call<DocCsv>({ op: 'csv', document: this.state.document })
      if (!out) return
      const name = (this.state.summary.project.name || 'programme').replace(/[^\w.-]+/g, '_')
      downloadBytes(new TextEncoder().encode(out.activities), `${name}.activities.csv`, 'text/csv')
      downloadBytes(new TextEncoder().encode(out.relationships), `${name}.relationships.csv`, 'text/csv')
      const dropped = Object.entries(out.loss.dropped_tables).map(([t, n]) => `${t}: ${n} rows of the source are not in the files`)
      this.xerNotes = [...dropped, ...out.loss.notes]
    },
    async writeMspdi() {
      if (!this.state) return
      const out = await this.call<DocMspdi>({ op: 'mspdi', document: this.state.document })
      if (!out) return
      const name = (this.state.summary.project.name || 'programme').replace(/[^\w.-]+/g, '_')
      downloadBytes(new TextEncoder().encode(out.mspdi), `${name}.from-document.xml`, 'application/xml')
      const dropped = Object.entries(out.loss.dropped_tables).map(([t, n]) => `${t}: ${n} rows of the source are not in the file`)
      this.xerNotes = [...dropped, ...out.loss.notes]
    },
    async publishLibrary(r: { library_id: string; version: number }) {
      if (!this.state) return
      const out = await this.call<{ library: { id: string } }>({ op: 'library', document: this.state.document, ...r })
      if (out) downloadBytes(new TextEncoder().encode(JSON.stringify(out.library, null, 1)), `${r.library_id}.v${r.version}.library.json`, 'application/json')
    },
    async adoptLibrary(library: unknown) {
      await this.apply([{ op: 'adopt_library', library }])
    },
    progress(a: DocActivity): string {
      return [a.actual_finish ? `finished ${a.actual_finish}` : a.actual_start ? `started ${a.actual_start}` : '', a.constraint].filter(Boolean).join(' · ') || '—'
    },
    save() {
      if (!this.state) return
      const name = (this.state.summary.project.name || 'programme').replace(/[^\w.-]+/g, '_')
      downloadBytes(new TextEncoder().encode(this.state.document), `${name}.xerlock-document.json`, 'application/json')
    },
    async writeXer() {
      if (!this.state) return
      const out = await this.call<DocXer>({ op: 'xer', document: this.state.document })
      if (!out) return
      const name = (this.state.summary.project.name || 'programme').replace(/[^\w.-]+/g, '_')
      downloadBytes(new TextEncoder().encode(out.xer), `${name}.from-document.xer`, 'application/octet-stream')
      const dropped = Object.entries(out.loss.dropped_tables).map(([t, n]) => `${t}: ${n} rows of the source are not in the file`)
      this.xerNotes = [...dropped, ...out.loss.notes]
      if (!this.xerNotes.length) this.xerNotes = ['nothing the source file held in those tables']
    },
    describe(op: DocOperation): string { return this.state ? describeOperation(op, this.state.summary) : '' },
  },
})
</script>

<style scoped>
.doc-wrap { background: var(--white); border: 1px solid var(--gray-300); border-radius: var(--radius-md); overflow: hidden; }
.doc-actions { display: flex; gap: var(--space-2); margin-left: auto; align-items: center; }
.doc-btn { border: 1px solid var(--line); background: var(--panel); color: var(--ink-2); border-radius: var(--radius-sm); padding: 6px 12px; font: var(--text-small); cursor: pointer; }
.doc-btn:hover { background: var(--chip); }
.doc-run { border: 1px solid var(--accent); background: var(--accent); color: var(--on-solid); border-radius: var(--radius-sm); padding: 6px 14px; font: var(--text-small); font-weight: 600; cursor: pointer; }
.doc-run:disabled, .doc-btn:disabled { opacity: 0.5; cursor: default; }
.doc-body, .doc-empty { padding: var(--space-4); }
.doc-empty p { font: var(--text-small); color: var(--ink-2); }
.doc-hint { font: var(--text-micro); color: var(--ink-3); }
.doc-headline { display: flex; align-items: baseline; gap: var(--space-3); flex-wrap: wrap; padding: var(--space-3) var(--space-4); border: 1px solid var(--line); border-radius: var(--radius-md); background: var(--panel-2); }
.doc-h-name { color: var(--ink); margin-right: var(--space-3); }
.doc-h-k { font-family: var(--font-mono); font-size: 14px; font-weight: 700; color: var(--ink); }
.doc-h-sub { font: var(--text-micro); color: var(--ink-3); margin-right: var(--space-3); }
.doc-warn { color: var(--crit); }
.doc-basis, .doc-dropped { font: var(--text-micro); color: var(--ink-3); margin: var(--space-2) 0; }
.doc-filter { border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 4px 8px; background: var(--panel); color: var(--ink); font: var(--text-small); margin-left: var(--space-3); font-weight: 400; width: 200px; }
.doc-cols { display: grid; grid-template-columns: minmax(0, 3fr) minmax(220px, 1fr); gap: var(--space-4); }
.doc-h { font: var(--text-small); font-weight: 600; color: var(--ink); margin: var(--space-2) 0; }
.doc-table { width: 100%; border-collapse: collapse; font: var(--text-small); }
.doc-table th { text-align: left; font: var(--text-micro); text-transform: uppercase; color: var(--ink-3); border-bottom: 1px solid var(--line); padding: 4px 6px; }
.doc-table td { padding: 4px 6px; border-bottom: 1px solid var(--line-soft, var(--gray-150)); }
.doc-table .r { text-align: right; }
.doc-table .mono, .mono { font-family: var(--font-mono); }
.doc-prog { color: var(--ink-3); font-size: 12px; }
.doc-new td { background: var(--accent-soft); }
.doc-log { margin: 0; padding-left: 20px; font: var(--text-small); color: var(--ink-2); }
.doc-loss { margin-top: var(--space-4); padding: var(--space-3) var(--space-4); border: 1px solid var(--near); background: var(--near-tint); border-radius: var(--radius-sm); font: var(--text-small); color: var(--ink); }
.doc-running { display: flex; align-items: center; gap: var(--space-2); font: var(--text-small); color: var(--ink-2); padding: var(--space-3) var(--space-4); }
.spinner { width: 14px; height: 14px; border: 2px solid var(--line); border-top-color: var(--accent); border-radius: 50%; animation: spin 0.8s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }
.doc-error { margin: var(--space-3) var(--space-4); padding: 8px 12px; border: 1px solid var(--crit); background: var(--crit-tint); border-radius: var(--radius-sm); font: var(--text-small); color: var(--crit); }
</style>
