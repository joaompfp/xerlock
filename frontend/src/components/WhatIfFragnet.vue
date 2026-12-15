<template>
  <div class="fg">
    <div class="fg-block">
      <span class="fg-label">Proposed activities <em>(only in the copy; they take the project's default calendar and carry no constraint or progress)</em></span>
      <div v-for="(a, i) in draft.activities" :key="'a' + i" class="fg-line">
        <label>ID <input v-model="a.code" class="fg-code" placeholder="e.g. VO-1" aria-label="Proposed activity ID" /></label>
        <label>Name <input v-model="a.name" class="fg-name" placeholder="Optional" aria-label="Proposed activity name" /></label>
        <label>Duration (working days) <input v-model.number="a.days" type="number" min="0" step="0.5" class="fg-num" aria-label="Proposed activity duration in working days" /></label>
        <button class="fg-x" aria-label="Remove this activity" title="Remove this activity" :disabled="draft.activities.length === 1" @click="draft.activities.splice(i, 1)">&times;</button>
      </div>
      <button class="fg-add" @click="draft.activities.push({ code: '', name: '', days: null })">Add an activity</button>
    </div>

    <div class="fg-block">
      <span class="fg-label">Relationships <em>(tie the fragnet into the network: an ID of this fragnet or of the file at each end)</em></span>
      <div v-for="(l, i) in draft.links" :key="'l' + i" class="fg-line">
        <label>Predecessor <input :list="listId" v-model="l.pred" class="fg-code" placeholder="Activity ID" aria-label="Predecessor" /></label>
        <label>Successor <input :list="listId" v-model="l.succ" class="fg-code" placeholder="Activity ID" aria-label="Successor" /></label>
        <label>Type
          <select v-model="l.type" class="fg-select" aria-label="Relationship type">
            <option>PR_FS</option><option>PR_SS</option><option>PR_FF</option><option>PR_SF</option>
          </select>
        </label>
        <label>Lag (days) <input v-model.number="l.lag" type="number" step="0.5" class="fg-num" aria-label="Lag in days" /></label>
        <button class="fg-x" aria-label="Remove this relationship" title="Remove this relationship" @click="draft.links.splice(i, 1)">&times;</button>
      </div>
      <button class="fg-add" @click="draft.links.push({ pred: '', succ: '', type: 'PR_FS', lag: 0 })">Add a relationship</button>
    </div>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { FragnetDraft } from '../utils/fragnetDraft'

export default defineComponent({
  name: 'WhatIfFragnet',
  props: {
    /** The draft the form edits in place; the parent owns it, as it owns the other rows. */
    draft: { type: Object as PropType<FragnetDraft>, required: true },
    /** The datalist of the file's activities, so a tie-in is picked rather than typed from memory. */
    listId: { type: String, required: true },
  },
})
</script>

<style scoped>
.fg { display: flex; flex-direction: column; gap: var(--space-3); width: 100%; }
.fg-block { display: flex; flex-direction: column; gap: var(--space-2); align-items: flex-start; }
.fg-label { font: var(--text-micro); text-transform: uppercase; color: var(--ink-3); }
.fg-label em { text-transform: none; font-style: normal; color: var(--ink-3); }
.fg-line { display: flex; align-items: flex-end; gap: var(--space-3); flex-wrap: wrap; }
.fg-line label { display: flex; flex-direction: column; gap: 3px; font: var(--text-micro); color: var(--ink-3); }
.fg-code, .fg-name, .fg-num, .fg-select { border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 4px 8px; background: var(--panel); color: var(--ink); font: var(--text-small); }
.fg-code { width: 130px; font-family: var(--font-mono); }
.fg-name { width: 220px; }
.fg-num { width: 90px; font-family: var(--font-mono); }
.fg-x { border: none; background: none; color: var(--ink-3); font-size: 18px; line-height: 1; cursor: pointer; padding-bottom: 2px; }
.fg-x:hover:not(:disabled) { color: var(--crit); }
.fg-x:disabled { opacity: 0.3; cursor: default; }
.fg-add { border: 1px dashed var(--line); background: none; color: var(--ink-2); border-radius: var(--radius-sm); padding: 3px 10px; font: var(--text-micro); cursor: pointer; }
.fg-add:hover { background: var(--chip); }
</style>
