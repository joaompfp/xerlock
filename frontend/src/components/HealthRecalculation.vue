<template>
  <CollapsibleSection :open="open" @toggle="$emit('toggle')">
    <template #title>Recalculation <em v-if="recalculation.supported" :class="{ pass: differences.length === 0 }">({{ recalculation.differing }})</em><em v-else>(—)</em></template>
    <template #hint>The schedule rescheduled in memory from its own logic, durations, calendars, constraints, progress and options, against the dates and float {{ toolName }} stored — a difference means an edit without a reschedule, or a feature the engine does not model</template>
    <p v-if="!recalculation.supported" class="section-note">Not recalculated: {{ recalculation.reason }}. The Critical Path Test is withheld.</p>
    <template v-else>
      <p v-if="isProjectFile" class="section-note">
        {{ recalculation.compared }} tasks compared on Start and Finish, late dates, total and free slack{{ recalculation.excluded.wbs_summary ? ' (' + recalculation.excluded.wbs_summary + ' summary task' + (recalculation.excluded.wbs_summary === 1 ? ' rolls' : 's roll') + ' up and ' + (recalculation.excluded.wbs_summary === 1 ? 'is' : 'are') + ' not compared)' : '' }}.
        Engine settings from the file: scheduled from the {{ recalculation.options.schedule_from || 'start' }} date, lag on the successor's calendar, constraint dates honoured over links{{ recalculation.options.critical_slack_limit_days ? ', critical at slack ≤ ' + recalculation.options.critical_slack_limit_days + ' days' : '' }}.
      </p>
      <p v-else class="section-note">
        {{ recalculation.compared }} activities compared on early and late dates, total and free float
        ({{ recalculation.excluded.complete }} completed{{ recalculation.excluded.wbs_summary ? ', ' + recalculation.excluded.wbs_summary + ' WBS summaries' : '' }} excluded: {{ toolName }} computes no remaining dates or float for them).
        Engine settings from the file: {{ progressMode }}, {{ floatType }}, lag on the {{ lagCalendar }} calendar.
      </p>
      <p v-for="w in recalculation.warnings || []" :key="w" class="section-note">Note: {{ w }}.</p>
      <p v-for="a in recalculation.log?.applied || []" :key="a.rule" class="section-note recalc-log">
        Rule applied to {{ a.count }} {{ a.meaning }}.
      </p>
      <p v-if="isProjectFile" class="section-note">No rule log: it is kept for Primavera P6 files only, so a Microsoft Project file says nothing here about rules beyond the plain logic.</p>
      <p v-if="recalculation.uncovered?.length" class="section-note">
        This file rests on rules the oracle corpus has not validated: {{ recalculation.uncovered.join(', ') }}.
        The comparison below still holds for this file; the Critical Path Test, which applies those rules to a schedule the file never stored, is withheld.
      </p>
      <div v-if="differences.length === 0" class="empty-state">✓ Every recalculated date and float matches {{ toolName }}'s stored value to the minute.</div>
      <template v-else>
        <div class="rel-mix">
          <div v-for="f in recalcFieldOrder" :key="f" class="rel-mix-item">
            <strong>{{ recalculation.by_field[f] || 0 }}</strong>
            <span>{{ recalcFieldLabels[f] }}</span>
          </div>
        </div>
        <p v-if="recalculation.truncated" class="section-note">Showing the first {{ differences.length }} differences.</p>
        <table class="health-table">
          <thead><tr><th>Code</th><th>Activity</th><th>Field</th><th class="num">Recalculated</th><th class="num">{{ toolName }} stored</th><th class="num">Δ</th><th class="tg-th"></th></tr></thead>
          <tbody>
            <tr v-for="(d, i) in differences" :key="i" class="jump-row" title="Show details" @click="$emit('row', d.activity.task_id)">
              <td class="code">{{ d.activity.task_code }}</td>
              <td class="name-cell">{{ d.activity.task_name }}</td>
              <td>{{ recalcFieldLabels[d.field] || d.field }}</td>
              <td class="num-cell">{{ formatRecalcValue(d.field, d.computed, d.activity) }}</td>
              <td class="num-cell">{{ formatRecalcValue(d.field, d.stored, d.activity) }}</td>
              <td class="num-cell" :title="isDateField(d.field) ? 'Clock hours' : 'Working hours'">{{ d.delta_hrs == null ? '—' : (d.delta_hrs > 0 ? '+' : '') + d.delta_hrs + 'h' }}</td>
              <td class="tg-cell"><JumpButton @jump="$emit('jump', d.activity.task_id)" /></td>
            </tr>
          </tbody>
        </table>
      </template>
    </template>
  </CollapsibleSection>
</template>

<script lang="ts">
import JumpButton from './JumpButton.vue'
import { defineComponent, type PropType } from 'vue'
import type { Activity } from '../types/schedule'
import type { Checks } from '../utils/healthChecks'
import { formatDate, formatFloat } from '../utils/format'
import CollapsibleSection from './CollapsibleSection.vue'

/** The schedule rescheduled in memory from its own logic and options, against the dates and float the
 *  tool stored: a difference means an edit without a reschedule, or a feature the engine does not model. */
export default defineComponent({
  name: 'HealthRecalculation',
  components: { JumpButton, CollapsibleSection },
  props: {
    recalculation: { type: Object as PropType<NonNullable<Checks['recalculation']>>, required: true },
    differences: { type: Array as PropType<Checks['recalcDifferences']>, required: true },
    /** "P6" or "Microsoft Project": whose stored values these are. */
    toolName: { type: String, required: true },
    isProjectFile: { type: Boolean, default: false },
    progressMode: { type: String, default: '' },
    floatType: { type: String, default: '' },
    lagCalendar: { type: String, default: '' },
    open: { type: Boolean, default: false },
  },
  emits: {
    toggle: () => true,
    row: (_taskId: number) => true,
    jump: (_taskId: number) => true,
  },
  data() {
    return {
      recalcFieldOrder: ['es', 'ef', 'ls', 'lf', 'tf', 'ff'],
      recalcFieldLabels: { es: 'Early start', ef: 'Early finish', ls: 'Late start', lf: 'Late finish', tf: 'Total float', ff: 'Free float' } as Record<string, string>,
    }
  },
  methods: {
    isDateField(field: string): boolean {
      return field === 'es' || field === 'ef' || field === 'ls' || field === 'lf'
    },
    formatRecalcValue(field: string, value: string | number | null, a: Activity): string {
      if (value == null) return '—'
      return this.isDateField(field) ? formatDate(value) : formatFloat(Number(value), a.calendar_hrs_per_day)
    },
    formatDate,
  },
})
</script>
