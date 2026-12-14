<template>
  <div class="doc-lib">
    <label>Library id <input v-model="id" class="doc-code" placeholder="shop-calendars" /></label>
    <label>Version <input v-model.number="version" type="number" min="1" class="doc-num" /></label>
    <button class="doc-btn" :disabled="busy" @click="publish">Publish this document's calendars (.json)</button>
    <button class="doc-btn" :disabled="busy" @click="($refs.lib as HTMLInputElement).click()">Adopt a library file…</button>
    <input ref="lib" type="file" accept=".json,application/json" hidden @change="adopt" />
    <p class="doc-hint">A library keeps calendars once, by identity. Adopting a newer version replaces a calendar's working pattern and never the calendar, so
      what uses it keeps using it; it never deletes a calendar or changes the default, and a version already held is refused.
      <span v-if="held">This document holds: {{ held }}.</span></p>
    <div v-if="problem" class="doc-error" role="alert">{{ problem }}</div>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'

export default defineComponent({
  name: 'DocumentLibrary',
  props: {
    busy: { type: Boolean, default: false },
    libraries: { type: Object as PropType<Record<string, number>>, default: () => ({}) },
  },
  emits: { publish: (_r: { library_id: string; version: number }) => true, adopt: (_library: unknown) => true },
  data() { return { id: '', version: 1, problem: null as string | null } },
  computed: {
    held(): string { return Object.entries(this.libraries).map(([k, v]) => `${k} version ${v}`).join(', ') },
  },
  methods: {
    publish() {
      if (!this.id.trim()) this.problem = 'A library needs an id.'
      else if (!Number.isInteger(this.version) || this.version < 1) this.problem = 'The version is a whole number, from 1.'
      else { this.problem = null; this.$emit('publish', { library_id: this.id.trim(), version: this.version }) }
    },
    async adopt(e: Event) {
      const input = e.target as HTMLInputElement
      const picked = input.files?.[0]
      input.value = ''
      if (!picked) return
      try { this.problem = null; this.$emit('adopt', JSON.parse(await picked.text())) } catch { this.problem = 'That file is not a library (it is not JSON).' }
    },
  },
})
</script>

<style scoped>
.doc-lib { display: flex; align-items: flex-end; gap: var(--space-3); flex-wrap: wrap; margin: var(--space-3) 0; padding: var(--space-3); border: 1px solid var(--line); border-radius: var(--radius-md); }
.doc-lib label { display: flex; flex-direction: column; gap: 3px; font: var(--text-micro); color: var(--ink-3); }
.doc-code, .doc-num { border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 4px 8px; background: var(--panel); color: var(--ink); font: var(--text-small); font-family: var(--font-mono); }
.doc-code { width: 160px; }
.doc-num { width: 70px; }
.doc-btn { border: 1px solid var(--line); background: var(--panel); color: var(--ink-2); border-radius: var(--radius-sm); padding: 6px 12px; font: var(--text-small); cursor: pointer; }
.doc-btn:hover { background: var(--chip); }
.doc-btn:disabled { opacity: 0.5; cursor: default; }
.doc-hint { flex-basis: 100%; font: var(--text-micro); color: var(--ink-3); margin: 0; }
.doc-error { flex-basis: 100%; padding: 8px 12px; border: 1px solid var(--crit); background: var(--crit-tint); border-radius: var(--radius-sm); font: var(--text-small); color: var(--crit); }
</style>
