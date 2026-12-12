<template>
  <section v-if="notes.length" class="print-notes">
    <div class="print-notes-title">Review notes</div>
    <div v-for="n in notes" :key="n.num" class="print-note">
      <span class="g-note-num">{{ n.num }}</span>
      <span class="pn-code">{{ n.code }}</span>
      <span class="pn-name">{{ n.name }}</span>
      <span v-if="n.severity" class="pn-sev" :class="noteClass(n.severity, n.status)">{{ severityLabel(n.severity) }}</span>
      <div class="pn-text">{{ n.note }}</div>
    </div>
  </section>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import { SEVERITY_LABELS, noteClass, type NoteStatus, type Severity } from '../utils/annotations'

interface PrintNote { num: number; code: string; name: string; severity: Severity | null; status: NoteStatus; note: string }

/** On paper a note is a numbered marker on its bar, listed here in full: callouts do not survive the
 *  change of scale, and a numbered list reads like a markup. */
export default defineComponent({
  name: 'GanttPrintNotes',
  props: { notes: { type: Array as PropType<PrintNote[]>, required: true } },
  methods: {
    noteClass,
    severityLabel(s: Severity): string { return SEVERITY_LABELS[s] },
  },
})
</script>

<style scoped>
.print-notes { margin-top: 10px; break-inside: auto; }
.print-notes-title { font: 600 12px/18px var(--font-ui); color: var(--ink); border-bottom: 1px solid var(--line); margin-bottom: 4px; }
.print-note { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; padding: 3px 0; border-bottom: 1px solid var(--line-soft); break-inside: avoid; font: 11px/15px var(--font-ui); color: var(--ink-soft); }
.print-note .g-note-num { align-self: center; }
.pn-code { font-family: var(--font-mono); color: var(--ink-3); }
.pn-name { font-weight: 600; color: var(--ink); }
.pn-sev { font: 700 10px/1 var(--font-mono); text-transform: uppercase; letter-spacing: 0.04em; color: var(--gray-500); }
.pn-sev.sev-query { color: var(--active); }
.pn-sev.sev-risk { color: var(--near); }
.pn-sev.sev-logic { color: var(--crit); }
.pn-sev.sev-closed { color: var(--ok); }
.pn-text { flex-basis: 100%; padding-left: 22px; white-space: pre-wrap; color: var(--ink); }
</style>
