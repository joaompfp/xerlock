<template>
  <div class="doc-csv">
    <label>Activities (.csv) <input type="file" accept=".csv,text/csv" @change="pick($event, 'activities')" /></label>
    <label>Relationships (.csv) <input type="file" accept=".csv,text/csv" @change="pick($event, 'relationships')" /></label>
    <label>Data date <input v-model="dataDate" type="datetime-local" class="doc-when" /></label>
    <label>Hours per day <input v-model.number="hours" type="number" min="1" max="12" class="doc-num" /></label>
    <button class="doc-run" :disabled="busy" @click="submit">Open as a document</button>
    <p class="doc-hint">Two tables carry no calendar, data date or settings: the document gets a Monday to Friday calendar of the hours you give, and the data date you set.
      Activities: <code>id, duration_days</code> and optionally <code>code, name, status, start, finish</code>. Relationships: <code>pred, succ</code> and optionally <code>type, lag_days</code>.</p>
    <div v-if="problem" class="doc-error" role="alert">{{ problem }}</div>
  </div>
</template>

<script lang="ts">
import { defineComponent } from 'vue'

export interface CsvRequest { activities: string; relationships: string; data_date: string; hours_per_day: number }

export default defineComponent({
  name: 'DocumentCsv',
  props: { busy: { type: Boolean, default: false } },
  emits: { open: (_r: CsvRequest) => true },
  data() {
    return { text: { activities: '', relationships: '' } as Record<string, string>, dataDate: '', hours: 8, problem: null as string | null }
  },
  methods: {
    async pick(e: Event, which: 'activities' | 'relationships') {
      const input = e.target as HTMLInputElement
      this.text[which] = (await input.files?.[0]?.text()) ?? ''
    },
    submit() {
      const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(this.dataDate)
      if (!this.text.activities) this.problem = 'Choose the activities file.'
      else if (!m) this.problem = 'Set the data date: a CSV does not carry one.'
      else if (typeof this.hours !== 'number' || !(this.hours > 0 && this.hours <= 12)) this.problem = 'Hours per day is a number between 1 and 12.'
      else {
        this.problem = null
        this.$emit('open', { activities: this.text.activities, relationships: this.text.relationships || 'pred,succ\n',
          data_date: `${m[1]} ${m[2]}`, hours_per_day: this.hours })
      }
    },
  },
})
</script>

<style scoped>
.doc-csv { display: flex; align-items: flex-end; gap: var(--space-3); flex-wrap: wrap; margin: var(--space-3) 0; padding: var(--space-3); border: 1px solid var(--line); border-radius: var(--radius-md); }
.doc-csv label { display: flex; flex-direction: column; gap: 3px; font: var(--text-micro); color: var(--ink-3); }
.doc-when, .doc-num { border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 4px 8px; background: var(--panel); color: var(--ink); font: var(--text-small); font-family: var(--font-mono); }
.doc-num { width: 70px; }
.doc-run { border: 1px solid var(--accent); background: var(--accent); color: var(--on-solid); border-radius: var(--radius-sm); padding: 6px 14px; font: var(--text-small); font-weight: 600; cursor: pointer; }
.doc-run:disabled { opacity: 0.5; cursor: default; }
.doc-hint { flex-basis: 100%; font: var(--text-micro); color: var(--ink-3); margin: 0; }
.doc-error { flex-basis: 100%; padding: 8px 12px; border: 1px solid var(--crit); background: var(--crit-tint); border-radius: var(--radius-sm); font: var(--text-small); color: var(--crit); }
</style>
