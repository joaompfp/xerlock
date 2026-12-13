<template>
    <div class="sb-actions">
      <button v-if="annotationCount > 0" class="sb-load" :disabled="exporting" @click="$emit('export', 'review-notes')" title="Download the annotated Review Report (.xlsx)">
        {{ label('Review notes (' + annotationCount + ')') }}
      </button>
      <div class="tb-export">
        <button class="sb-load" :disabled="exporting" @click="$emit('update:open', !open)" :aria-expanded="open ? 'true' : 'false'">{{ label('Export') }} &#9662;</button>
        <div v-if="open" class="popover popover-menu popover-above popover-stretch">
          <p v-if="recalcExport === 'recalculated'" class="export-recalc">Recalculate is on: these files carry XERlock's dates, float and critical flags, and say so. The workbook has a Provenance sheet and a "Dates from" column; the report and the JSON open with the statement.</p>
          <p v-else-if="recalcExport === 'file'" class="export-recalc">Recalculate is on, but an earlier file is loaded, so these files keep the file's own stored dates and float, as the Review does.</p>
          <button @click="choose('workbook')">Schedule workbook (.xlsx)</button>
          <button :disabled="annotationCount === 0" :title="annotationCount === 0 ? 'Needs at least one review note: add one from an activity\'s panel' : 'The annotated review report'" @click="choose('review-report')">Review report (.xlsx){{ annotationCount === 0 ? ' — needs a review note' : '' }}</button>
          <button @click="choose('assessment')" title="Deterministic Word report: assessment, checks, programme, notes, method">Assessment report (.docx)</button>
          <button @click="choose('json')" title="The same assessment as a versioned JSON document, for integrations">Review document (.json)</button>
        </div>
      </div>
    </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'

export type ExportKind = 'review-notes' | 'workbook' | 'review-report' | 'assessment' | 'json'

/** The sidebar's export controls. It says which export was asked for; the parent does the
 *  work, so one place decides what each format contains. The open state is the parent's
 *  (v-model:open), because the shell closes the menu on a click elsewhere and on Escape. */
export default defineComponent({
  name: 'ExportMenu',
  props: {
    open: { type: Boolean, default: false },
    annotationCount: { type: Number, default: 0 },
    exporting: { type: Boolean, default: false },
    /** What the exported files hold while Recalculate mode is on: the recalculation (with its provenance statement), or the file's own values (an earlier file is loaded); '' when the mode is off. */
    recalcExport: { type: String as PropType<'' | 'recalculated' | 'file'>, default: '' },
    exportState: { type: String as PropType<'idle' | 'working' | 'done'>, default: 'idle' },
  },
  emits: { 'update:open': (_open: boolean) => true, export: (_kind: ExportKind) => true },
  methods: {
    /** A button's text: its own while idle, the state of the running export otherwise. */
    label(idle: string): string {
      if (this.exportState === 'working') return 'Generating…'
      if (this.exportState === 'done') return 'Saved ✓'
      return idle
    },
    choose(kind: ExportKind) {
      this.$emit('update:open', false)
      this.$emit('export', kind)
    },
  },
})
</script>

<style>
.export-recalc { margin: 0; padding: 6px 10px; max-width: 260px; border-left: 3px solid var(--accent); background: var(--accent-soft); font: var(--text-small); color: var(--ink-soft); white-space: normal; }
</style>
