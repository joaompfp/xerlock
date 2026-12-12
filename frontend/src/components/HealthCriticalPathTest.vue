<template>
  <CollapsibleSection :open="open" @toggle="$emit('toggle')">
    <template #title>Critical Path Test <em :class="{ pass: test.passed }">({{ test.passed ? 'pass' : 'fail' }})</em></template>
    <template #hint>{{ test.delay_days }} working days added to the first Longest Path activity with work left, then rescheduled: the project finish should move by the same amount (DCMA 12)</template>
    <div class="cpt-card" :class="test.passed ? 'cpt-pass' : 'cpt-fail'">
      <div class="cpt-verdict">{{ test.passed ? 'PASS' : 'FAIL' }}</div>
      <dl class="cpt-facts">
        <dt>Delayed</dt>
        <dd><span class="code jump-code" @click="$emit('row', test.delayed_task_id)">{{ codeOf(test.delayed_task_id) }}</span> {{ predOf(test.delayed_task_id)?.task_name }} — +{{ test.delay_days }} working days on its calendar</dd>
        <dt>Project finish</dt>
        <dd><span class="code jump-code" @click="$emit('row', test.finish_task_id)">{{ codeOf(test.finish_task_id) }}</span> {{ predOf(test.finish_task_id)?.task_name }}: {{ formatDate(test.finish_before) }} → {{ formatDate(test.finish_after) }}</dd>
        <dt>Finish moved</dt>
        <dd>
          {{ cptDays(test.finish_delta_hrs) }} working days, expected {{ cptDays(test.expected_delta_hrs) }}
          <span v-if="test.exact"> — exact</span>
          <span v-else-if="!test.calendars_uniform"> — calendars differ along the path, so up to {{ cptDays(test.tolerance_hrs) }} days of calendar re-reading is allowed</span>
        </dd>
        <template v-if="!test.passed && test.absorbed_by_task_id != null">
          <dt>Absorbed at</dt>
          <dd><span class="code jump-code" @click="$emit('row', test.absorbed_by_task_id)">{{ codeOf(test.absorbed_by_task_id) }}</span> {{ predOf(test.absorbed_by_task_id)?.task_name }} — the first activity along the path whose own finish moved less than the delay: look for a constraint, or a successor tied only by an SS link</dd>
        </template>
      </dl>
    </div>
  </CollapsibleSection>
</template>

<script lang="ts">
import { defineComponent, type PropType } from 'vue'
import type { Checks } from '../utils/healthChecks'
import { activityOf, codeOf, type ActivitiesById } from '../utils/activityLookup'
import { formatDate } from '../utils/format'
import CollapsibleSection from './CollapsibleSection.vue'

/** DCMA 12: working days added to the first Longest Path activity with work left, then the schedule is
 *  rescheduled; the project finish should move by the same amount. */
export default defineComponent({
  name: 'HealthCriticalPathTest',
  components: { CollapsibleSection },
  props: {
    test: { type: Object as PropType<NonNullable<Checks['criticalPathTest']>>, required: true },
    activitiesById: { type: Object as PropType<ActivitiesById>, required: true },
    open: { type: Boolean, default: false },
  },
  emits: {
    toggle: () => true,
    row: (_taskId: number) => true,
  },
  methods: {
    predOf(taskId: number) { return activityOf(this.activitiesById, taskId) },
    codeOf(taskId: number): string { return codeOf(this.activitiesById, taskId) },
    // The test's figures are working hours on the delayed activity's calendar.
    cptDays(hrs: number): string {
      const cal = this.predOf(this.test.delayed_task_id)?.calendar_hrs_per_day
      const d = hrs / (cal || 8)
      return String(Number.isInteger(d) ? d : Math.round(d * 10) / 10)
    },
    formatDate,
  },
})
</script>

<style scoped>
.cpt-card { display: flex; gap: var(--space-5); align-items: flex-start; border: 1px solid var(--line); border-radius: var(--radius-md); padding: var(--space-3) var(--space-4); }
.cpt-pass { border-color: var(--ok); }
.cpt-fail { border-color: var(--crit); background: var(--crit-soft); }
.cpt-verdict { font-family: var(--font-mono); font-size: 23px; font-weight: 800; line-height: 1.1; }
.cpt-pass .cpt-verdict { color: var(--ok); }
.cpt-fail .cpt-verdict { color: var(--crit); }
.cpt-facts { display: grid; grid-template-columns: max-content 1fr; gap: var(--space-1) var(--space-4); margin: 0; font: var(--text-small); }
.cpt-facts dt { font: var(--text-micro); text-transform: uppercase; color: var(--gray-700); padding-top: 3px; }
.cpt-facts dd { margin: 0; color: var(--ink); }
</style>
