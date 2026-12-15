<template>
  <div class="doc-csv">
    <label>MS Project XML (.xml) <input type="file" accept=".xml,application/xml,text/xml" @change="pick" /></label>
    <label>Data date <small>(only if the file has no status date)</small> <input v-model="dataDate" type="datetime-local" class="doc-when" /></label>
    <button class="doc-run" :disabled="busy || !xml" @click="submit">Open as a document</button>
    <p class="doc-hint">Reads calendars, the outline, durations, progress, constraints and links. Microsoft Project's own calculated dates are not read, and the document
      schedules under the rules the library models for Primavera P6, not Project's own: what it does not carry is listed once it is open.
      A .mpp is not read here: save it as XML (File, Save As) first.</p>
    <div v-if="problem" class="doc-error" role="alert">{{ problem }}</div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'
import { decodeXml } from '../utils/xmlText'

export interface MspdiRequest { xml: string; data_date?: string }

export default defineComponent({
  name: 'DocumentMspdiIn',
  props: { busy: { type: Boolean, default: false } },
  emits: { open: (_r: MspdiRequest) => true },
  data() { return { xml: '', dataDate: '', problem: null as string | null } },
  methods: {
    async pick(e: Event) {
      const f = (e.target as HTMLInputElement).files?.[0]
      this.problem = null
      try { this.xml = f ? decodeXml(await f.arrayBuffer()) : '' } catch (err) { this.xml = ''; this.problem = err instanceof Error ? err.message : String(err) }
    },
    submit() {
      const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(this.dataDate)
      this.$emit('open', { xml: this.xml, ...(m ? { data_date: `${m[1]} ${m[2]}` } : {}) })
    },
  },
})
</script>

<style scoped>
.doc-csv { display: flex; align-items: flex-end; gap: var(--space-3); flex-wrap: wrap; margin: var(--space-3) 0; padding: var(--space-3); border: 1px solid var(--line); border-radius: var(--radius-md); }
.doc-csv label { display: flex; flex-direction: column; gap: 3px; font: var(--text-micro); color: var(--ink-3); }
.doc-when { border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 4px 8px; background: var(--panel); color: var(--ink); font: var(--text-small); font-family: var(--font-mono); }
.doc-run { border: 1px solid var(--accent); background: var(--accent); color: var(--on-solid); border-radius: var(--radius-sm); padding: 6px 14px; font: var(--text-small); font-weight: 600; cursor: pointer; }
.doc-run:disabled { opacity: 0.5; cursor: default; }
.doc-error { flex-basis: 100%; padding: 8px 12px; border: 1px solid var(--crit); background: var(--crit-tint); border-radius: var(--radius-sm); font: var(--text-small); color: var(--crit); }
.doc-hint { flex-basis: 100%; font: var(--text-micro); color: var(--ink-3); margin: 0; }
</style>
