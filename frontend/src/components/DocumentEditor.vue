<template>
  <div>
    <div class="doc-edit">
      <select v-model="form" class="doc-select" aria-label="Change">
        <optgroup label="Logic and durations">
          <option v-for="k in LOGIC" :key="k" :value="k">{{ labels[k] }}</option>
        </optgroup>
        <optgroup label="Progress and constraints">
          <option v-for="k in PROGRESS" :key="k" :value="k">{{ labels[k] }}</option>
        </optgroup>
        <optgroup label="Structure and calendars">
          <option v-for="k in STRUCTURE" :key="k" :value="k">{{ labels[k] }}</option>
        </optgroup>
      </select>
      <datalist :id="listId"><option v-for="a in summary.activities" :key="a.id" :value="a.code">{{ a.name }}</option></datalist>
      <datalist :id="wbsId"><option v-for="w in summary.wbs" :key="w.id" :value="w.code">{{ w.name }}</option></datalist>

      <template v-if="form === 'link' || form === 'unlink'">
        <label>Predecessor <input v-model="f.pred" :list="listId" class="doc-code" placeholder="Activity ID" /></label>
        <label>Successor <input v-model="f.succ" :list="listId" class="doc-code" placeholder="Activity ID" /></label>
        <label v-if="form === 'link'">Type
          <select v-model="f.type" class="doc-select"><option v-for="[v, l] in linkTypes" :key="v" :value="v">{{ l }}</option></select></label>
        <label v-if="form === 'link'">Lag (h) <input v-model.number="f.lag" type="number" class="doc-num" /></label>
      </template>
      <template v-else-if="form === 'data_date'">
        <label>New data date <input v-model="f.when" type="datetime-local" class="doc-when" /></label>
        <span class="doc-now">now {{ summary.data_date || 'not set' }}</span>
      </template>
      <template v-else-if="form === 'holiday' || form === 'remove_holiday'">
        <label>Date <input v-model="f.when" type="date" class="doc-when" /></label>
        <label v-if="summary.calendars.length > 1">Calendar
          <select v-model="f.calendar" class="doc-select">
            <option v-for="c in summary.calendars" :key="c.id" :value="c.id">{{ c.name }}{{ c.default ? ' (default)' : '' }}</option>
          </select></label>
      </template>
      <template v-else-if="form === 'add_wbs'">
        <label>Code <input v-model="f.code" class="doc-code" placeholder="New code" /></label>
        <label>Name <input v-model="f.name" class="doc-name" /></label>
        <label>Under <input v-model="f.wbs" :list="wbsId" class="doc-code" placeholder="(top level)" /></label>
      </template>
      <template v-else>
        <label>Activity ID <input v-model="f.code" :list="form === 'add_activity' ? undefined : listId" class="doc-code" :placeholder="form === 'add_activity' ? 'New code' : 'Activity ID'" /></label>
        <label v-if="form === 'add_activity' || form === 'rename'">Name <input v-model="f.name" class="doc-name" /></label>
        <label v-if="form === 'add_activity' || form === 'duration'">Hours <input v-model.number="f.hrs" type="number" min="0" class="doc-num" /></label>
        <label v-if="form === 'move'">WBS element <input v-model="f.wbs" :list="wbsId" class="doc-code" placeholder="WBS code" /></label>
        <label v-if="form === 'percent'">Percent <input v-model.number="f.pct" type="number" min="1" max="99" class="doc-num" /></label>
        <label v-if="form === 'constraint'">Constraint
          <select v-model="f.ctype" class="doc-select"><option v-for="[v, l] in constraintTypes" :key="v" :value="v">{{ l }}</option></select></label>
        <label v-if="form === 'actual_start' || form === 'actual_finish' || (form === 'constraint' && f.ctype !== 'CS_ALAP')">
          {{ form === 'actual_finish' ? 'Finished' : form === 'constraint' ? 'Date' : 'Started' }}
          <input v-model="f.when" type="datetime-local" class="doc-when" /></label>
        <label v-if="form === 'actual_finish'">Started (if not recorded) <input v-model="f.start" type="datetime-local" class="doc-when" /></label>
      </template>
      <button class="doc-run" :disabled="busy" @click="submit">Apply</button>
    </div>
    <div v-if="problem" class="doc-error" role="alert">{{ problem }}</div>
  </div>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import {
  CONSTRAINT_TYPES, EMPTY_FIELDS, FORM_LABELS, LINK_TYPES, buildOperations,
  type DocFields, type DocForm, type DocOperation, type DocSummary,
} from '../utils/nativeDocument'

let seq = 0

export default defineComponent({
  name: 'DocumentEditor',
  props: {
    summary: { type: Object as PropType<DocSummary>, required: true },
    busy: { type: Boolean, default: false },
  },
  emits: { apply: (_operations: DocOperation[]) => true },
  data() {
    return {
      listId: `doc-activities-${++seq}`, wbsId: `doc-wbs-${seq}`,
      form: 'add_activity' as DocForm,
      f: { ...EMPTY_FIELDS } as DocFields,
      problem: null as string | null,
      labels: FORM_LABELS, linkTypes: LINK_TYPES, constraintTypes: CONSTRAINT_TYPES,
      LOGIC: ['add_activity', 'rename', 'duration', 'delete_activity', 'link', 'unlink'] as DocForm[],
      PROGRESS: ['data_date', 'actual_start', 'actual_finish', 'percent', 'constraint'] as DocForm[],
      STRUCTURE: ['add_wbs', 'move', 'holiday', 'remove_holiday'] as DocForm[],
    }
  },
  methods: {
    submit() {
      const built = buildOperations(this.form, this.f, this.summary)
      this.problem = built.ok ? null : built.problem
      if (built.ok) this.$emit('apply', built.operations)
    },
  },
})
</script>

<style scoped>
.doc-edit { display: flex; align-items: flex-end; gap: var(--space-3); flex-wrap: wrap; margin: var(--space-3) 0; padding: var(--space-3); border: 1px solid var(--line); border-radius: var(--radius-md); }
.doc-edit label { display: flex; flex-direction: column; gap: 3px; font: var(--text-micro); color: var(--ink-3); }
.doc-select, .doc-code, .doc-num, .doc-name, .doc-when { border: 1px solid var(--line); border-radius: var(--radius-sm); padding: 4px 8px; background: var(--panel); color: var(--ink); font: var(--text-small); }
.doc-code { width: 130px; font-family: var(--font-mono); }
.doc-num { width: 90px; font-family: var(--font-mono); }
.doc-name { width: 220px; }
.doc-when { font-family: var(--font-mono); }
.doc-now { font: var(--text-micro); color: var(--ink-3); padding-bottom: 6px; }
.doc-run { border: 1px solid var(--accent); background: var(--accent); color: var(--on-solid); border-radius: var(--radius-sm); padding: 6px 14px; font: var(--text-small); font-weight: 600; cursor: pointer; }
.doc-run:disabled { opacity: 0.5; cursor: default; }
.doc-error { margin: var(--space-3) 0; padding: 8px 12px; border: 1px solid var(--crit); background: var(--crit-tint); border-radius: var(--radius-sm); font: var(--text-small); color: var(--crit); }
</style>
